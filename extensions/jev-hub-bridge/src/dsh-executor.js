// dsh-executor.js — Executor B "dsh-agent-loop": spawn mot process con DSH CLI
// headless (agent-loop THAT cua DSH) — model = faux-nim (plugin adapter, KHONG
// model that; NIM-chay-that = unknown).
//
// GATE 2.1 P0 (JEV-R-005 điều kiện 1): spawn FAIL-CLOSED theo isolation — thiếu
// AXIO_DSH_HOME/DSH_HOME hợp lệ / path tương đối / ngoài scratch root được cấp /
// trỏ vào ~/.dsh thật ⇒ IsolationError CÓ CẤU TRÚC, KHÔNG spawn, KHÔNG fallback.
// config isolation resolve MỘT lần ở index.js (isolation.js — một nguồn) rồi
// truyền vào đây; spawn kiểm TRƯỚC KHI spawn (phòng thủ sâu — engine cũng gate).
//
// Ranh giới: tool-call trong phiên do DSH duyet (permission workspace-write +
// approval policy cua CLI); bridge khong tra loi permission nao (§5.2).
// Idempotency khong native o process spawn ⇒ nam o JOURNAL cua bridge
// (recover.js): chi spawn lai khi side-effect chua xay ra.

import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { pathToFileURL } from 'node:url'
import { IsolationError, ISOLATION_CODES } from './isolation.js'
import { declareCapabilities } from './dispatcher/agent-execution-adapter.js'
import { isValidCliModel } from './executors/cli-model.js'
import { forceKillChild } from './executors/cli-agent-adapter.js'

/**
 * G1.4 PHASE A1: child-handle facade over a Native WorkerHost record, so the
 * existing runtime ports (children map, once('exit'), kill(pid)) work
 * unchanged in native mode. `exit` fires only after the OS-observed exit.
 */
class NativeChildHandle extends EventEmitter {
  constructor(executor, pid, identity) {
    super()
    this.executor = executor
    this.pid = pid
    this.identity = identity
    this.killed = false
  }

  kill() {
    this.killed = true
    return this.executor.stopNative(this.pid)
  }
}

// G1 capability metadata (REVIEW-12) cho đường dsh-agent-loop, khai từ GÓC NHÌN
// CỦA BRIDGE: vòng agent native thuộc về process con DSH — bridge quan sát qua
// exit/journal và KHÔNG can thiệp từng model call/tool call. Những gì bridge
// làm được (permission gate trước spawn, supervised stop terminal) khai
// supported; những gì không thấy (stream, usage, model selection) khai
// unsupported — declaration không được vượt runtime.
const DSH_EXECUTION_CAPABILITIES = {
  nativeToolCalling: { supported: true, reason: 'native DSH agent loop handles tool calls inside the child process; bridge does not intercept each call' },
  streaming: { supported: false, reason: 'bridge observes via exit + workspace inventory; cannot see stream from child process' },
  usageSignals: { supported: true, reason: 'headless JSON stream reports per-step usage (status step_end); the bridge sums it after exit' },
  permissionInterception: { supported: true, reason: 'engine gates spec.writes BEFORE spawn (checkTaskWrites) — side effects outside boundary are never spawned' },
  cancellation: { supported: true, reason: 'supervised stop via command plane is TERMINAL (no recovery); cancel targets actual owner: DSH child process tree' },
  sessionPersistence: { supported: true, reason: 'DSH owns its native session log; bridge does not copy it into orchestration journal (one source each side)' },
  modelProviderSelection: { supported: true, reason: 'bridge selects the worker model through a per-run --patch overlay when a task names one' },
  structuredExecutionEvents: { supported: true, reason: 'spawn intent/dispatched/worker exit/reconciled/loop-owner via engine.ev() (single writer); no per-tool-call receipt — native boundary' },
}

/**
 * Whether a model id may be written into the worker's model patch as YAML.
 * The shared CLI model pattern already rejects whitespace, newlines and a
 * leading flag dash; a BYOA pool reference is not a NIM model id.
 * @param {unknown} model
 * @returns {boolean}
 */
export function isValidDshWorkerModel(model) {
  return typeof model === 'string' && model.trim() === model && isValidCliModel(model) && !model.startsWith('byoa:')
}

function dshModelPatchReadiness(patchFile) {
  if (patchFile === undefined) return { ok: true, reason: null }
  if (typeof patchFile !== 'string' || patchFile.trim() === '') {
    return {
      ok: false,
      reason: 'no real model configured for dsh-agent-loop: missing NIM API key (NENE_KEY_NVIDIA); the launcher did not write a worker model patch',
    }
  }
  try {
    if (!fs.statSync(patchFile).isFile()) return { ok: false, reason: `worker model patch is not a file: ${patchFile}` }
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: false, reason: `worker model patch is missing: ${patchFile}` }
    return { ok: false, reason: `worker model patch is unreadable: ${String(error?.message ?? error)}` }
  }
  return { ok: true, reason: null }
}

function patchModelRow(patchText, model) {
  const lines = String(patchText ?? '').split(/\r?\n/)
  let rowIndent = -1
  let modelIndent = ''
  let replaced = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (rowIndent < 0) {
      const header = /^(\s*)-\s+id:\s*agent-default-model\s*$/.exec(line)
      if (header) rowIndent = header[1].length
      continue
    }
    const indentMatch = /^(\s*)/.exec(line)
    const indent = indentMatch ? indentMatch[1].length : 0
    if (line.trim() !== '' && indent <= rowIndent) {
      rowIndent = -1
      const next = /^(\s*)-\s+id:\s*agent-default-model\s*$/.exec(line)
      if (next) rowIndent = next[1].length
      continue
    }
    const modelRow = /^(\s*)model\s*:\s*.*$/.exec(line)
    if (modelRow) {
      modelIndent = modelRow[1]
      lines[index] = `${modelIndent}model: ${model}`
      replaced = true
      break
    }
  }
  if (!replaced) {
    const error = new Error('worker model patch has no agent-default-model model row to override')
    error.code = 'DSH_WORKER_PATCH_NO_DEFAULT_MODEL'
    throw error
  }
  return lines.join('\n')
}

function defaultModelInPatch(patchText) {
  const lines = String(patchText ?? '').split(/\r?\n/)
  let rowIndent = -1
  for (const line of lines) {
    if (rowIndent < 0) {
      const header = /^(\s*)-\s+id:\s*agent-default-model\s*$/.exec(line)
      if (header) rowIndent = header[1].length
      continue
    }
    const indentMatch = /^(\s*)/.exec(line)
    const indent = indentMatch ? indentMatch[1].length : 0
    if (line.trim() !== '' && indent <= rowIndent) {
      rowIndent = -1
      const next = /^(\s*)-\s+id:\s*agent-default-model\s*$/.exec(line)
      if (next) rowIndent = next[1].length
      continue
    }
    const modelRow = /^\s*model\s*:\s*(.+?)\s*$/.exec(line)
    if (modelRow) return modelRow[1].replace(/^['"]|['"]$/g, '')
  }
  return null
}

function readDefaultModelFromPatch(patchFile) {
  if (typeof patchFile !== 'string' || patchFile.trim() === '') return null
  try {
    return defaultModelInPatch(fs.readFileSync(patchFile, 'utf8'))
  } catch {
    return null
  }
}

export class DshExecutor {
  constructor({ cliEntry, dshHome, agentsHome, patchFile, tsxEsm, isolation = null, native = null, patchDir = null, log = () => {} }) {
    this.children = new Map()
    this.spawnSeq = 0
    /** G1.4 A1: { host, brand } from createNativeWorkerHost, or null for legacy spawn. */
    this.native = native
    /** pid -> { command } for native-host workers. */
    this.nativeByPid = new Map()
    // Ngân sách token: hợp đồng executor khai báo khả năng enforce THẬT. DSH
    // headless reports per-step usage after exit, but has no mid-run token stop
    // or budget gate, so only hardCap=false is honest.
    this.budgetCapability = {
      hardCap: false,
      usageSignal: true,
      reason: 'headless JSON stream reports per-step usage after exit; no mid-run token-based stop',
    }
    this.cliEntry = cliEntry
    this.dshHome = dshHome
    this.agentsHome = agentsHome
    this.patchFile = patchFile ?? null
    this.patchDir = patchDir ?? null
    /** Per-run patches created for tasks that select a model; removed when the worker exits. */
    this.runPatches = new Set()
    const readiness = dshModelPatchReadiness(patchFile)
    this.modelConfigured = readiness.ok
    this.modelUnavailableReason = readiness.reason
    this.defaultWorkerModel = readDefaultModelFromPatch(patchFile)
    // Isolation config (GATE 2.1 P0): bắt buộc cho spawn thật. Null ⇒ fail-closed.
    this.isolation = isolation
    // tsx/esm phải resolve theo ĐƯỜNG TUYỆT ĐỐI: cwd của process con là workspace
    // task (không có node_modules) — `--import tsx/esm` bare sẽ ERR_MODULE_NOT_FOUND
    // (observed 15/11, log dsh-b-*.stderr.log). cliEntry = <repo>/apps/cli/src/bin.ts
    // ⇒ src → cli → apps → <repo> (3 cấp "..") nơi tsx nằm ở root node_modules.
    // Without a CLI entry the bridge still runs other workers; the adapter registry reports this one as unavailable.
    this.tsxEsm = tsxEsm ?? process.env.AXIO_TSX_ESM
      ?? (cliEntry ? pathToFileURL(path.resolve(path.dirname(cliEntry), '..', '..', '..', 'node_modules', 'tsx', 'dist', 'esm', 'index.mjs')).href : null)
    this.log = log
  }

  /**
   * G1.2: capability descriptor cho đường dsh-agent-loop — declareCapabilities
   * fail loud khi thiếu/lạ, nên descriptor này luôn ĐỦ 8 mục và trùng khớp
   * danh mục đóng của AgentExecutionAdapter (một nguồn capability metadata).
   */
  describeCapabilities() {
    return declareCapabilities(DSH_EXECUTION_CAPABILITIES)
  }

  /**
   * Cổng isolation TRƯỚC spawn (P0 — fail-closed). Ném IsolationError CÓ CẤU TRÚC
   * khi không spawn được an toàn; KHÔNG bao giờ fallback về ~/.dsh thật.
   */
  assertSpawnIsolation() {
    const iso = this.isolation
    if (!iso || iso.ok !== true) {
      throw new IsolationError({
        code: iso?.code ?? ISOLATION_CODES.NOT_CONFIGURED,
        message: iso?.message ?? 'isolation not resolved — NOT spawning worker (fail-closed, no fallback)',
        detail: iso?.detail ?? {},
      })
    }
    // Home dùng cho process con CHỈ LẤY từ canonical đã xác thực — không đọc lại env
    // (env có thể bị thay giữa chừng; canonical đã realpath + kiểm trong scratch).
    this.dshHome = iso.dshHome
    this.agentsHome = iso.agentsHome
  }

  /**
   * Write a per-run patch overlay for one explicit task model and track it for cleanup.
   * @param {string} stamp Unique spawn stamp.
   * @param {string} model Validated NIM model id.
   * @returns {string} Absolute patch path inside the bridge home.
   */
  #createRunPatch(stamp, model) {
    const base = this.patchFile
    if (typeof base !== 'string' || base.trim() === '' || !fs.existsSync(base)) {
      const error = new Error('worker model patch is missing; cannot select a task model for dsh-agent-loop')
      error.code = 'DSH_WORKER_PATCH_MISSING'
      throw error
    }
    const text = patchModelRow(fs.readFileSync(base, 'utf8'), model)
    const dir = this.patchDir ?? (this.isolation?.dshHome ? path.dirname(this.isolation.dshHome) : null)
    if (!dir) {
      const error = new Error('worker model patch directory is not configured')
      error.code = 'DSH_WORKER_PATCH_NO_DIR'
      throw error
    }
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `dsh-worker-run-${stamp}.patch.yml`)
    fs.writeFileSync(file, text, 'utf8')
    this.runPatches.add(file)
    return file
  }

  /**
   * Spawn 1 headless run. Trả handle { pid, exitPromise } — exitPromise resolve
   * { code, stdoutTail, stderrTail, killed, timedOut }.
   * stdout/stderr ghi file (outPath/errPath) để evidence giữ nguyên sau crash.
   * Native mode (G1.4 A1): process đi qua Win32ProcessWorkerHost (Job ownership),
   * lifecycle vào cùng events.jsonl qua store (một writer); stdout frames vẫn
   * được ghi ra outPath để evidence không đổi hình dạng.
   * @param {object} options Spawn inputs.
   * @param {string} options.prompt Task prompt.
   * @param {string} options.cwd Task workspace.
   * @param {string} options.workRoot Directory for stdout/stderr evidence logs.
   * @param {object|null} [options.fauxWrite] Faux adapter write spec for tests.
   * @param {string|null} [options.taskId] Task id for native spawn records.
   * @param {string|null} [options.model] Optional NIM model override.
   * @param {number|null} [options.timeoutMs] Run limit; the process tree is killed when it passes.
   * @returns {{pid: number, exitPromise: Promise<object>, outPath: string, errPath: string, child?: object, model: string|null, patchFile: string|null}}
   */
  spawn({ prompt, cwd, workRoot, fauxWrite = null, taskId = null, model = null, timeoutMs = null }) {
    this.assertSpawnIsolation()
    let requestedModel = null
    if (model !== null && model !== undefined && model !== '') {
      if (typeof model !== 'string' || !isValidDshWorkerModel(model.trim())) {
        const error = new Error(`invalid model for dsh-agent-loop: ${JSON.stringify(String(model).slice(0, 120))} (expected a NIM model id)`)
        error.code = 'DSH_MODEL_INVALID'
        throw error
      }
      requestedModel = model.trim()
    }
    fs.mkdirSync(cwd, { recursive: true })
    this.spawnSeq += 1
    const stamp = `${Date.now()}-${this.spawnSeq}`
    const outPath = path.join(workRoot, `dsh-b-${stamp}.stdout.log`)
    const errPath = path.join(workRoot, `dsh-b-${stamp}.stderr.log`)
    fs.closeSync(fs.openSync(outPath, 'a'))
    fs.closeSync(fs.openSync(errPath, 'a'))

    let patchFile = this.patchFile
    let runPatchFile = null
    if (requestedModel !== null) {
      runPatchFile = this.#createRunPatch(stamp, requestedModel)
      patchFile = runPatchFile
    }
    const cleanupPatch = () => {
      if (!runPatchFile) return
      this.runPatches.delete(runPatchFile)
      try { fs.rmSync(runPatchFile, { force: true }) } catch { /* best-effort cleanup of the per-run overlay */ }
    }

    const args = []
    if (this.cliEntry.endsWith('.ts')) {
      // Source run cần tsx/esm với đường tuyệt đối (cwd con là workspace task).
      args.push('--import', this.tsxEsm)
    }
    // Launcher flags (--profile, --patch) PHẢI đứng trước app flags (--json...):
    // "Launcher flags must come before app arguments" — --patch sau app flags bị
    // headless chối "unknown option" (observed 15/11).
    args.push(this.cliEntry, '--profile', 'headless')
    if (patchFile) args.push('--patch', patchFile)
    args.push(
      '--json',
      '--permission-mode', 'workspace-write',
      '--approval-policy', 'never',
    )
    args.push(prompt)

    // Env BẮT BUỘC override: env agent có sẵn DSH_HOME trỏ home thật (bẫy đã ghi).
    // GATE 2.1 P0: giá trị đến từ isolation canonical (đã xác thực trong scratch),
    // KHÔNG từ env thô.
    const env = { ...process.env }
    env.DSH_HOME = this.isolation.dshHome
    env.DSH_AGENTS_HOME = this.isolation.agentsHome
    env.DSH_TELEMETRY_DISABLED = '1'
    delete env.ELECTRON_RUN_AS_NODE
    // Deployment may hold the faux worker open after its first turn: the crash
    // and stop tests need a live worker to act on, and the window is explicit
    // configuration rather than a hidden constant.
    if (env.AXIO_FAUX_SLOW_FINISH_MS) env.AXIO_FAUX_SLOW_FINISH_MS = String(env.AXIO_FAUX_SLOW_FINISH_MS)
    // Faux-nim (Task B) đọc write spec từ env của process con — mỗi run một bộ.
    if (fauxWrite) {
      env.AXIO_FAUX_WRITE_PATH = fauxWrite.path
      env.AXIO_FAUX_WRITE_CONTENT = fauxWrite.content
      // Số attempt hiện tại — faux adapter dùng cho knob corrupt-first (test cơ
      // chế P3: coder sai ở lượt 1, reviewer REJECT, repair lượt 2 viết đúng).
      env.AXIO_FAUX_ATTEMPT = String(fauxWrite.attempt ?? 1)
    }

    const effectiveModel = requestedModel ?? this.defaultWorkerModel
    this.log(`spawn dsh headless cwd=${cwd} dshHome=${this.isolation.dshHome} patch=${patchFile ?? 'none'} model=${effectiveModel ?? 'default'} timeoutMs=${timeoutMs ?? 'none'} native=${this.native ? 'yes' : 'no'}`)
    // Native mode returns a Promise (host.spawnWorker is async); legacy mode
    // returns the handle synchronously so engine journal order is unchanged.
    if (this.native) {
      return this.spawnNative({ args, env, cwd, outPath, errPath, stamp, taskId, cleanupPatch, timeoutMs, model: effectiveModel, patchFile: patchFile ?? null })
        .catch((error) => { cleanupPatch(); throw error })
    }
    const out = fs.openSync(outPath, 'a')
    const err = fs.openSync(errPath, 'a')
    let child
    try {
      child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, err], windowsHide: true })
    } catch (error) {
      cleanupPatch()
      throw error
    } finally {
      fs.closeSync(out)
      fs.closeSync(err)
    }
    this.children.set(child.pid, child)

    const exitPromise = new Promise((resolve) => {
      let settled = false
      let killed = false
      let timedOut = false
      let limitTimer = null
      const finish = (result) => {
        if (settled) return
        settled = true
        if (limitTimer !== null) { clearTimeout(limitTimer); limitTimer = null }
        cleanupPatch()
        this.children.delete(child.pid)
        resolve({
          ...result,
          killed: result.killed === true || killed || timedOut,
          timedOut,
          timeoutMs: Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : null,
          stdoutTail: tailOf(outPath),
          stderrTail: tailOf(errPath),
          outPath,
          errPath,
        })
      }
      child.on('exit', (code, signal) => {
        if (signal) killed = true
        finish({ code, signal })
      })
      child.on('error', (error) => {
        finish({ code: -1, error: String(error), signal: null })
      })
      const limit = Number(timeoutMs)
      if (Number.isFinite(limit) && limit > 0) {
        limitTimer = setTimeout(() => {
          if (settled) return
          timedOut = true
          forceKillChild(child)
        }, limit)
        limitTimer.unref?.()
      }
    })

    return { pid: child.pid, exitPromise, outPath, errPath, child, model: effectiveModel, patchFile: patchFile ?? null }
  }

  /**
   * G1.4 A1 native spawn: one worker through the Win32ProcessWorkerHost.
   * Lifecycle events (worker.spawn-requested/running/...) được host emit qua
   * sink → store.append (một writer duy nhất trên events.jsonl). stdout
   * frames ghi ra outPath, stderr lines ra errPath — evidence giữ nguyên.
   *
   * Note on `Win32ProcessWorkerHost` (`packages/subprocess/worker-host/lib/index.js`):
   * `Win32ProcessWorkerHost` binds `#cwd` and `#env` at host construction time
   * and its `SpawnWorkerCommand` does not consume per-command `cwd`/`env`.
   * Only pass `cwd`/`env` on the command when the native host explicitly opts in
   * (`native.supportsCommandCwd === true` or `host.supportsCommandCwd === true`);
   * otherwise log a diagnostic guard when per-task `cwd` differs from `process.cwd()`.
   */
  async spawnNative({ args, env, cwd, outPath, errPath, stamp, taskId, cleanupPatch = () => {}, timeoutMs = null, model = null, patchFile = null }) {
    const { host, brand } = this.native
    const workerId = brand.brandString(`dsh-w-${stamp}`)
    const attemptId = brand.brandString(`attempt-${stamp}`)
    const supportsOverrides = this.native?.supportsCommandCwd === true || host?.supportsCommandCwd === true
    if (!supportsOverrides && cwd && path.resolve(cwd) !== path.resolve(process.cwd())) {
      this.log(`spawnNative guard: Win32ProcessWorkerHost binds cwd/env at host construction; per-task cwd=${cwd} is not forwarded`)
    }
    const command = {
      workerId,
      attemptId,
      leaseGeneration: brand.brandNumber(1),
      taskId: brand.brandString(taskId ?? 'task-unknown'),
      commandLine: process.execPath,
      args,
      ...(supportsOverrides ? { cwd, env } : {}),
    }
    const record = await host.spawnWorker({ ...command, capabilities: ['force-terminate'] })
    // The host re-brands the worker id (w-<pid>-<gen>); follow-up calls need
    // { workerId: record.workerId, attemptId, leaseGeneration: identity.leaseGeneration }.
    const followCmd = { workerId: record.workerId, attemptId: command.attemptId, leaseGeneration: record.identity.leaseGeneration }
    const pid = record.identity.pid
    const handle = new NativeChildHandle(this, pid, followCmd)
    this.children.set(pid, handle)
    this.nativeByPid.set(pid, { followCmd })
    const adapter = host.stdioAdapter(followCmd)
    adapter?.on('frame', (frame) => { try { fs.appendFileSync(outPath, `${JSON.stringify(frame)}\n`) } catch { /* evidence best-effort */ } })
    adapter?.on('stderr', (line) => { try { fs.appendFileSync(errPath, `${line}\n`) } catch { /* best-effort */ } })
    // G2 D2: a pseudoconsole worker streams rendered console text instead of
    // JSONL frames; the same evidence files keep the same meaning.
    const terminal = host.conptyAdapter(followCmd)
    terminal?.on('output', (text) => { try { fs.appendFileSync(outPath, text) } catch { /* best-effort */ } })
    const exitPromise = new Promise((resolve) => {
      let settled = false
      let timedOut = false
      let limitTimer = null
      const limit = Number(timeoutMs)
      if (Number.isFinite(limit) && limit > 0) {
        limitTimer = setTimeout(() => {
          if (settled) return
          timedOut = true
          void this.stopNative(pid)
        }, limit)
        limitTimer.unref?.()
      }
      const finish = (code) => {
        if (settled) return
        settled = true
        if (limitTimer !== null) { clearTimeout(limitTimer); limitTimer = null }
        cleanupPatch()
        this.children.delete(record.identity.pid)
        this.nativeByPid.delete(record.identity.pid)
        handle.emit('exit', code, null)
        resolve({
          code,
          signal: null,
          killed: handle.killed || timedOut,
          timedOut,
          timeoutMs: Number.isFinite(limit) && limit > 0 ? limit : null,
          stdoutTail: tailOf(outPath),
          stderrTail: tailOf(errPath),
          outPath,
          errPath,
        })
      }
      const timer = setInterval(() => {
        let status
        try { status = host.getStatus(followCmd) } catch { status = null }
        if (status === null || status.state === 'exited' || status.state === 'lost') {
          clearInterval(timer)
          finish(status?.exitCode ?? -1)
        }
      }, 250)
      // Safety: never leak a poller if the host dies unexpectedly.
      setTimeout(() => { if (this.children.get(record.identity.pid) === handle) { clearInterval(timer); handle.emit('error', new Error('native worker poll timeout')) } }, 15 * 60_000).unref?.()
    })
    return { pid: record.identity.pid, exitPromise, outPath, errPath, child: handle, model, patchFile }
  }

  /** Native stop: lease-checked stopWorker — OS-observed exit before terminal state. */
  async stopNative(pid) {
    const entry = this.nativeByPid.get(pid)
    if (!entry) return false
    try {
      await this.native.host.stopWorker({ ...entry.followCmd, graceful: false })
      return true
    } catch (error) {
      this.log(`native stop failed pid=${pid}: ${String(error)}`)
      return false
    }
  }

  /** Kill có kiểm soát theo PID (dùng cho crash-test + dọn dlep). */
  kill(pid) {
    const child = this.children.get(pid)
    if (!child) return false
    if (this.nativeByPid.has(pid)) { void this.stopNative(pid); return true }
    forceKillChild(child)
    return true
  }

  /** Kill only current child handles owned by this executor. */
  async dispose() {
    if (this.native) {
      await this.native.host.dispose().catch(() => {})
      this.nativeByPid.clear()
      this.children.clear()
      for (const file of this.runPatches) { try { fs.rmSync(file, { force: true }) } catch { /* best-effort */ } }
      this.runPatches.clear()
      return
    }
    await Promise.all([...this.children.values()].map(child => new Promise(resolve => {
      let done = false
      const finish = () => { if (!done) { done = true; resolve() } }
      child.once('exit', finish)
      child.once('error', finish)
      forceKillChild(child)
      const wait = setTimeout(finish, 5000)
      wait.unref?.()
    })))
    this.children.clear()
    for (const file of this.runPatches) { try { fs.rmSync(file, { force: true }) } catch { /* best-effort */ } }
    this.runPatches.clear()
  }

  /** Worker còn sống không (liveness — recovery dùng). */
  isAlive(pid) {
    if (!pid) return false
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
}

function tailOf(file, maxBytes = 8000) {
  try {
    const text = fs.readFileSync(file, 'utf8')
    return text.length > maxBytes ? text.slice(-maxBytes) : text
  } catch {
    return ''
  }
}

function createHeadlessAccumulator() {
  return {
    sessionId: null,
    finalText: null,
    reason: null,
    toolCalls: [],
    toolCallCount: 0,
    lines: 0,
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0, steps: 0, stepsWithUsage: 0 },
  }
}

function finiteNonnegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function consumeHeadlessLine(acc, line) {
  const t = String(line ?? '').trim()
  if (!t.startsWith('{')) return
  let e
  try { e = JSON.parse(t) } catch { return }
  if (!e || typeof e !== 'object') return
  acc.lines += 1
  if (e.type === 'session' && typeof e.sessionId === 'string' && e.sessionId) acc.sessionId = e.sessionId
  if (e.type === 'final') {
    acc.finalText = typeof e.text === 'string' ? e.text : null
    acc.reason = e.reason ?? null
  }
  if (e.type === 'tool_call') {
    acc.toolCallCount += 1
    const name = e.tool ?? e.name
    if (name) acc.toolCalls.push({ name, id: e.callId ?? e.id ?? null })
  }
  if (e.type === 'status' && e.phase === 'step_end') {
    acc.usage.steps += 1
    const u = e.usage && typeof e.usage === 'object' ? e.usage : null
    if (u) {
      const input = finiteNonnegative(u.inputTokens ?? u.input_tokens)
      const output = finiteNonnegative(u.outputTokens ?? u.output_tokens)
      const total = finiteNonnegative(u.totalTokens ?? u.total_tokens)
        ?? (input !== null || output !== null ? (input ?? 0) + (output ?? 0) : null)
      if (total !== null) {
        acc.usage.stepsWithUsage += 1
        acc.usage.inputTokens += input ?? 0
        acc.usage.outputTokens += output ?? 0
        acc.usage.totalTokens += total
        const cache = finiteNonnegative(u.cacheReadTokens ?? u.cache_read_input_tokens)
        if (cache !== null) acc.usage.cacheReadTokens += cache
      }
    }
  }
}

function usageSummaryOf(acc) {
  const s = acc.usage
  return {
    inputTokens: s.inputTokens,
    outputTokens: s.outputTokens,
    totalTokens: s.totalTokens,
    cacheReadTokens: s.cacheReadTokens,
    steps: s.steps,
    known: s.steps > 0 && s.stepsWithUsage === s.steps,
  }
}

/**
 * Đọc phiên DSH từ stdout --json: trả { sessionId, finalText, reason, toolCalls }.
 * Đầu vào = nội dung stdout (tail) — mọi dòng JSON một event.
 */
export function parseHeadlessStream(stdoutText) {
  const acc = createHeadlessAccumulator()
  for (const line of String(stdoutText ?? '').split('\n')) consumeHeadlessLine(acc, line)
  return {
    sessionId: acc.sessionId,
    finalText: acc.finalText,
    reason: acc.reason,
    toolCalls: acc.toolCalls,
    lines: acc.lines,
    usage: usageSummaryOf(acc),
  }
}

/**
 * Same fields as {@link parseHeadlessStream} with a numeric tool-call count,
 * for engine evidence summarizing a completed run.
 * @param {string} stdoutText JSONL stdout text.
 * @returns {{sessionId: string|null, finalText: string|null, reason: unknown, toolCalls: number, lines: number, usage: object}}
 */
export function summarizeHeadlessText(stdoutText) {
  const acc = createHeadlessAccumulator()
  for (const line of String(stdoutText ?? '').split('\n')) consumeHeadlessLine(acc, line)
  return {
    sessionId: acc.sessionId,
    finalText: acc.finalText,
    reason: acc.reason,
    toolCalls: acc.toolCallCount,
    lines: acc.lines,
    usage: usageSummaryOf(acc),
  }
}

/**
 * Read a headless JSONL evidence file one line at a time so a large run never
 * loads whole into memory. Sums per-step usage and keeps the first session row
 * and last final row.
 * @param {string} filePath Path of the stdout evidence file.
 * @returns {Promise<{sessionId: string|null, finalText: string|null, reason: unknown, toolCalls: number, lines: number, usage: object}>}
 */
export async function readHeadlessOutput(filePath) {
  const acc = createHeadlessAccumulator()
  const input = fs.createReadStream(filePath, { encoding: 'utf8' })
  const rl = readline.createInterface({ input, crlfDelay: Infinity })
  try {
    for await (const line of rl) consumeHeadlessLine(acc, line)
  } finally {
    rl.close()
    input.destroy()
  }
  return {
    sessionId: acc.sessionId,
    finalText: acc.finalText,
    reason: acc.reason,
    toolCalls: acc.toolCallCount,
    lines: acc.lines,
    usage: usageSummaryOf(acc),
  }
}
