// core.js — host-agnostic bridge runtime (D2).
//
// One source for the bridge boot sequence: store + sidecar + isolation +
// executors + engine + command plane + loopback HTTP server. The Cordis plugin
// (index.js) and the standalone runner (standalone.js) both build on THIS —
// neither re-implements the sequence. Host-specific pieces arrive as callbacks:
// journal broadcast, host LLM catalog, host workspace registry, web origin for
// the Origin fence, and logging.
//
// Config contract (env, read once): AXIO_HOME, AXIO_BRIDGE_PORT, AXIO_WORK_ROOT,
// AXIO_WORK (alias AXIO_DSH_WORK), AXIO_DSH_HOME, AXIO_AGENTS_HOME,
// AXIO_SCRATCH_ROOT, AXIO_CLI_ENTRY, AXIO_PATCH_FILE, AXIO_SIDECAR,
// AXIO_WORKSPACE_MODE, AXIO_MAX_WORKERS, AXIO_REVIEWER_MODE, AXIO_BRIDGE_TOKEN.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
import { BridgeStore } from './store.js'
import { startRustSidecar } from './rust-runtime.js'
import { DshExecutor } from './dsh-executor.js'
import { buildDispatcherExecutor } from './axio-dispatcher.js'
import { BridgeEngine } from './engine.js'
import { createBridgeHttpServer } from './http-server.js'
import { resolveBridgeToken } from './bridge-auth.js'
import { resolveScratchRoot, resolveDshIsolation, isolationEvidence } from './isolation.js'
import { resolvePolicyConfig } from './policy.js'
import { resolveWorkspaceMode } from './workspace-allocator.js'
import { createDefaultRegistry } from './executors/registry.js'
import { ensureOpenCodeWorkerConfigDir } from './executors/adapters/opencode.js'
import { createBridgeHandler, handleSseStream } from './routes.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from './command-plane/index.js'

/** Structured config failure — callers decide warn-and-skip (plugin) or exit (runner). */
export class BridgeConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BridgeConfigError'
  }
}

/** Journal events worth broadcasting for trace correlation (P4 E02). */
const TRACEABLE_EVENTS = new Set([
  'axio.goal.accepted', 'axio.task.planned', 'axio.task.dispatched',
  'axio.task.loop.owner', 'axio.dispatcher.run', 'axio.task.budget.used',
  'axio.task.verify', 'axio.task.review', 'axio.task.done',
  'axio.task.failed', 'axio.task.blocked', 'axio.verdict.issued',
  'axio.task.worker.exit', 'axio.task.interrupted', 'axio.task.recovering',
  'axio.task.reconciled',
])

const SAME_ORIGIN_POST_MAX_BODY = 256 * 1024

function bodyError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

/**
 * Build the full bridge runtime without any Cordis host.
 * @param {object} o
 * @param {NodeJS.ProcessEnv} o.env Environment (contract above).
 * @param {(...args: unknown[]) => void} [o.log] Diagnostic sink (also appended to <AXIO_HOME>/plugin.log).
 * @param {(message: string) => void} [o.warn] Warning sink.
 * @param {(event: Record<string, unknown>) => void} [o.onJournalEvent] Traceable journal broadcast.
 * @param {() => string | null} [o.getWebOrigin] Web origin for the Origin fence; null rejects browser Origins.
 * @param {() => Promise<{ groups: unknown[]; failures: unknown[] }>} [o.listHostLlmCatalog] Host model catalog.
 * @param {() => Array<{ id: string; title: string; path: string }>} [o.listHostWorkspaces] Host workspace list.
 * @param {(dirPath: string, title: string) => Promise<unknown>} [o.registerHostWorkspace] Host workspace create.
 * @returns {object} Core handles + close().
 */
export function createBridgeCore(o) {
  const env = o.env
  const axioHome = env.AXIO_HOME || (env.DSH_HOME ? path.join(env.DSH_HOME, 'orchestrator') : null)
  const port = Object.hasOwn(env, 'AXIO_BRIDGE_PORT') ? Number(env.AXIO_BRIDGE_PORT) : 0
  if (!axioHome || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new BridgeConfigError('missing AXIO_HOME/DSH_HOME or invalid AXIO_BRIDGE_PORT')
  }
  const log = (...a) => {
    const line = `[${new Date().toISOString()}] ${a.join(' ')}`
    try { fs.appendFileSync(path.join(axioHome, 'plugin.log'), `${line}\n`) } catch { /* không được làm chết runtime */ }
    o.log?.(...a)
  }
  const warn = o.warn ?? (() => {})

  const auth = resolveBridgeToken({ authHome: axioHome, envToken: env.AXIO_BRIDGE_TOKEN })
  // AXIO_WORK là tên trung tính mới của workspace Task B; AXIO_DSH_WORK giữ alias.
  const dirs = {
    workRoot: env.AXIO_WORK_ROOT ?? path.join(axioHome, 'work'),
    dshWork: env.AXIO_WORK ?? env.AXIO_DSH_WORK ?? path.join(axioHome, 'dsh-work'),
  }
  for (const d of Object.values(dirs)) { try { fs.mkdirSync(d, { recursive: true }) } catch { /* tồn tại */ } }

  let sidecarRuntime = null
  if (env.AXIO_SIDECAR === '1' || env.AXIO_SIDECAR_BIN) {
    sidecarRuntime = startRustSidecar({ home: axioHome, env, log: (msg) => log(msg) })
  }
  const store = sidecarRuntime
    ? new BridgeStore(axioHome, { sidecar: { port: sidecarRuntime.port, token: sidecarRuntime.token } })
    : new BridgeStore(axioHome)
  let engine
  let server
  try {
    store.acquireWriter()
  } catch (error) {
    void sidecarRuntime?.close().catch(() => {})
    throw error
  }
  try { store.load() } catch (error) {
    store.close()
    void sidecarRuntime?.close().catch(() => {})
    throw error
  }

  const close = async () => {
    const closed = server ? new Promise(resolve => server.close(resolve)) : Promise.resolve()
    await engine?.stop()
    await closed
    store.close()
    await sidecarRuntime?.close().catch(() => {})
  }

  const instanceId = `bridge-${process.pid}-${Date.now().toString(36)}`
  store.state.instanceId = instanceId
  store.state.startedAt = new Date().toISOString()
  store.flush()
  log('boot', instanceId, 'home=', axioHome, sidecarRuntime ? `sidecar=127.0.0.1:${sidecarRuntime.port}` : 'sidecar=off')

  // P2 phase-2: single-instance guard — một lock với PID còn sống nghĩa là bridge
  // khác đang sở hữu home này; refuse boot thay vì đua dispatch trên hai instance.
  const instanceLockPath = path.join(axioHome, 'bridge-instance.lock')
  try {
    const existingLock = fs.existsSync(instanceLockPath)
      ? JSON.parse(fs.readFileSync(instanceLockPath, 'utf8'))
      : null
    if (existingLock?.pid && existingLock.pid !== process.pid) {
      let alive = true
      try { process.kill(existingLock.pid, 0) } catch { alive = false }
      if (alive) {
        throw new Error(`bridge home already owned by a live bridge instance pid=${existingLock.pid} bootedAt=${existingLock.bootAt ?? 'unknown'}; refuse to start`)
      }
    }
    fs.writeFileSync(instanceLockPath, `${JSON.stringify({ pid: process.pid, bootAt: new Date().toISOString() })}\n`)
  } catch (error) {
    if (error instanceof Error && error.message.includes('bridge home already owned')) throw error
    log('instance lock skipped:', error?.message ?? String(error))
  }

  // ISOLATION (GATE 2.1 P0 — fail-closed): scratch root + DSH home resolve MỘT lần ở boot.
  const scratchResolved = resolveScratchRoot({ env })
  const scratchRoot = scratchResolved.ok ? scratchResolved.scratchRoot : null
  const isolation = resolveDshIsolation({ env, scratchRoot, ensureDir: true })
  if (isolation.ok) {
    log('isolation OK dshHome=', isolation.dshHome, 'agentsHome=', isolation.agentsHome, 'scratchRoot=', isolation.scratchRoot, `(nguồn scratch: ${scratchResolved.source})`)
  } else {
    log('ISOLATION FAIL-CLOSED code=', isolationEvidence(isolation).code, '— Task B sẽ bị chặn:', isolation.message)
    warn(`isolation fail-closed (${isolationEvidence(isolation).code}) — Task B blocked, không spawn`)
  }

  let native = null
  if (env.AXIO_NATIVE_WORKER_HOST === '1') {
    const { createNativeWorkerHost } = require('./native-worker-host.js')
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
    native = createNativeWorkerHost({ store, repoRoot, hostInstanceId: `bridge-host-${instanceId}`, log })
    log('NATIVE WORKER HOST enabled (Win32ProcessWorkerHost, single-writer sink)')
  }
  const dshExecutor = new DshExecutor({
    cliEntry: env.AXIO_CLI_ENTRY,
    dshHome: env.AXIO_DSH_HOME,
    agentsHome: env.AXIO_AGENTS_HOME,
    patchFile: env.AXIO_PATCH_FILE,
    patchDir: axioHome,
    isolation: isolationEvidence(isolation),
    native,
    log,
  })
  const dispatcherExecutor = buildDispatcherExecutor({
    policy: resolvePolicyConfig({ dirs, scratchRoot }),
    workDir: dirs.dshWork,
    env,
    log,
  })
  const openCodeConfigDirInput = env.AXIO_OPENCODE_CONFIG_DIR !== undefined
    ? env.AXIO_OPENCODE_CONFIG_DIR
    : path.join(axioHome, 'opencode-worker')
  const openCodeConfigDir = openCodeConfigDirInput ? ensureOpenCodeWorkerConfigDir(openCodeConfigDirInput) : ''
  log('opencode worker config:', openCodeConfigDir || '(user OpenCode config)')
  const executorRegistry = createDefaultRegistry({ opencode: { configDir: openCodeConfigDir } })
  engine = new BridgeEngine({
    store,
    dshExecutor,
    dispatcherExecutor,
    executorRegistry,
    dirs,
    log,
    isolation: isolationEvidence(isolation),
    scratchRoot,
    env,
    workspaceMode: resolveWorkspaceMode({ env }),
    maxWorkers: Number(env.AXIO_MAX_WORKERS ?? 2),
    retainWorktree: env.AXIO_RETAIN_WORKTREE !== '0',
    autoCheckpoint: env.AXIO_AUTO_CHECKPOINT !== '0',
  })
  log('workspaceMode=', engine.workspaceMode, 'dshWork=', dirs.dshWork, 'workRoot=', dirs.workRoot, `pid=${process.pid} engine=${engine.engineTag}`)

  store.onEvent((event) => {
    if (!TRACEABLE_EVENTS.has(event.type)) return
    try { o.onJournalEvent?.(event) } catch (error) { log('E02 emit FAILED', String(error)) }
  })

  void engine.track(engine.recoverOnBoot()).then(() => { if (!engine.stopped) engine.start(2000) }).catch(error => { log(`recovery blocked: ${String(error)}`); engine.stop() })

  // COMMAND PLANE: bridge host là SINGLE WRITER của journal nên narrow command
  // API sống cùng process engine; UI không bao giờ append events.jsonl.
  const storePorts = createBridgeStorePorts(store, { logger: (m) => log(`command-plane: ${m}`) })
  const commandPlane = createCommandPlane({
    ...storePorts,
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor, engine }),
    ...createHandoffPorts(store, (taskId) => engine.activeByoaHandles.has(taskId) || engine.activeLoopRuns.has(taskId) || Boolean(dshExecutor?.isAlive?.(store.getTask(taskId)?.dsh?.pid))),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: `bridge-host-${instanceId}`,
    logger: (m) => log(`command-plane: ${m}`),
  })
  log(`command plane mounted (writer=${`bridge-host-${instanceId}`})`)

  // Q2 (REVIEW-7): surface "stoppable" không PhỈ PID/handle — chỉ taskId + fence
  // + state version; backend tự resolve worker thật khi UI yêu cầu stop.
  const surfaceExtras = async () => {
    const stoppable = []
    for (const task of store.state.tasks.filter(t => t.status === 'running')) {
      const record = await storePorts.leases.get(task.taskId)
      if (record?.lease) {
        stoppable.push({ taskId: task.taskId, expectedFence: record.lease.fence, expectedStateVersion: store.eventSeq, source: 'command-plane' })
      } else if (Number(task.attempts ?? 0) >= 1) {
        stoppable.push({ taskId: task.taskId, expectedFence: Number(task.attempts), expectedStateVersion: store.eventSeq, source: 'engine' })
      }
    }
    return { stoppable }
  }

  log(`bridge auth OK (token nguồn=${auth.source}, fingerprint=${auth.fingerprint}, file=${auth.path ?? 'env'})`)
  server = createBridgeHttpServer({
    port,
    log,
    auth: { token: auth.token, getWebOrigin: o.getWebOrigin ?? (() => null) },
    handler: async ({ method, pathname, query, body: rawBody }) => {
      let body = {}
      if (rawBody.length) {
        try {
          body = JSON.parse(rawBody.toString('utf8'))
        } catch {
          return { status: 400, body: { ok: false, code: 'INVALID_COMMAND', error: 'body is not valid JSON' } }
        }
      }
      return handle({ method, pathname, query, body })
    },
  })

  /**
   * Same-origin handler (host webServer route trong plugin): ĐỌC toàn bộ view +
   * GHI có kiểm soát qua các đường UI được cấp. Auth do host route thực thi.
   */
  async function readSameOriginBody(req) {
    const chunks = []
    let bytes = 0
    let tooLarge = false
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > SAME_ORIGIN_POST_MAX_BODY) {
        if (!tooLarge) {
          tooLarge = true
          chunks.length = 0
          // Drain the rest so the client can read the 413; destroy if it stalls.
          const destroyTimer = setTimeout(() => { req.destroy() }, 2000)
          destroyTimer.unref()
          const clearDestroyTimer = () => clearTimeout(destroyTimer)
          req.once('end', clearDestroyTimer)
          req.once('close', clearDestroyTimer)
          req.once('error', clearDestroyTimer)
        }
        continue
      }
      if (!tooLarge) chunks.push(chunk)
    }
    if (tooLarge) throw bodyError(413, 'BODY_TOO_LARGE', `body exceeds ${SAME_ORIGIN_POST_MAX_BODY} bytes`)
    const text = Buffer.concat(chunks).toString('utf8').trim()
    if (!text) return {}
    try { return JSON.parse(text) } catch { throw bodyError(400, 'INVALID_COMMAND', 'body is not valid JSON') }
  }
  async function sameOriginHandler(req, res) {
    const method = req.method ?? 'GET'
    const url = new URL(req.url ?? '/', 'http://same-origin.invalid')
    const sub = url.pathname.startsWith('/axio-bridge/') ? url.pathname.slice('/axio-bridge'.length) : url.pathname
    if (method === 'GET' && sub === '/stream') {
      handleSseStream({ req, res, query: url.searchParams, store })
      return
    }
    const writePath = method === 'POST' && (sub === '/goal' || sub === '/command' || sub === '/plan' || sub === '/swarm/message' || sub === '/projects/select' || /^\/tasks\/[^/]+\/discard$/.test(sub))
    if (method !== 'GET' && method !== 'HEAD' && !writePath) {
      res.writeHead(405, { allow: 'GET, HEAD, POST', 'cache-control': 'no-store' })
      res.end()
      return
    }
    let body = {}
    if (writePath) {
      try { body = await readSameOriginBody(req) } catch (error) {
        const status = error?.status ?? 413
        const code = error?.code ?? 'INVALID_COMMAND'
        const payload = Buffer.from(JSON.stringify({ ok: false, code, reason: String(error?.message ?? error) }), 'utf8')
        res.writeHead(status, { 'content-type': 'application/json', 'content-length': payload.length, 'cache-control': 'no-store' })
        res.end(payload)
        return
      }
    }
    const result = await handle({ method, pathname: sub, query: url.searchParams, body, sameOrigin: true })
    const payload = Buffer.from(JSON.stringify(result?.body ?? {}), 'utf8')
    res.writeHead(result?.status ?? 200, { 'content-type': 'application/json', 'content-length': payload.length, 'cache-control': 'no-store' })
    res.end(method === 'HEAD' ? undefined : payload)
  }

  const handle = createBridgeHandler({
    store,
    engine,
    commandPlane,
    instanceId,
    surfaceExtras,
    listHostWorkspaces: o.listHostWorkspaces ?? (() => []),
    registerHostWorkspace: o.registerHostWorkspace ?? (async () => null),
    listHostLlmCatalog: o.listHostLlmCatalog ?? (async () => ({ groups: [], failures: [] })),
  })

  const listen = () => new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      log(`bridge HTTP sẵn sàng http://127.0.0.1:${server.address().port} (node:http chuẩn)`)
      resolve(server.address().port)
    })
  })

  return { instanceId, store, engine, server, commandPlane, handle, surfaceExtras, sameOriginHandler, listen, close, dirs, isolation }
}