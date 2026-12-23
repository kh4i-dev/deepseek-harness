import { workerEnv } from './cli-env.js'
import { execFile, execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { agentEnvKey, allowedModelsFor, isValidCliModel, matchesAllowedModel } from './cli-model.js'
import { isQuotaRefusal } from './model-quota.js'

const MAX_TAIL_CHARS = 16384
const DEFAULT_DETECT_TIMEOUT_MS = 5000
const DEFAULT_CANCEL_GRACE_MS = 1000
/** A CLI that waits longer than this for its model is stopped instead of holding a worker slot. */
const MAX_MODEL_WAIT_MS = 300_000
const KILL_COMMAND_TIMEOUT_MS = 10_000
const LIST_MODELS_TIMEOUT_MS = 20_000
const LIST_MODELS_CACHE_MS = 300_000
const winCommandCache = new Map()

const FILE_WRITE_TOOLS = new Set([
  'write',
  'edit',
  'multiedit',
  'notebookedit',
  'patch',
  'apply_patch',
  'write_file',
  'edit_file',
  'create_file',
  'replace',
])

/**
 * Append text to a bounded tail string without unbounded memory growth.
 * @param {string} current
 * @param {string} chunk
 * @returns {string}
 */
function appendTail(current, chunk) {
  const next = current + chunk
  return next.length > MAX_TAIL_CHARS ? next.slice(-MAX_TAIL_CHARS) : next
}

/**
 * Safely invoke an event listener without letting listener errors break stream processing.
 * @param {(event: object) => void | undefined} onEvent
 * @param {object} event
 */
function safeEmit(onEvent, event) {
  if (typeof onEvent !== 'function') return
  try {
    onEvent(event)
  } catch {
    // Listener failures must not leak child processes or abort stream cleanup.
  }
}

/**
 * Parse a trimmed line as a JSON object when possible; returns null for plain text or invalid JSON.
 * @param {string} line
 * @returns {Record<string, unknown> | null}
 */
export function parseJsonLine(line) {
  const trimmed = String(line ?? '').trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Build a normalized usage event with consistent numeric fields.
 * @param {object} fields
 * @returns {object}
 */
export function buildUsageEvent({
  inputTokens = null,
  outputTokens = null,
  totalTokens = null,
  cacheReadTokens = null,
  cacheWriteTokens = null,
  costUsd = null,
  raw = undefined,
} = {}) {
  const inTok = Number.isFinite(inputTokens) ? inputTokens : null
  const outTok = Number.isFinite(outputTokens) ? outputTokens : null
  const totTok = Number.isFinite(totalTokens)
    ? totalTokens
    : (inTok !== null && outTok !== null ? inTok + outTok : null)
  return {
    type: 'usage',
    inputTokens: inTok,
    outputTokens: outTok,
    totalTokens: totTok,
    cacheReadTokens: Number.isFinite(cacheReadTokens) ? cacheReadTokens : null,
    cacheWriteTokens: Number.isFinite(cacheWriteTokens) ? cacheWriteTokens : null,
    costUsd: Number.isFinite(costUsd) ? costUsd : null,
    ...(raw !== undefined ? { raw } : {}),
  }
}

/**
 * Derive a normalized `file-write` event if a tool invocation writes or edits a file.
 * @param {string} toolName
 * @param {unknown} input
 * @param {string | null} callId
 * @param {unknown} [raw]
 * @returns {object | null}
 */
export function extractFileWriteFromTool(toolName, input, callId = null, raw = undefined) {
  const normalizedName = String(toolName ?? '').trim().toLowerCase()
  if (!FILE_WRITE_TOOLS.has(normalizedName)) return null
  if (!input || typeof input !== 'object') return null
  const filePath = input.file_path ?? input.filePath ?? input.path ?? input.target_file ?? null
  if (typeof filePath !== 'string' || filePath.trim().length === 0) return null
  const action = normalizedName.includes('edit') || normalizedName === 'replace' || normalizedName === 'patch' || normalizedName === 'apply_patch'
    ? 'edit'
    : 'write'
  return {
    type: 'file-write',
    path: filePath,
    action,
    callId,
    ...(raw !== undefined ? { raw } : {}),
  }
}

/**
 * Resolve Windows `.cmd`/`.bat` shims into a direct `.exe`, Node JS entrypoint or PowerShell script.
 * Nothing here ever launches through cmd.exe: it re-parses arguments, so prompt text could run as commands.
 * @param {string} executable
 * @param {string[]} args
 * @returns {{ executable: string, args: string[], resolvedPath: string | null }}
 * @throws {Error} `BYOA_UNSAFE_SHIM` when the only launcher found is a batch file this cannot see through.
 */
function resolveWindowsCommand(executable, args) {
  if (process.platform !== 'win32') return { executable, args, resolvedPath: null }
  if (!executable || executable === process.execPath || /\.(exe|com)$/i.test(executable)) {
    return { executable, args, resolvedPath: null }
  }

  const cacheKey = `${executable}::${process.env.PATH ?? ''}`
  let entry = winCommandCache.get(cacheKey)
  if (!entry) {
    entry = computeWindowsShimTarget(executable)
    winCommandCache.set(cacheKey, entry)
  }

  if (!entry) return { executable, args, resolvedPath: null }
  if (entry.unsafeShim) {
    throw Object.assign(
      new Error(`${entry.unsafeShim} is a batch file that can only run through cmd.exe, where prompt text could execute as commands; install the CLI as an .exe or with npm`),
      { code: 'BYOA_UNSAFE_SHIM' },
    )
  }
  return {
    executable: entry.executable,
    args: [...entry.prefixArgs, ...args],
    resolvedPath: entry.resolvedPath,
  }
}

function computeWindowsShimTarget(executable) {
  let candidates = []
  if (path.isAbsolute(executable) && fs.existsSync(executable)) {
    candidates = [path.resolve(executable)]
  } else {
    try {
      const out = execFileSync('where.exe', [executable], { encoding: 'utf8', windowsHide: true, timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] })
      candidates = String(out).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    } catch {
      return null
    }
  }
  if (candidates.length === 0) return null

  const directExe = candidates.find((c) => /\.(exe|com)$/i.test(c) && fs.existsSync(c))
  if (directExe) {
    return { executable: directExe, prefixArgs: [], resolvedPath: directExe }
  }

  const shimCmd = candidates.find((c) => /\.(cmd|bat)$/i.test(c) && fs.existsSync(c))
  if (!shimCmd) {
    const directPs1 = candidates.find((c) => /\.ps1$/i.test(c) && fs.existsSync(c))
    if (directPs1) {
      return {
        executable: 'powershell.exe',
        prefixArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', directPs1],
        resolvedPath: directPs1,
      }
    }
    return null
  }

  try {
    const body = fs.readFileSync(shimCmd, 'utf8')
    const baseDir = path.dirname(shimCmd)
    // Match standard npm/pnpm shims like `"%dp0%\node_modules\pkg\bin\cli.exe"` or `"%_prog%" "%dp0%\cli.js"`
    const matches = [...body.matchAll(/"%(?:~?dp0|basedir)%[\\/]+([^"]+)"/gi)]
    let exeFallback = null
    let ps1Fallback = null
    for (const m of matches) {
      const rel = m[1].replace(/\//g, '\\')
      const candidateTarget = path.resolve(baseDir, rel)
      if (!fs.existsSync(candidateTarget)) continue
      if (/\.(m|c)?js$/i.test(candidateTarget)) {
        return { executable: process.execPath, prefixArgs: [candidateTarget], resolvedPath: shimCmd }
      }
      if (/\.ps1$/i.test(candidateTarget) && !ps1Fallback) {
        ps1Fallback = {
          executable: 'powershell.exe',
          prefixArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', candidateTarget],
          resolvedPath: candidateTarget,
        }
      }
      if (/\.(exe|com)$/i.test(candidateTarget) && !exeFallback) {
        exeFallback = { executable: candidateTarget, prefixArgs: [], resolvedPath: candidateTarget }
      }
    }
    if (exeFallback) return exeFallback
    if (ps1Fallback) return ps1Fallback
    // Hand-written shims: a single command that forwards every argument untouched (`%~dp0` has no closing %).
    const own = /^[ \t]*@?(?:"?node(?:\.exe)?"?[ \t]+"%~dp0[\\/]*([^"%]+\.[cm]?js)"|"%~dp0[\\/]*([^"%]+\.exe)")[ \t]+%\*[ \t]*\r?$/im.exec(body)
    const ownTarget = own ? path.resolve(baseDir, own[1] ?? own[2]) : null
    if (ownTarget && fs.existsSync(ownTarget)) {
      return own[1]
        ? { executable: process.execPath, prefixArgs: [ownTarget], resolvedPath: shimCmd }
        : { executable: ownTarget, prefixArgs: [], resolvedPath: ownTarget }
    }
  } catch {
    // An unreadable shim is refused below like any other it cannot see through.
  }

  return { unsafeShim: shimCmd }
}

/**
 * Resolve the executable path of a command on PATH without throwing.
 * @param {string} executable
 * @returns {Promise<string>}
 */
function resolveExecutablePath(executable) {
  if (path.isAbsolute(executable)) return Promise.resolve(path.resolve(executable))
  const locator = process.platform === 'win32' ? 'where.exe' : 'which'
  return new Promise((resolve) => {
    execFile(locator, [executable], { windowsHide: true, timeout: 2000 }, (error, stdout) => {
      if (error || !stdout) {
        resolve(executable)
        return
      }
      const first = String(stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean)
      resolve(first || executable)
    })
  })
}

/**
 * Validate `cwd` and `prompt` before spawning a CLI child process.
 * @param {string} cwd
 * @param {string} prompt
 */
function validateStartParams(cwd, prompt) {
  if (typeof cwd !== 'string' || cwd.trim().length === 0 || !path.isAbsolute(cwd)) {
    const err = new Error('CliAgentAdapter.start requires an absolute directory path as cwd')
    err.code = 'INVALID_CWD'
    throw err
  }
  let stat
  try {
    stat = fs.statSync(cwd)
  } catch {
    const err = new Error(`CliAgentAdapter.start cwd does not exist: ${cwd}`)
    err.code = 'INVALID_CWD'
    throw err
  }
  if (!stat.isDirectory()) {
    const err = new Error(`CliAgentAdapter.start cwd is not a directory: ${cwd}`)
    err.code = 'INVALID_CWD'
    throw err
  }
  if (typeof prompt !== 'string' || prompt.length === 0) {
    const err = new Error('CliAgentAdapter.start requires a non-empty prompt string')
    err.code = 'INVALID_PROMPT'
    throw err
  }
}

/**
 * Force-terminate a child process, including its process tree on Windows.
 * @param {import('node:child_process').ChildProcess} child
 */
export function forceKillChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32' && child.pid) {
    execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: KILL_COMMAND_TIMEOUT_MS }, () => {
      try { child.kill('SIGKILL') } catch { /* already exited */ }
    })
    return
  }
  try { child.kill('SIGKILL') } catch { /* already exited */ }
}

/**
 * Base contract and process runner for external BYOA CLI coding agents.
 */
export class CliAgentAdapter {
  /**
   * @param {object} options
   * @param {string} options.id - Unique executor identifier.
   * @param {string} [options.label] - Human-readable adapter label.
   * @param {string} [options.binary] - Executable name or `.js`/`.mjs` script path.
   * @param {string | string[]} [options.command] - Explicit command vector (e.g. `[process.execPath, script]`).
   * @param {string[]} [options.baseArgs] - Prefix arguments prepended before adapter args.
   * @param {{ hardCap?: boolean, usageSignal?: boolean, reason?: string }} [options.budgetCapability]
   * @param {Record<string, string>} [options.env] - Default environment overrides.
   * @param {number} [options.detectTimeoutMs] - Timeout for `--version` detection.
   * @param {number} [options.cancelGraceMs] - Grace period before hard-kill escalation on cancel.
   * @param {boolean} [options.supportsModel] - Whether `buildArgs` can pass a per-run model to this CLI.
   * @param {string[]} [options.knownModels] - Fixed model suggestions for CLIs without a listing command.
   * @param {string[]} [options.credentialEnv] - Secret variables this CLI signs in with; all others are withheld.
   * @param {string | null} [options.defaultModel] - Model for tasks that name none.
   * @param {readonly string[] | null} [options.allowedModels] - Patterns of the models this CLI may run; null allows all. Defaults to `AXIO_<AGENT>_ALLOWED_MODELS`.
   * @param {string[]} [options.listModelsArgs] - Arguments that make the CLI print one model id per line.
   */
  constructor({
    id,
    label,
    binary,
    command = null,
    baseArgs = [],
    budgetCapability = {},
    env = {},
    detectTimeoutMs = DEFAULT_DETECT_TIMEOUT_MS,
    cancelGraceMs = DEFAULT_CANCEL_GRACE_MS,
    supportsModel = false,
    knownModels = [],
    listModelsArgs = null,
    defaultModel = null,
    allowedModels = undefined,
    credentialEnv = [],
  } = {}) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new TypeError('CliAgentAdapter requires a non-empty string id')
    }
    this.id = id
    this.label = typeof label === 'string' && label.length > 0 ? label : id
    this.supportsModel = supportsModel === true
    this.credentialEnv = Object.freeze([...credentialEnv])
    // Model for a task that names none; null leaves the choice to the CLI's own settings.
    this.defaultModel = this.supportsModel && typeof defaultModel === 'string' && defaultModel.trim() !== '' ? defaultModel.trim() : null
    this.allowedModels = allowedModels === undefined ? allowedModelsFor(id) : allowedModels
    this.knownModels = Object.freeze([...knownModels])
    this.listModelsArgs = listModelsArgs
    this.modelListCache = null
    if (Array.isArray(command) && command.length > 0) {
      this.command = command.map(String)
      this.binary = typeof binary === 'string' && binary.length > 0
        ? binary
        : (this.command[1] ?? this.command[0])
    } else if (typeof command === 'string' && command.length > 0) {
      this.command = [command]
      this.binary = typeof binary === 'string' && binary.length > 0 ? binary : command
    } else {
      if (typeof binary !== 'string' || binary.length === 0) {
        throw new TypeError(`CliAgentAdapter(${id}) requires binary or command`)
      }
      this.binary = binary
      this.command = /\.(m|c)?js$/i.test(binary) ? [process.execPath, binary] : [binary]
    }
    this.baseArgs = Array.isArray(baseArgs) ? baseArgs.map(String) : []
    this.env = env && typeof env === 'object' ? { ...env } : {}
    this.detectTimeoutMs = Number.isFinite(detectTimeoutMs) && detectTimeoutMs > 0
      ? detectTimeoutMs
      : DEFAULT_DETECT_TIMEOUT_MS
    this.cancelGraceMs = Number.isFinite(cancelGraceMs) && cancelGraceMs > 0
      ? cancelGraceMs
      : DEFAULT_CANCEL_GRACE_MS

    // External CLIs cannot guarantee bridge-enforced mid-run hard token stops.
    this.budgetCapability = Object.freeze({
      hardCap: false,
      usageSignal: budgetCapability?.usageSignal === true,
      reason: typeof budgetCapability?.reason === 'string' && budgetCapability.reason.length > 0
        ? budgetCapability.reason
        : 'external CLI execution has no bridge-enforced hard token cap',
    })
  }

  /**
   * Resolve `[executable, args]` for child_process.spawn without a shell.
   * @param {string[]} [extraArgs]
   * @returns {{ executable: string, args: string[], scriptPath: string | null, resolvedPath: string | null }}
   */
  resolveLaunch(extraArgs = []) {
    const [executable, ...cmdArgs] = this.command
    const baseArgs = [...cmdArgs, ...this.baseArgs, ...extraArgs]
    const scriptPath = executable === process.execPath && cmdArgs[0] && /\.(m|c)?js$/i.test(cmdArgs[0])
      ? path.resolve(cmdArgs[0])
      : null
    if (scriptPath) {
      return { executable, args: baseArgs, scriptPath, resolvedPath: scriptPath }
    }
    const winResolved = resolveWindowsCommand(executable, baseArgs)
    return {
      executable: winResolved.executable,
      args: winResolved.args,
      scriptPath: null,
      resolvedPath: winResolved.resolvedPath,
    }
  }

  /**
   * Construct CLI arguments for a single non-interactive agent run.
   * Subclasses override this for provider-specific flags.
   * @param {{ prompt: string, budget?: object, cwd: string, model?: string | null }} params
   * @returns {string[]}
   */
  buildArgs({ prompt }) {
    return [prompt]
  }

  /**
   * Parse a single stdout line into normalized event(s), or null to ignore.
   * Subclasses override this for provider-specific output formats.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const trimmed = String(line ?? '').trim()
    if (!trimmed) return null
    return { type: 'message', role: 'assistant', text: trimmed }
  }

  /**
   * Whether the operator lets this CLI run a model. A CLI that picks its own model is outside any limit.
   * @param {string | null | undefined} model
   * @returns {boolean}
   */
  allowsModel(model) {
    return matchesAllowedModel(this.allowedModels, model)
  }

  /** Refuse a model this CLI cannot honor, or may not use, instead of silently running its default. */
  #assertModel(model) {
    if (model === null || model === undefined) {
      if (this.allowsModel(null)) return
      throw this.#modelNotAllowed('no model is set, so the CLI would choose one itself')
    }
    if (!isValidCliModel(model)) {
      throw Object.assign(new Error(`invalid model id for ${this.id}: ${JSON.stringify(model)}`), { code: 'BYOA_MODEL_INVALID' })
    }
    if (!this.supportsModel) {
      throw Object.assign(new Error(`${this.id} has no per-run model option; clear the model or pick another CLI`), { code: 'BYOA_MODEL_UNSUPPORTED' })
    }
    if (!this.allowsModel(model)) throw this.#modelNotAllowed(`${model} is not an allowed model`)
  }

  #modelNotAllowed(problem) {
    return Object.assign(new Error(`${problem} for ${this.id} (allowed: ${this.allowedModels.join(', ')}; change it with ${agentEnvKey(this.id, 'ALLOWED_MODELS')})`), { code: 'BYOA_MODEL_NOT_ALLOWED' })
  }

  /**
   * Suggest the allowed model ids for this CLI: from the fixed list, or the CLI's own listing (cached for five minutes).
   * @returns {Promise<string[]>} Rejects when the listing command fails or times out.
   */
  async listModels() {
    if (!Array.isArray(this.listModelsArgs)) return this.knownModels.filter((model) => this.allowsModel(model))
    if (this.modelListCache !== null && Date.now() - this.modelListCache.at < LIST_MODELS_CACHE_MS) return [...this.modelListCache.models]
    const { executable, args } = this.resolveLaunch(this.listModelsArgs)
    const stdout = await new Promise((resolve, reject) => {
      execFile(executable, args, {
        windowsHide: true,
        timeout: LIST_MODELS_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, ...this.env },
      }, (error, out) => { if (error) reject(error); else resolve(String(out)) })
    })
    const models = [...new Set(stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => isValidCliModel(line) && this.allowsModel(line)))]
    this.modelListCache = { at: Date.now(), models }
    return [...models]
  }

  /**
   * Probe whether the CLI binary is available and report its version and path.
   * Never throws; unavailable or failing binaries resolve with `available: false`.
   * @returns {Promise<{ id: string, available: boolean, version: string | null, binaryPath: string | null, reason?: string }>}
   */
  async detect() {
    let launch
    try {
      launch = this.resolveLaunch(['--version'])
    } catch (error) {
      return { id: this.id, available: false, version: null, binaryPath: null, reason: String(error?.message ?? error) }
    }
    const { executable, args, scriptPath, resolvedPath } = launch
    return await new Promise((resolve) => {
      let child
      let settled = false
      let stdout = ''
      let stderr = ''
      let timer

      const finish = async (available) => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        if (!available) {
          resolve({ id: this.id, available: false, version: null, binaryPath: null })
          return
        }
        const firstLine = (stdout || stderr).trim().split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? null
        const binaryPath = resolvedPath ?? scriptPath ?? await resolveExecutablePath(executable)
        resolve({
          id: this.id,
          available: true,
          version: firstLine,
          binaryPath,
        })
      }

      try {
        child = spawn(executable, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, ...this.env },
        })
      } catch {
        void finish(false)
        return
      }

      timer = setTimeout(() => {
        forceKillChild(child)
        void finish(false)
      }, this.detectTimeoutMs)
      timer.unref?.()

      child.stdout?.on('data', (chunk) => {
        stdout = appendTail(stdout, chunk.toString('utf8'))
      })
      child.stderr?.on('data', (chunk) => {
        stderr = appendTail(stderr, chunk.toString('utf8'))
      })
      child.once('error', () => {
        void finish(false)
      })
      child.once('close', (code) => {
        void finish(code === 0)
      })
    })
  }

  /**
   * Launch the CLI agent in `cwd` and stream normalized events until completion or cancellation.
   * @param {object} options
   * @param {string} options.cwd - Existing absolute worktree directory path.
   * @param {string} options.prompt - Prompt/task text passed to the CLI.
   * @param {string | null} [options.model] - Model for this run; omitted ⇒ the CLI's own default.
   * @param {object} [options.budget] - Advisory budget metadata.
   * @param {Record<string, string>} [options.env] - Per-run environment overrides.
   * @param {number | null} [options.timeoutMs] - Wall-clock limit; the process tree is killed when it passes.
   * @param {(event: object) => void} [options.onEvent] - Callback receiving normalized events.
   * @returns {{ pid: number | undefined, cancel: () => Promise<object>, exitPromise: Promise<object> }}
   */
  start({ cwd, prompt, model = null, budget = undefined, env = {}, timeoutMs = null, onEvent = undefined, mode = 'worker', trustedEnv = null } = {}) {
    validateStartParams(cwd, prompt)
    this.#assertModel(model)

    const cliArgs = this.buildArgs({ prompt, budget, cwd, model, mode })
    const { executable, args } = this.resolveLaunch(cliArgs)
    const mergedEnv = { ...workerEnv(process.env, this.env, env, this.credentialEnv), ...(trustedEnv && typeof trustedEnv === 'object' ? trustedEnv : {}) }
    delete mergedEnv.ELECTRON_RUN_AS_NODE

    const events = []
    let stdoutTail = ''
    let stderrTail = ''
    let stdoutBuffer = ''
    let cancelled = false
    let sawDone = false
    let sawError = false
    let timedOut = false
    let modelRefusal = null
    let stopping = false
    let graceTimer = null
    let drainTimer = null
    let limitTimer = null
    let closed = false

    const emitNormalized = (rawEvent) => {
      if (!rawEvent || typeof rawEvent !== 'object') return
      const normalized = {
        ...rawEvent,
        adapter: this.id,
        timestamp: rawEvent.timestamp ?? new Date().toISOString(),
      }
      if (normalized.type === 'done') sawDone = true
      if (normalized.type === 'error') {
        sawError = true
        // OpenCode gives up at once on some quota refusals instead of scheduling a retry.
        if (isQuotaRefusal(normalized.code)) modelRefusal = normalized
      }
      events.push(normalized)
      safeEmit(onEvent, normalized)
      if (normalized.type === 'retry' && normalized.retryAt - Date.now() > MAX_MODEL_WAIT_MS && !cancelled && !timedOut) {
        modelRefusal = normalized
        terminate()
      }
    }

    const consumeLine = (line) => {
      const trimmed = line.replace(/\r$/, '')
      if (trimmed.trim().length === 0) return
      let parsed
      try {
        parsed = this.parseLine(trimmed)
      } catch (err) {
        emitNormalized({
          type: 'error',
          message: `Failed to parse adapter line: ${String(err?.message ?? err)}`,
          code: 'PARSE_ERROR',
          raw: trimmed,
        })
        return
      }
      if (!parsed) return
      const items = Array.isArray(parsed) ? parsed : [parsed]
      for (const item of items) emitNormalized(item)
    }

    let child
    try {
      child = spawn(executable, args, {
        cwd,
        env: mergedEnv,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (spawnErr) {
      const message = String(spawnErr?.message ?? spawnErr)
      emitNormalized({ type: 'error', message, code: spawnErr?.code ?? 'SPAWN_FAILED', exitCode: -1 })
      const exitPromise = Promise.resolve({
        ok: false,
        code: -1,
        signal: null,
        cancelled: false,
        events,
        stdoutTail,
        stderrTail,
        error: message,
      })
      return { pid: undefined, cancel: async () => exitPromise, exitPromise }
    }

    const exitPromise = new Promise((resolve) => {
      let spawnError = null

      child.stdout?.on('data', (chunk) => {
        const text = chunk.toString('utf8')
        stdoutTail = appendTail(stdoutTail, text)
        stdoutBuffer += text
        const lines = stdoutBuffer.split('\n')
        stdoutBuffer = lines.pop() ?? ''
        for (const line of lines) consumeLine(line)
      })

      child.stderr?.on('data', (chunk) => {
        stderrTail = appendTail(stderrTail, chunk.toString('utf8'))
      })

      child.once('error', (err) => {
        spawnError = err
      })

      // A background process the CLI leaves behind keeps the pipes open, so `close` would wait for it
      // until the run limit and a finished run would be reported as timed out.
      child.once('exit', () => {
        drainTimer = setTimeout(() => {
          child.stdout?.destroy()
          child.stderr?.destroy()
        }, this.cancelGraceMs)
      })

      child.once('close', (code, signal) => {
        closed = true
        clearTimeout(graceTimer)
        clearTimeout(drainTimer)
        clearTimeout(limitTimer)
        if (stdoutBuffer.length > 0) {
          consumeLine(stdoutBuffer)
          stdoutBuffer = ''
        }

        if (spawnError) {
          const message = String(spawnError?.message ?? spawnError)
          if (!sawError) {
            emitNormalized({
              type: 'error',
              message,
              code: spawnError?.code ?? 'SPAWN_ERROR',
              exitCode: code ?? -1,
            })
          }
          resolve({
            ok: false,
            code: code ?? -1,
            signal: signal ?? null,
            cancelled,
            events,
            stdoutTail,
            stderrTail,
            error: message,
          })
          return
        }

        if (cancelled) {
          resolve({
            ok: false,
            code,
            signal: signal ?? null,
            cancelled: true,
            events,
            stdoutTail,
            stderrTail,
            error: null,
          })
          return
        }

        if (modelRefusal !== null) {
          const { message, code: refusalCode = null, retryAt = null } = modelRefusal
          emitNormalized({ type: 'error', message, code: 'MODEL_REFUSED', exitCode: code })
          resolve({
            ok: false,
            code,
            signal: signal ?? null,
            cancelled: false,
            modelRefused: true,
            refusal: { code: refusalCode, retryAt },
            events,
            stdoutTail,
            stderrTail,
            error: message,
          })
          return
        }

        if (timedOut) {
          const message = `${this.id} exceeded the ${timeoutMs} ms run limit and was stopped`
          emitNormalized({ type: 'error', message, code: 'RUN_TIMEOUT', exitCode: code })
          resolve({
            ok: false,
            code,
            signal: signal ?? null,
            cancelled: false,
            timedOut: true,
            events,
            stdoutTail,
            stderrTail,
            error: message,
          })
          return
        }

        if (code !== 0) {
          const message = stderrTail.trim() || `Process exited with code ${String(code)}`
          if (!sawError) {
            emitNormalized({
              type: 'error',
              message,
              code: 'NON_ZERO_EXIT',
              exitCode: code,
            })
          }
          resolve({
            ok: false,
            code,
            signal: signal ?? null,
            cancelled: false,
            events,
            stdoutTail,
            stderrTail,
            error: message,
          })
          return
        }

        if (!sawDone) {
          emitNormalized({ type: 'done', reason: 'completed', exitCode: 0 })
        }
        resolve({
          ok: true,
          code: 0,
          signal: signal ?? null,
          cancelled: false,
          events,
          stdoutTail,
          stderrTail,
          error: null,
        })
      })
    })

    const terminate = () => {
      if (closed || stopping) return
      stopping = true
      // On Windows child.kill() ends only the launcher and orphans the agent it started, so take the tree first.
      if (process.platform === 'win32') forceKillChild(child)
      else try { child.kill('SIGTERM') } catch { /* ignore if already exiting */ }
      graceTimer = setTimeout(() => {
        forceKillChild(child)
        // A detached descendant can keep the pipes open after the CLI is gone; closing them lets the run settle.
        child.stdout?.destroy()
        child.stderr?.destroy()
      }, this.cancelGraceMs)
    }

    const cancel = () => {
      if (!closed && !timedOut) cancelled = true
      terminate()
      return exitPromise
    }

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      limitTimer = setTimeout(() => {
        if (closed || stopping) return
        timedOut = true
        terminate()
      }, timeoutMs)
      limitTimer.unref?.()
    }

    return {
      pid: child.pid,
      cancel,
      exitPromise,
    }
  }
}
