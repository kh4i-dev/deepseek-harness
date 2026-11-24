// index.js — jev-hub-bridge host plugin (out-of-tree cordis, KHÔNG sửa core DSH).
//
// Nhiệm vụ GATE 1 (JEV-R-003 Q1/Q2/Q3):
//   1 goal → 2 task độc lập qua CÙNG task/routing contract (src/contract.js):
//     - Task A → Hub orchestrator thật (service ngoài, POST /v1/orchestrator/run)
//     - Task B → DSH agent-loop thật (process con `dsh --profile headless`)
//   Kết quả hợp nhất → verification → MỘT verdict trả caller.
//   Projection RIÊNG (quyết định Q1 — xem README), crash recovery có kiểm soát.
//
// Cấu hình qua ENV (tránh thêm dependency schemastery cho PoC):
//   AXIO_HUB_URL        — Hub daemon base URL (vd http://127.0.0.1:19612)
//   AXIO_BRIDGE_PORT    — port HTTP server của bridge (127.0.0.1)
//   AXIO_HOME           — thư mục projection của bridge (events.jsonl + state.json)
//   AXIO_WORK_ROOT      — thư mục làm việc gốc (logs Task B)
//   AXIO_DSH_WORK       — workspace Task B (cwd của headless)
//   AXIO_HUB_WORK       — projectRoot của Hub daemon (Task A)
//   AXIO_CLI_ENTRY      — đường tuyệt đối apps/cli/src/bin.ts của repo DSH/Axioren
//   AXIO_DSH_HOME       — DSH_HOME cho process con headless (CÙNG home cô lập)
//                         GATE 2.1 P0: BẮT BUỘC hợp lệ (tuyệt đối, trong scratch
//                         root được cấp) — thiếu/sai ⇒ Task B blocked fail-closed,
//                         KHÔNG spawn, KHÔNG fallback về ~/.dsh thật (isolation.js).
//   AXIO_AGENTS_HOME    — DSH_AGENTS_HOME cho process con (mặc định <DSH_HOME>/agents)
//   AXIO_SCRATCH_ROOT   — scratch root ĐƯỢC CẤP cho run (GATE 2.1 P0+P0.2, một nguồn
//                         cho isolation + policy run-scratch). Mặc định suy từ
//                         dirname(AXIO_WORK_ROOT) → dirname(AXIO_HOME).
//   AXIO_PATCH_FILE     — patch overlay cho headless (faux-nim + model) [tùy chọn]
//   AXIO_POLICY_MODE    — ranh giới ghi: 'deny' (mặc định) | 'ask' (GATE 2 mục 7)
//   AXIO_POLICY_EXTRA_ROOTS — JSON array gốc ghi thêm được phép [tùy chọn]
//   AXIO_HTTP_*_TIMEOUT_MS — timeout server-side của bridge HTTP (GATE 2 mục 6)
//   AXIO_BRIDGE_TOKEN   — token command endpoint GHI ĐÈ file (GATE 3.5; session-
//                         scoped). Mặc định: token sinh 1 lần theo AXIO_HOME
//                         (file bridge-auth.json) — restart/đổi port giữ nguyên.
//                         KHÔNG log giá trị token (chỉ fingerprint SHA-256 8 ký tự).
//   GATE 3.5 UI path    — panel ĐỌC qua route same-origin `/axio-bridge/*` trên
//                         webServer host (auth 'required' — Peer cookie). GHI từ
//                         UI: POST /goal + POST /command same-origin (Peer auth,
//                         narrow command API — host là single writer). Driver
//                         ghi qua loopback + token.

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
import { BridgeStore } from './store.js'
import { HubExecutor } from './hub-executor.js'
import { DshExecutor } from './dsh-executor.js'
import { buildDispatcherExecutor } from './axio-dispatcher.js'
import { BridgeEngine } from './engine.js'
import { createBridgeHttpServer } from './http-server.js'
import { resolveBridgeToken } from './bridge-auth.js'
import { resolveScratchRoot, resolveDshIsolation, isolationEvidence } from './isolation.js'
import { resolvePolicyConfig } from './policy.js'
import { createBridgeHandler } from './routes.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from './command-plane/index.js'

export const name = 'jev-hub-bridge'

export const inject = []

export function apply(ctx) {
  const env = process.env
  const port = Number(env.AXIO_BRIDGE_PORT ?? 0)
  if (!Object.hasOwn(env, 'AXIO_BRIDGE_PORT') || !Number.isInteger(port) || port < 0 || port > 65535 || !env.AXIO_HOME || !env.AXIO_HUB_URL) {
    ctx.logger?.warn?.('jev-hub-bridge: thiếu AXIO_BRIDGE_PORT/AXIO_HOME/AXIO_HUB_URL — bridge KHÔNG khởi động (không lỗi boot)')
    return
  }
  const auth = resolveBridgeToken({ authHome: env.AXIO_HOME, envToken: env.AXIO_BRIDGE_TOKEN })
  const dirs = {
    workRoot: env.AXIO_WORK_ROOT ?? path.join(env.AXIO_HOME, 'work'),
    dshWork: env.AXIO_DSH_WORK ?? path.join(env.AXIO_HOME, 'dsh-work'),
    hubWork: env.AXIO_HUB_WORK ?? path.join(env.AXIO_HOME, 'hub-work'),
  }
  for (const d of Object.values(dirs)) { try { fs.mkdirSync(d, { recursive: true }) } catch { /* tồn tại */ } }

  const store = new BridgeStore(env.AXIO_HOME)
  let engine, server
  store.acquireWriter()
  ctx.effect(() => async () => {
    const closed = server ? new Promise(resolve => server.close(resolve)) : Promise.resolve()
    await engine?.stop()
    await closed
    store.close()
  }, 'jev-hub-bridge: owned runtime')
  try { store.load() } catch (error) { store.close(); throw error }
  const instanceId = `bridge-${process.pid}-${Date.now().toString(36)}`
  store.state.instanceId = instanceId
  store.state.startedAt = new Date().toISOString()
  store.flush()
  const debugLogPath = path.join(env.AXIO_HOME, 'plugin.log')
  const log = (...a) => {
    const line = `[${new Date().toISOString()}] ${a.join(' ')}`
    try { fs.appendFileSync(debugLogPath, `${line}\n`) } catch { /* không được làm chết plugin */ }
    try { ctx.logger?.info?.(`[jev-hub-bridge] ${a.join(' ')}`) } catch { /* im */ }
  }
  log('boot', instanceId, 'home=', env.AXIO_HOME)

  // ISOLATION (GATE 2.1 P0 — fail-closed): scratch root + DSH home resolve MỘT lần
  // ở boot. Fail KHÔNG làm chết bridge (Task A vẫn chạy được) nhưng Task B sẽ bị
  // blocked có cấu trúc ở dispatch — KHÔNG spawn, KHÔNG fallback, không tự xoá gì
  // ở home thật (báo qua event axio.task.isolation.blocked + plugin.log).
  const scratchResolved = resolveScratchRoot({ env })
  const scratchRoot = scratchResolved.ok ? scratchResolved.scratchRoot : null
  const isolation = resolveDshIsolation({ env, scratchRoot, ensureDir: true })
  if (isolation.ok) {
    log('isolation OK dshHome=', isolation.dshHome, 'agentsHome=', isolation.agentsHome, 'scratchRoot=', isolation.scratchRoot, `(nguồn scratch: ${scratchResolved.source})`)
  } else {
    // Báo rõ + giữ evidence — KHÔNG tự xoá dữ liệu ở DSH_HOME thật (P0).
    log('ISOLATION FAIL-CLOSED code=', isolationEvidence(isolation).code, '— Task B sẽ bị chặn:', isolation.message)
    ctx.logger?.warn?.(`[jev-hub-bridge] isolation fail-closed (${isolationEvidence(isolation).code}) — Task B blocked, không spawn`)
  }

  const hubExecutor = new HubExecutor({ hubUrl: env.AXIO_HUB_URL, log })
  // G1.4 PHASE A1: AXIO_NATIVE_WORKER_HOST=1 bật Native WorkerHost thật làm
  // process owner của dsh worker; lifecycle vào CÙNG events.jsonl qua store
  // (một writer). Mặc định tắt để không đổi hành vi production hiện tại.
  let native = null
  if (env.AXIO_NATIVE_WORKER_HOST === '1') {
    const { createNativeWorkerHost } = require('./native-worker-host.js')
    // src/ -> jev-hub-bridge -> extensions -> repo root. The extension may load
    // through a profile junction, so resolve from the real module URL.
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
    native = createNativeWorkerHost({ store, repoRoot, hostInstanceId: `bridge-host-${instanceId}`, log })
    log('NATIVE WORKER HOST enabled (Win32ProcessWorkerHost, single-writer sink)')
  }
  const dshExecutor = new DshExecutor({
    cliEntry: env.AXIO_CLI_ENTRY,
    dshHome: env.AXIO_DSH_HOME,
    agentsHome: env.AXIO_AGENTS_HOME,
    patchFile: env.AXIO_PATCH_FILE,
    isolation: isolationEvidence(isolation),
    native,
    log,
  })
  // REVIEW-11 P2 vertical slice: universal dispatcher là executor thứ BA —
  // vòng model/tool (schema → policy → filesystem) với model THẬT khi NIM key
  // có mặt trong env (NENE_KEY_NVIDIA). Không key ⇒ null ⇒ router chặn, task
  // blocked có verdict rõ. Policy CÙNG resolvePolicyConfig với engine (một nguồn).
  const dispatcherExecutor = buildDispatcherExecutor({
    policy: resolvePolicyConfig({ dirs, scratchRoot }),
    workDir: dirs.dshWork,
    env,
    log,
  })
  engine = new BridgeEngine({ store, hubExecutor, dshExecutor, dispatcherExecutor, dirs, log, isolation: isolationEvidence(isolation), scratchRoot, maxWorkers: Number(env.AXIO_MAX_WORKERS ?? 2) })

  // P4 E02: bridge journal events broadcast qua Cordis event system — plugin
  // Observability tiêu thụ như derived telemetry (không tạo state owner thứ hai).
  // Chỉ các event có trace correlation mới được broadcast (dispatcher.run, loop.owner,
  // budget.used, verify, review, verdict) — đủ cho span classifier, không spam.
  const TRACEABLE_EVENTS = new Set([
    'axio.goal.accepted', 'axio.task.planned', 'axio.task.dispatched',
    'axio.task.loop.owner', 'axio.dispatcher.run', 'axio.task.budget.used',
    'axio.task.verify', 'axio.task.review', 'axio.task.done',
    'axio.task.failed', 'axio.task.blocked', 'axio.verdict.issued',
    'axio.task.worker.exit', 'axio.task.interrupted', 'axio.task.recovering',
    'axio.task.reconciled',
  ])
  store.onEvent((event) => {
    if (!TRACEABLE_EVENTS.has(event.type)) return
    try { log('E02 emit', event.type, event.seq); ctx.emit('axio:journal-event', event) } catch (error) { log('E02 emit FAILED', String(error)) }
  })

  void engine.track(engine.recoverOnBoot()).then(() => { if (!engine.stopped) engine.start(2000) }).catch(error => { log(`recovery blocked: ${String(error)}`); engine.stop() })

  // COMMAND PLANE (ChatGPT REVIEW-3 Q3 + REVIEW-4 Q4): bridge host là SINGLE
  // WRITER của journal, nên narrow command API sống Ở ĐÂY — cùng process với
  // engine, cùng store instance (không mountCommandPlane thứ hai: writer lock
  // đã do store instance này giữ). UI không bao giờ append events.jsonl; mọi
  // mutation đi qua plane này (validate → authorize → receipt durable → handler
  // có fence/lease/handoff proof). Disabled plane = mọi command fail-closed.
  const storePorts = createBridgeStorePorts(store, { logger: (m) => log(`command-plane: ${m}`) })
  const commandPlane = createCommandPlane({
    ...storePorts,
    ...createBridgeEnginePorts({ engine, store, hubExecutor }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor }),
    ...createHandoffPorts(store, (taskId) => Boolean(dshExecutor?.isAlive?.(store.getTask(taskId)?.dsh?.pid))),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: `bridge-host-${instanceId}`,
    logger: (m) => log(`command-plane: ${m}`),
  })
  log(`command plane mounted (writer=${`bridge-host-${instanceId}`})`)

  // Q2 (REVIEW-7): surface cho UI "stoppable" không PHỈ PID/handle — chỉ taskId +
  // fence + state version; backend tự resolve worker thật khi UI yêu cầu stop.
  // Hai authority: command-plane lease (fence từ journal) hoặc engine auto-dispatch
  // (fence = số attempt của dispatch).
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

  // Bridge HTTP server (127.0.0.1) — CHỈ cho driver/automation (command path).
  // GATE 3.5: (a) auth BẮT BUỘC — Bearer token sinh theo profile (AXIO_HOME,
  // file bridge-auth.json; env AXIO_BRIDGE_TOKEN ghi đè theo session); (b) KHÔNG
  // CORS wildcard; (c) UI panel KHÔNG đi server này nữa — panel dùng route
  // same-origin `/axio-bridge/*` trên webServer của host (đăng ký bên dưới qua
  // host/plugin contract chính thức, auth 'required' = Peer cookie do host quản).
  // Token không bao giờ vào log (chỉ fingerprint 8 ký tự SHA-256 đầu).
  log(`bridge auth OK (token nguồn=${auth.source}, fingerprint=${auth.fingerprint}, file=${auth.path ?? 'env'})`)
  server = createBridgeHttpServer({
    port,
    log,
    auth: { token: auth.token, getWebOrigin: () => webOriginOf(ctx) },
    handler: async ({ method, pathname, query, body: rawBody }) => {
      let body = {}
      try { body = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {} } catch { /* body rác */ }
      return handle({ method, pathname, query, body })
    },
  })

  // GATE 3.5 — host/plugin contract chính thức (cách inspector/web-app làm):
  // đăng ký route same-origin `/axio-bridge/*` trên webServer của host,
  // auth: 'required' ⇒ host tự làm Host-fence + sec-fetch-site + Origin-fence
  // + Peer authentication (cookie phiên DSH của profile này). Endpoint do đó
  // xác định theo profile/session — client KHÔNG cần biết port nào cả (bỏ
  // localStorage + window.__AXIO_BRIDGE_PORT__ + ?axio-bridge — trap 20 cũ).
  // inject(['webServer']): headless (không webServer) không đăng ký — đúng, UI
  // chỉ tồn tại ở web; bridge loopback cho driver vẫn chạy như trước.
  ctx.inject(['webServer'], (webCtx) => {
    try {
      const dispose = webCtx.webServer.register({
        kind: 'prefix',
        path: '/axio-bridge',
        auth: 'required',
        handler: (req, res) => {
          void sameOriginHandler(req, res).catch((error) => {
            log(`same-origin handler lỗi: ${String(error)}`)
            if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' })
            if (!res.writableEnded) res.end(JSON.stringify({ ok: false, error: String(error) }))
          })
        },
      })
      webCtx.effect(() => dispose, 'jev-hub-bridge: /axio-bridge route')
      log('same-origin route /axio-bridge/* ĐÃ đăng ký qua webServer (host contract, auth=required)')
    } catch (error) {
      log(`đăng ký /axio-bridge thất bại: ${String(error)} — panel same-origin sẽ 404 (loopback driver vẫn chạy)`)
    }
  })

  /** Gốc web DSH của profile này (để Origin fence của command endpoint); null nếu chưa bind. */
  function webOriginOf(context) {
    try { return context.get('webServer')?.getOrigin?.() ?? null } catch { return null }
  }

  /**
   * Handler same-origin: ĐỌC (GET/HEAD) cho toàn bộ view + GHI có kiểm soát qua
   * đúng hai đường UI được cấp: POST /goal (tạo goal từ UI) và POST /command
   * (narrow command API — ChatGPT REVIEW-3 Q3). Auth 'required' của route
   * webServer tự thực thi Host-fence + sec-fetch-site + Origin-fence + Peer
   * cookie — UI dùng CÙNG permissions với view. Các POST khác vẫn 405; command
   * path loopback + token giữ nguyên cho driver.
   */
  const SAME_ORIGIN_POST_MAX_BODY = 256 * 1024
  async function readSameOriginBody(req) {
    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > SAME_ORIGIN_POST_MAX_BODY) throw new Error(`body vượt ${SAME_ORIGIN_POST_MAX_BODY} bytes`)
      chunks.push(chunk)
    }
    const text = Buffer.concat(chunks).toString('utf8').trim()
    if (!text) return {}
    try { return JSON.parse(text) } catch { throw new Error('body không phải JSON hợp lệ') }
  }
  async function sameOriginHandler(req, res) {
    const method = req.method ?? 'GET'
    const url = new URL(req.url ?? '/', 'http://same-origin.invalid')
    const sub = url.pathname.startsWith('/axio-bridge/') ? url.pathname.slice('/axio-bridge'.length) : url.pathname
    const writePath = method === 'POST' && (sub === '/goal' || sub === '/command')
    if (method !== 'GET' && method !== 'HEAD' && !writePath) {
      res.writeHead(405, { allow: 'GET, HEAD, POST', 'cache-control': 'no-store' })
      res.end()
      return
    }
    let body = {}
    if (writePath) {
      try { body = await readSameOriginBody(req) } catch (error) {
        const payload = Buffer.from(JSON.stringify({ ok: false, code: 'INVALID_COMMAND', reason: String(error.message ?? error) }), 'utf8')
        res.writeHead(413, { 'content-type': 'application/json', 'content-length': payload.length, 'cache-control': 'no-store' })
        res.end(payload)
        return
      }
    }
    const result = await handle({ method, pathname: sub, query: url.searchParams, body, sameOrigin: true })
    const payload = Buffer.from(JSON.stringify(result?.body ?? {}), 'utf8')
    res.writeHead(result?.status ?? 200, { 'content-type': 'application/json', 'content-length': payload.length, 'cache-control': 'no-store' })
    res.end(method === 'HEAD' ? undefined : payload)
  }

  const handle = createBridgeHandler({ store, engine, commandPlane, instanceId, surfaceExtras })

  // Mount server NGAY. ctx.effect(fn) gọi fn NGAY để LẤY disposer (hợp đồng
  // cordis — observed 15/11: disposer chạy ngay nếu viết nhầm () => {cleanup};
  // đúng cách = factory TRẢ VỀ hàm disposer).
  server.listen(port, '127.0.0.1', () => {
    log(`bridge HTTP sẵn sàng http://127.0.0.1:${server.address().port} (node:http chuẩn)`)
  })
  log('apply kết thúc (đã đăng ký effect)')
}
