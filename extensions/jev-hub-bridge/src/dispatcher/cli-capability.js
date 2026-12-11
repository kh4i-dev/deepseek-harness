/** CLI execution adapter: fail-closed restricted containment (Windows ACL) and one-use granted full access. */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest('hex')
const failure = (code, error, extra = {}) => ({ ok: false, code, error, ...extra })

/** Timeout mặc định của một cli_run khi model không chỉ định (ms). */
export const DEFAULT_TOOL_TIMEOUT_MS = 30_000
/** Hard-cap mặc định của bridge cho timeoutMs mà model được chọn (ms). */
export const DEFAULT_TOOL_TIMEOUT_MAX_MS = 300_000

/**
 * Đọc hard-cap từ option hoặc env AXIO_TOOL_TIMEOUT_MAX_MS; cấu hình sai là lỗi
 * lúc dựng adapter (fail loud), không fallback âm thầm.
 */
function readTimeoutCap(maxTimeoutMs) {
  if (maxTimeoutMs !== undefined) {
    if (!Number.isInteger(maxTimeoutMs) || maxTimeoutMs <= 0) throw new Error(`maxTimeoutMs phải là số nguyên dương (ms), nhận được: ${String(maxTimeoutMs)}`)
    return maxTimeoutMs
  }
  const raw = process.env.AXIO_TOOL_TIMEOUT_MAX_MS
  if (raw === undefined || raw === '') return DEFAULT_TOOL_TIMEOUT_MAX_MS
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) throw new Error(`AXIO_TOOL_TIMEOUT_MAX_MS không hợp lệ: ${JSON.stringify(raw)} (cần số nguyên dương ms)`)
  return n
}

/**
 * Resolve timeoutMs theo từng call từ args của model: không truyền ⇒ default;
 * phải là số nguyên dương ≤ hard-cap của bridge. Vượt cap ⇒ fail-closed
 * (trả lỗi TRƯỚC khi spawn/consume grant — không process nào được chạy).
 * @returns {{ok: true, timeoutMs: number} | {ok: false, code: string, error: string, requestedTimeoutMs: unknown, maxTimeoutMs: number}}
 */
export function resolveToolTimeoutMs(args, { defaultTimeoutMs = DEFAULT_TOOL_TIMEOUT_MS, maxTimeoutMs = DEFAULT_TOOL_TIMEOUT_MAX_MS } = {}) {
  if (args == null || args.timeoutMs === undefined || args.timeoutMs === null) {
    return { ok: true, timeoutMs: defaultTimeoutMs }
  }
  const requested = args.timeoutMs
  if (typeof requested !== 'number' || !Number.isInteger(requested) || requested <= 0) {
    // String() thay vì JSON.stringify để NaN/Infinity vẫn đọc được trong lỗi trả model.
    const shown = typeof requested === 'number' ? String(requested) : JSON.stringify(requested)
    return { ok: false, code: 'invalid-timeout', error: `timeoutMs phải là số nguyên dương nguyên (ms) trong khoảng [1, ${maxTimeoutMs}]; nhận được: ${shown}`, requestedTimeoutMs: requested, maxTimeoutMs }
  }
  if (requested > maxTimeoutMs) {
    return { ok: false, code: 'timeout-over-cap', error: `timeoutMs ${requested} vượt hard-cap của bridge ${maxTimeoutMs} (AXIO_TOOL_TIMEOUT_MAX_MS) — process KHÔNG được spawn`, requestedTimeoutMs: requested, maxTimeoutMs }
  }
  return { ok: true, timeoutMs: requested }
}
const SAFE_ENV_KEYS = ['PATH', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'LANG']
const DEFAULT_WINDOWS_ACL_URL = new URL('../../../../packages/sandbox/sandbox-windows-acl/lib/index.js', import.meta.url).href

function containsDirectory(rootDir, candidateDir) {
  const realRoot = fs.realpathSync.native(rootDir)
  const realCandidate = fs.realpathSync.native(candidateDir)
  const relation = path.relative(realRoot, realCandidate)
  return relation === '' || (!path.isAbsolute(relation) && relation !== '..' && !relation.startsWith(`..${path.sep}`))
}

async function defaultLoadWindowsAcl() {
  try {
    return await import(DEFAULT_WINDOWS_ACL_URL)
  } catch {
    return await import('@deepseek-ai/dsh-sandbox-windows-acl')
  }
}

function matchesAllowlist(allowlist, executableArg) {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return true
  const base = path.basename(executableArg)
  for (const entry of allowlist) {
    if (typeof entry === 'string') {
      if (entry === executableArg || entry === base) return true
    } else if (entry && typeof entry === 'object' && typeof entry.path === 'string') {
      try {
        const real = fs.realpathSync.native(executableArg)
        if (entry.path === real) {
          if (!entry.sha256) return true
          return digest(fs.readFileSync(real)) === entry.sha256
        }
      } catch {
        // Ignore unresolvable candidate when checking other entries.
      }
    }
  }
  return false
}

/**
 * Create an OS containment provider backed by `@deepseek-ai/dsh-sandbox-windows-acl`
 * (`AclSandbox`, `workspaceWriteSid`, `tempWriteSid`) for restricted CLI execution.
 * Fails closed (`UNSUPPORTED_CONTAINMENT`) on non-win32, path escape, or ACL init failure.
 * @param {object} [options]
 * @param {string|null} [options.tempDir] Optional private temp directory strictly outside `workspaceDir`.
 * @param {Function|null} [options.loadWindowsAcl] Optional loader override for `@deepseek-ai/dsh-sandbox-windows-acl`.
 * @param {string} [options.platform] Platform identifier (defaults to `process.platform`).
 */
export function createWindowsAclContainmentProvider({ tempDir = null, loadWindowsAcl = null, platform = process.platform } = {}) {
  const activeChildren = new Set()

  function validateBoundary({ workspaceDir, cwd, tempDir: overrideTempDir } = {}) {
    if (typeof workspaceDir !== 'string' || !path.isAbsolute(workspaceDir)) {
      return failure('UNSUPPORTED_CONTAINMENT', 'A valid absolute workspaceDir is required for OS containment')
    }
    let realWorkspace
    try {
      const stat = fs.statSync(workspaceDir)
      if (!stat.isDirectory()) return failure('UNSUPPORTED_CONTAINMENT', 'workspaceDir is not a directory')
      realWorkspace = fs.realpathSync.native(workspaceDir)
    } catch (error) {
      return failure('UNSUPPORTED_CONTAINMENT', `workspaceDir unavailable: ${String(error?.message ?? error)}`)
    }

    const rawCwd = cwd ?? realWorkspace
    if (typeof rawCwd !== 'string' || rawCwd.trim() === '') {
      return failure('UNSUPPORTED_CONTAINMENT', 'Invalid working directory for contained execution')
    }
    const resolvedCwd = path.isAbsolute(rawCwd) ? path.resolve(rawCwd) : path.resolve(realWorkspace, rawCwd)
    let realCwd
    try {
      const stat = fs.statSync(resolvedCwd)
      if (!stat.isDirectory()) return failure('UNSUPPORTED_CONTAINMENT', 'cwd is not a directory')
      realCwd = fs.realpathSync.native(resolvedCwd)
    } catch (error) {
      return failure('UNSUPPORTED_CONTAINMENT', `cwd unavailable: ${String(error?.message ?? error)}`)
    }
    if (!containsDirectory(realWorkspace, realCwd)) {
      return failure('UNSUPPORTED_CONTAINMENT', `Working directory escapes workspaceDir: ${realCwd}`)
    }

    const effectiveTemp = overrideTempDir !== undefined ? overrideTempDir : tempDir
    let realTemp = null
    if (effectiveTemp !== null && effectiveTemp !== undefined) {
      if (typeof effectiveTemp !== 'string' || !path.isAbsolute(effectiveTemp)) {
        return failure('UNSUPPORTED_CONTAINMENT', 'tempDir must be an absolute directory path or null')
      }
      try {
        const stat = fs.statSync(effectiveTemp)
        if (!stat.isDirectory()) return failure('UNSUPPORTED_CONTAINMENT', 'tempDir is not a directory')
        realTemp = fs.realpathSync.native(effectiveTemp)
      } catch (error) {
        return failure('UNSUPPORTED_CONTAINMENT', `tempDir unavailable: ${String(error?.message ?? error)}`)
      }
      if (containsDirectory(realWorkspace, realTemp) || containsDirectory(realTemp, realWorkspace)) {
        return failure('UNSUPPORTED_CONTAINMENT', `tempDir must be disjoint from workspaceDir: workspace=${realWorkspace}; temp=${realTemp}`)
      }
    }

    return { ok: true, workspaceRoot: realWorkspace, cwd: realCwd, tempDir: realTemp }
  }

  return {
    id: 'windows-acl',
    isSupported() {
      return platform === 'win32'
    },
    validateBoundary,
    async execute({ executable, args = [], cwd, workspaceDir, timeoutMs = 30000 } = {}) {
      if (platform !== 'win32') {
        return failure('UNSUPPORTED_CONTAINMENT', `Windows ACL containment is unsupported on platform ${platform}`)
      }
      if (typeof executable !== 'string' || executable.trim() === '') {
        return failure('invalid-command', 'Executable is required')
      }
      const boundary = validateBoundary({ workspaceDir, cwd })
      if (!boundary.ok) return boundary

      let aclMod
      try {
        aclMod = loadWindowsAcl ? await loadWindowsAcl() : await defaultLoadWindowsAcl()
      } catch (error) {
        return failure('UNSUPPORTED_CONTAINMENT', `Windows ACL module unavailable: ${String(error?.message ?? error)}`)
      }

      const { AclSandbox, workspaceWriteSid, tempWriteSid, assertTempRootOutsideWorkspace } = aclMod ?? {}
      if (typeof AclSandbox !== 'function' || typeof workspaceWriteSid !== 'function') {
        return failure('UNSUPPORTED_CONTAINMENT', 'Windows ACL module missing required exports')
      }

      if (boundary.tempDir !== null) {
        try {
          if (typeof assertTempRootOutsideWorkspace === 'function') {
            assertTempRootOutsideWorkspace(boundary.workspaceRoot, boundary.tempDir)
          }
          if (typeof tempWriteSid !== 'function') {
            return failure('UNSUPPORTED_CONTAINMENT', 'Windows ACL module missing tempWriteSid export')
          }
        } catch (error) {
          return failure('UNSUPPORTED_CONTAINMENT', String(error?.message ?? error))
        }
      }

      const writeSid = workspaceWriteSid(boundary.workspaceRoot)
      const tempSid = boundary.tempDir !== null ? tempWriteSid(boundary.tempDir) : undefined
      let sandbox
      try {
        sandbox = new AclSandbox({
          mode: 'workspace-write',
          writableDirs: [boundary.workspaceRoot],
          tempDir: boundary.tempDir,
          writeSid,
          ...(tempSid ? { tempWriteSid: tempSid } : {}),
        })
        await sandbox.init()
      } catch (error) {
        try { sandbox?.dispose?.() } catch { /* best-effort cleanup */ }
        return failure('UNSUPPORTED_CONTAINMENT', `Windows ACL containment could not be established: ${String(error?.message ?? error)}`)
      }

      let timedOut = false
      let timer = null
      let pid = null
      try {
        const child = sandbox.spawn({
          command: executable,
          args: Array.isArray(args) ? args : [],
          cwd: boundary.cwd,
          stdio: 'pipe',
        })
        pid = child.pid ?? null
        if (pid !== null) activeChildren.add(pid)
        const waitPromise = child.wait()
        const waited = await new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            timedOut = true
            if (pid !== null) {
              try { process.kill(pid, 'SIGKILL') } catch { /* process may have exited */ }
            }
          }, timeoutMs)
          waitPromise.then(resolve, reject)
        })
        const stdout = Buffer.isBuffer(waited?.stdout) ? waited.stdout.toString('utf8').slice(0, 8000) : String(waited?.stdout ?? '').slice(0, 8000)
        const stderr = Buffer.isBuffer(waited?.stderr) ? waited.stderr.toString('utf8').slice(0, 4000) : String(waited?.stderr ?? '').slice(0, 4000)
        const exitCode = waited?.exitCode ?? null
        return {
          ok: exitCode === 0 && !timedOut,
          result: {
            exitCode,
            timedOut,
            stdout,
            stderr,
            spawned: true,
            pid,
            accessMode: 'restricted',
            sandboxed: true,
            containment: 'windows-acl',
            workspaceRoot: boundary.workspaceRoot,
          },
        }
      } catch (error) {
        return failure('UNSUPPORTED_CONTAINMENT', `Contained execution failed: ${String(error?.message ?? error)}`)
      } finally {
        clearTimeout(timer)
        if (pid !== null) activeChildren.delete(pid)
        try { sandbox.dispose() } catch { /* dispose failures must not mask execution outcome */ }
      }
    },
    async dispose() {
      for (const pid of activeChildren) {
        try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
      }
      activeChildren.clear()
    },
  }
}

/** Build an adapter that requires either OS containment (restricted) or a durable, one-use owner grant (full-access). */
export function createGrantedCli({
  executionMode = 'restricted',
  allowlist = [],
  workspaceDir,
  timeoutMs = DEFAULT_TOOL_TIMEOUT_MS,
  maxTimeoutMs,
  grantHome,
  authorizeFullAccess,
  audit,
  env = {},
  containmentProvider = null,
  enableWindowsAcl = false,
  tempDir = null,
} = {}) {
  const active = new Set()
  let closed = false
  const safeEnv = Object.fromEntries(Object.entries(env).filter(([key]) => SAFE_ENV_KEYS.includes(key)))
  const resolvedProvider = containmentProvider ?? (enableWindowsAcl === true ? createWindowsAclContainmentProvider({ tempDir }) : null)
  // Hard-cap của bridge cho timeoutMs do model chọn; sai ⇒ lỗi ngay lúc dựng.
  const toolTimeoutCapMs = readTimeoutCap(maxTimeoutMs)

  async function executeRestricted(args, effectiveTimeoutMs) {
    if (!resolvedProvider) {
      return failure('UNSUPPORTED_CONTAINMENT', 'Restricted CLI has no OS containment provider; execution blocked')
    }
    if (typeof resolvedProvider.isSupported === 'function' && !resolvedProvider.isSupported()) {
      return failure('UNSUPPORTED_CONTAINMENT', 'OS containment provider is unavailable on this platform')
    }
    if (!Array.isArray(args.command) || !args.command.length || args.command.some((v) => typeof v !== 'string') || args.command[0].trim() === '') {
      return failure('invalid-command', 'A non-empty command array of strings is required')
    }
    if (!matchesAllowlist(allowlist, args.command[0])) {
      return failure('executable-not-trusted', 'Executable does not match configured allowlist')
    }
    if (typeof workspaceDir !== 'string' || !path.isAbsolute(workspaceDir)) {
      return failure('UNSUPPORTED_CONTAINMENT', 'An absolute workspaceDir is required for restricted execution')
    }
    let realWorkspace
    try {
      const stat = fs.statSync(workspaceDir)
      if (!stat.isDirectory()) return failure('UNSUPPORTED_CONTAINMENT', 'workspaceDir is not a directory')
      realWorkspace = fs.realpathSync.native(workspaceDir)
    } catch (error) {
      return failure('UNSUPPORTED_CONTAINMENT', `workspaceDir unavailable: ${String(error?.message ?? error)}`)
    }
    const candidateCwd = args.cwd ? (path.isAbsolute(args.cwd) ? path.resolve(args.cwd) : path.resolve(realWorkspace, args.cwd)) : realWorkspace
    let realCwd
    try {
      const stat = fs.statSync(candidateCwd)
      if (!stat.isDirectory()) return failure('UNSUPPORTED_CONTAINMENT', 'Working directory is not a directory')
      realCwd = fs.realpathSync.native(candidateCwd)
    } catch (error) {
      return failure('UNSUPPORTED_CONTAINMENT', `Working directory unavailable: ${String(error?.message ?? error)}`)
    }
    if (!containsDirectory(realWorkspace, realCwd)) {
      return failure('UNSUPPORTED_CONTAINMENT', `Working directory escapes workspaceDir: ${realCwd}`)
    }
    if (typeof resolvedProvider.validateBoundary === 'function') {
      try {
        const boundary = resolvedProvider.validateBoundary({ workspaceDir: realWorkspace, cwd: realCwd, tempDir })
        if (!boundary?.ok) {
          return failure('UNSUPPORTED_CONTAINMENT', boundary?.error ?? 'Containment boundary check failed')
        }
      } catch (error) {
        return failure('UNSUPPORTED_CONTAINMENT', String(error?.message ?? error))
      }
    }

    let execResult
    const t0 = Date.now()
    try {
      execResult = await resolvedProvider.execute({
        executable: args.command[0],
        args: args.command.slice(1),
        cwd: realCwd,
        workspaceDir: realWorkspace,
        timeoutMs: effectiveTimeoutMs,
        env: safeEnv,
      })
    } catch (error) {
      return failure('UNSUPPORTED_CONTAINMENT', `Containment execution failed: ${String(error?.message ?? error)}`, { elapsedMs: Date.now() - t0, timeoutMs: effectiveTimeoutMs })
    }
    if (closed) return failure('adapter-stopped', 'Adapter stopped during contained execution')
    if (!execResult || typeof execResult !== 'object') {
      return failure('UNSUPPORTED_CONTAINMENT', 'Containment provider returned no result')
    }
    if (!execResult.ok && execResult.code === 'UNSUPPORTED_CONTAINMENT') {
      return failure('UNSUPPORTED_CONTAINMENT', execResult.error ?? 'Containment could not be established')
    }

    const normalizedResult = {
      ...(execResult.result ?? {}),
      accessMode: 'restricted',
      sandboxed: true,
      timeoutMs: effectiveTimeoutMs,
      // Model thấy ngay ở tool result lượt kế tiếp (không cần đọc journal):
      // thời gian thực của lệnh vừa chạy + timeout đã áp dụng.
      elapsedMs: Date.now() - t0,
    }
    if (typeof audit === 'function') {
      try {
        await audit({
          type: 'restricted.executed',
          accessMode: 'restricted',
          sandboxed: true,
          containment: resolvedProvider.id ?? 'windows-acl',
          executable: args.command[0],
          cwd: realCwd,
          workspaceDir: realWorkspace,
          ok: execResult.ok === true,
          exitCode: normalizedResult.exitCode ?? null,
          timeoutMs: effectiveTimeoutMs,
        })
      } catch {
        return failure('audit-outcome-unknown', 'Restricted process ran before action auditing failed; do not retry automatically')
      }
    }
    if (execResult.ok !== true) {
      return {
        ok: false,
        code: execResult.code ?? 'restricted-execution-failed',
        error: execResult.error ?? `Restricted command exited with code ${String(normalizedResult.exitCode)}`,
        result: normalizedResult,
      }
    }
    return { ok: true, result: normalizedResult }
  }

  return {
    id: 'cli',
    async execute(tool, args) {
      if (closed) return failure('adapter-stopped', 'Adapter has stopped')
      if (tool.name !== 'cli_run') return failure('unknown-cli-tool', 'CLI accepts cli_run only')
      // Model được chọn timeoutMs cho từng call nhưng bị chặn ở hard-cap của
      // bridge; vượt cap ⇒ fail-closed TRƯỚC khi spawn hoặc consume grant.
      const resolvedTimeout = resolveToolTimeoutMs(args, { defaultTimeoutMs: timeoutMs, maxTimeoutMs: toolTimeoutCapMs })
      if (!resolvedTimeout.ok) {
        return failure(resolvedTimeout.code, resolvedTimeout.error, { requestedTimeoutMs: resolvedTimeout.requestedTimeoutMs ?? null, maxTimeoutMs: toolTimeoutCapMs })
      }
      const effectiveTimeoutMs = resolvedTimeout.timeoutMs
      if (executionMode === 'restricted') {
        return await executeRestricted(args ?? {}, effectiveTimeoutMs)
      }
      if (executionMode !== 'full-access') return failure('UNSUPPORTED_CONTAINMENT', 'Restricted CLI has no OS containment provider; execution blocked')
      if (typeof authorizeFullAccess !== 'function' || typeof audit !== 'function' || !path.isAbsolute(grantHome ?? '')) return failure('full-access-not-authorized', 'Full access requires an owner channel, durable grants and action auditing')
      if (!Array.isArray(args.command) || !args.command.length || args.command.some((v) => typeof v !== 'string') || !path.isAbsolute(args.command[0])) return failure('invalid-command', 'An absolute executable and string arguments are required')
      let executable, hash
      try { executable = fs.realpathSync.native(args.command[0]); hash = digest(fs.readFileSync(executable)) } catch (error) { return failure('executable-unavailable', String(error.message)) }
      const trusted = allowlist.find((entry) => typeof entry === 'object' && entry.path === executable && entry.sha256 === hash)
      if (!trusted) return failure('executable-not-trusted', 'Executable path and SHA-256 do not match configured identity')
      const cwd = path.resolve(args.cwd ?? workspaceDir)
      const commandSha256 = digest(JSON.stringify({ executable, hash, args: args.command.slice(1), cwd, env: safeEnv }))
      const request = { accessMode: 'full-access', sandboxed: false, executable, executableSha256: hash, args: args.command.slice(1), cwd, commandSha256 }
      let grant
      try { grant = await authorizeFullAccess(request) } catch (error) { return failure('grant-channel-failed', String(error.message)) }
      if (closed) return failure('adapter-stopped', 'Adapter stopped while awaiting authorization')
      if (!grant || typeof grant.id !== 'string' || !grant.id || typeof grant.owner !== 'string' || !grant.owner || grant.commandSha256 !== commandSha256 || !Number.isFinite(grant.expiresAt) || grant.expiresAt <= Date.now()) return failure('grant-invalid', 'Missing, expired or mismatched full-access grant')
      try {
        fs.mkdirSync(grantHome, { recursive: true })
        const fd = fs.openSync(path.join(grantHome, digest(grant.id) + '.used'), 'wx')
        try { fs.writeFileSync(fd, JSON.stringify({ commandSha256, owner: grant.owner, at: new Date().toISOString() })); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      } catch (error) { return failure(error.code === 'EEXIST' ? 'grant-replayed' : 'grant-record-failed', 'Grant cannot be durably consumed; no process launched') }
      try { await audit({ type: 'privileged.authorized', grantId: grant.id, owner: grant.owner, commandSha256, accessMode: 'full-access', sandboxed: false, timeoutMs: effectiveTimeoutMs }) } catch { return failure('audit-unavailable', 'Action audit failed before execution; grant remains consumed') }
      if (closed || grant.expiresAt <= Date.now()) return failure('grant-expired-or-stopped', 'Grant expired or adapter stopped before launch')
      if (fs.realpathSync.native(executable) !== executable || digest(fs.readFileSync(executable)) !== hash) return failure('executable-changed', 'Executable identity changed while awaiting authorization')
      return await new Promise((resolve) => {
        const t0 = Date.now()
        let startedAudit = Promise.resolve()
        let child, stdout = '', stderr = '', timedOut = false, settled = false, auditFailed = false
        const finish = async (result) => {
          if (settled) return; settled = true; clearTimeout(timer); if (child) active.delete(child)
          await startedAudit
          try { await audit({ type: 'privileged.finished', grantId: grant.id, pid: child?.pid ?? null, exitCode: result.result?.exitCode ?? null, timedOut }) } catch { resolve(failure('audit-outcome-unknown', 'Process may have run; final audit failed; do not retry automatically')); return }
          resolve(auditFailed ? failure('audit-outcome-unknown', 'Process may have run before action auditing failed; do not retry automatically') : result)
        }
        let timer
        try { child = spawn(executable, args.command.slice(1), { cwd, env: safeEnv, shell: false, windowsHide: true }); active.add(child) } catch (error) { void finish(failure('spawn-failed', String(error.message))); return }
        timer = setTimeout(() => { timedOut = true; if (active.has(child)) child.kill('SIGKILL') }, effectiveTimeoutMs)
        child.once('spawn', () => { startedAudit = Promise.resolve().then(() => audit({ type: 'privileged.started', grantId: grant.id, pid: child.pid, accessMode: 'full-access', sandboxed: false })).catch(() => { auditFailed = true; if (active.has(child)) child.kill('SIGKILL') }) })
        child.stdout?.on('data', (d) => { if (stdout.length < 8000) stdout += String(d).slice(0, 8000 - stdout.length) })
        child.stderr?.on('data', (d) => { if (stderr.length < 4000) stderr += String(d).slice(0, 4000 - stderr.length) })
        child.once('error', (error) => { void finish(failure('spawn-error', String(error.message))) })
        child.once('close', (code) => { void finish({ ok: code === 0 && !timedOut, result: { exitCode: code, timedOut, stdout, stderr, spawned: true, accessMode: 'full-access', sandboxed: false, externalEffects: 'UNKNOWN', descendantCleanup: 'UNKNOWN', timeoutMs: effectiveTimeoutMs, elapsedMs: Date.now() - t0 } }) })
      })
    },
    /** Terminate only live handles acquired by this adapter, never an arbitrary PID. */
    async dispose() {
      closed = true
      await Promise.all([
        ...[...active].map((child) => new Promise((resolve) => { child.once('exit', resolve); child.once('error', resolve); child.kill('SIGKILL') })),
        resolvedProvider?.dispose?.() ?? Promise.resolve(),
      ])
    },
  }
}
