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

import fs from 'node:fs'
import path from 'node:path'
import { BridgeStore } from './store.js'
import { HubExecutor } from './hub-executor.js'
import { DshExecutor } from './dsh-executor.js'
import { BridgeEngine } from './engine.js'
import { createBridgeHttpServer } from './http-server.js'
import { resolveScratchRoot, resolveDshIsolation, isolationEvidence } from './isolation.js'
import { buildOrchestrationProjection } from './projection.js'
import { buildOrchestrationViews, eventsUpto, UNKNOWN } from './orchestration-views.js'

export const name = 'jev-hub-bridge'

export const inject = []

export function apply(ctx) {
  const env = process.env
  const port = Number(env.AXIO_BRIDGE_PORT ?? 0)
  if (!port || !env.AXIO_HOME || !env.AXIO_HUB_URL) {
    ctx.logger?.warn?.('jev-hub-bridge: thiếu AXIO_BRIDGE_PORT/AXIO_HOME/AXIO_HUB_URL — bridge KHÔNG khởi động (không lỗi boot)')
    return
  }
  const dirs = {
    workRoot: env.AXIO_WORK_ROOT ?? path.join(env.AXIO_HOME, 'work'),
    dshWork: env.AXIO_DSH_WORK ?? path.join(env.AXIO_HOME, 'dsh-work'),
    hubWork: env.AXIO_HUB_WORK ?? path.join(env.AXIO_HOME, 'hub-work'),
  }
  for (const d of Object.values(dirs)) { try { fs.mkdirSync(d, { recursive: true }) } catch { /* tồn tại */ } }

  const store = new BridgeStore(env.AXIO_HOME)
  store.load()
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
  const dshExecutor = new DshExecutor({
    cliEntry: env.AXIO_CLI_ENTRY,
    dshHome: env.AXIO_DSH_HOME,
    agentsHome: env.AXIO_AGENTS_HOME,
    patchFile: env.AXIO_PATCH_FILE,
    isolation: isolationEvidence(isolation),
    log,
  })
  const engine = new BridgeEngine({ store, hubExecutor, dshExecutor, dirs, log, isolation: isolationEvidence(isolation), scratchRoot })

  // RECONCILE-ON-BOOT (Q3): task đang running/interrupted của instance cũ →
  // đọc journal + đĩa trước khi bất cứ retry nào được phép.
  const orphans = store.state.tasks.filter((t) => ['running', 'interrupted', 'recovering'].includes(t.status))
  log('reconcile-on-boot: ', orphans.length, 'task(s)')
  for (const task of orphans) {
    if (task.executor === 'dsh-agent-loop') {
      if (task.status === 'interrupted' || !dshExecutor.isAlive(task.dsh?.pid)) {
        if (task.status === 'running') engine.setTask(task, 'interrupted', `boot: instance cũ chết, pid ${task.dsh?.pid ?? '?'} không sống`)
        void engine.reconcileDsh(task, `reconcile-on-boot (instance ${task.lease?.owner ?? 'không rõ'} đã chết)`)
      }
    } else if (task.executor === 'hub-orchestrator') {
      if (task.status === 'interrupted') void engine.reconcileHub(task, 'reconcile-on-boot')
      // running: tick() sẽ poll Hub tiếp (run vẫn sống trên daemon ngoài).
    }
  }
  engine.start(2000)

  // Bridge HTTP server (127.0.0.1) — UI slot poll projection ở đây; driver nhập
  // goal qua POST /goal (trung thực: goal nhập qua REST của bridge, KHÔNG qua
  // composer — ghi trong README). GATE 2: node:http CHUẨN (mini-HTTP đã dừng —
  // GATE 1.5 chứng minh node:http hoạt động trong process plugin; timeouts +
  // concurrency + error handling có test). Rollback: README §"Rollback transport".
  const server = createBridgeHttpServer({
    port,
    log,
    handler: async ({ method, pathname, query, body: rawBody }) => {
      let body = {}
      try { body = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {} } catch { /* body rác */ }
      return handle({ method, pathname, query, body })
    },
  })

  async function handle({ method, pathname, query, body }) {
    const json = (code, obj) => ({ status: code, body: obj })
    if (method === 'OPTIONS') return json(204, { ok: true })
    if (method === 'GET' && pathname === '/health') {
      return json(200, { ok: true, bridge: 'jev-hub-bridge', instanceId, pid: process.pid, startedAt: store.state.startedAt, eventSeq: store.eventSeq })
    }
    if (method === 'POST' && pathname === '/goal') {
      if (typeof body.text !== 'string' || body.text.trim() === '') return json(400, { ok: false, error: 'thiếu text' })
      if (!Array.isArray(body.parts) || body.parts.length === 0) return json(400, { ok: false, error: 'thiếu parts (nghiệp vụ task — routing contract quyết executor)' })
      if (body.goalId !== undefined && store.getGoal(String(body.goalId))) {
        // IDEMPOTENCY ADMISSION: cùng goalId đã nhận ⇒ KHÔNG dispatch lại (GATE 1.5 mục 1).
        return json(409, { ok: false, error: 'goalId đã tồn tại — idempotency admission, không dispatch lại', goalId: String(body.goalId) })
      }
      const { goal, tasks, duplicate } = engine.acceptGoal({ text: body.text, parts: body.parts, goalId: body.goalId !== undefined ? String(body.goalId) : undefined })
      return json(202, { ok: true, goalId: goal.goalId, duplicate: duplicate === true, tasks: tasks.map((t) => ({ taskId: t.taskId, executor: t.executor, idempotencyKey: t.idempotencyKey, status: t.status })) })
    }
    if (method === 'GET' && pathname === '/projection') {
      return json(200, {
        ok: true,
        instanceId,
        eventSeq: store.eventSeq,
        goals: store.state.goals,
        tasks: store.state.tasks.map((t) => redactTask(t)),
      })
    }
    if (method === 'GET' && pathname === '/events') {
      const since = Number(query.get('since') ?? 0)
      return json(200, { ok: true, events: store.eventsSince(since) })
    }
    if (method === 'GET' && pathname === '/orchestration') {
      // GATE 2.1 (P2): orchestration projection chuẩn hoá — dựng lại từ events.jsonl
      // (một nguồn canonical), shape v1: goal + dependencies + executor identity +
      // attempts + review + recovery + usage.
      // GATE 3 (JEV-R-006): cùng endpoint trả THÊM views (Board · Members · Graph ·
      // Agents — dựng ở orchestration-views.js, MỘT nguồn) + Graph Replay qua
      // `?seq=N` (projection + views dựng lại TẠI seq — fold đọc-thuần, KHÔNG thực
      // thi lại side effect). `timeline` = danh sách event rút gọn cho picker replay.
      const seqRaw = query.get('seq')
      const replaySeq = seqRaw != null && seqRaw !== '' ? Number(seqRaw) : null
      const replayValid = replaySeq != null && Number.isFinite(replaySeq) && replaySeq >= 0
      const events = store.eventsSince(0, 200000)
      const headSeq = store.eventSeq
      const usedEvents = replayValid ? eventsUpto(events, replaySeq) : events
      const projection = buildOrchestrationProjection(usedEvents, { generatedAt: new Date().toISOString() })
      const views = buildOrchestrationViews(projection, usedEvents, { uptoSeq: replayValid ? replaySeq : null })
      return json(200, {
        ok: true,
        live: !replayValid,
        replay: replayValid ? { seq: replaySeq, headSeq, known: replaySeq <= headSeq } : null,
        headSeq,
        // seq lạ (ngoài head) ⇒ báo rõ — UI hiển thị UNKNOWN, không tự kẹp về head.
        outOfRange: replayValid ? !Number.isFinite(Number(replaySeq)) ? UNKNOWN : replaySeq > headSeq : false,
        timeline: events.map((e) => ({ seq: e.seq, at: e.at, type: e.type, goalId: e.goalId ?? null, taskId: e.taskId ?? null })),
        projection,
        views,
      })
    }
    if (method === 'POST' && pathname.startsWith('/tasks/') && pathname.endsWith('/verify')) {
      // Kích verify thủ công (driver dùng cho kịch bản đặc biệt) — không vượt quyền gì.
      const taskId = pathname.split('/')[2]
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, error: 'không có task' })
      await engine.verifyTask(task)
      return json(200, { ok: true, status: task.status, verdict: task.verdict })
    }
    return json(404, { ok: false, error: 'không có route' })
  }

  // Mount server NGAY. ctx.effect(fn) gọi fn NGAY để LẤY disposer (hợp đồng
  // cordis — observed 15/11: disposer chạy ngay nếu viết nhầm () => {cleanup};
  // đúng cách = factory TRẢ VỀ hàm disposer).
  server.listen(port, '127.0.0.1', () => {
    log(`bridge HTTP sẵn sàng http://127.0.0.1:${port} (node:http chuẩn)`)
  })
  ctx.effect(() => () => {
    log('DISPOSER bridge chạy (shutdown)')
    engine.stop()
    try { server.close() } catch { /* đã đóng */ }
  }, 'jev-hub-bridge: shutdown')
  log('apply kết thúc (đã đăng ký effect)')
}

function redactTask(task) {
  // Projection cho UI: nội dung write lớn không cần — chỉ meta. GATE 2: GIỮ
  // bằng chứng (permission blocked, verify evidence Hub, artifact diff — diff đã
  // bị cắt 4000 ký tự ở tầng capture) để UI hiển thị evidence, không chỉ hash.
  return {
    ...task,
    sideEffects: (task.sideEffects ?? []).map((w) => ({
      writeId: w.writeId, path: w.path, acknowledgedAt: w.acknowledgedAt,
      reconciledFrom: w.reconciledFrom, expectedSha256: w.expectedSha256?.slice(0, 12),
    })),
    spec: { ...task.spec, writes: undefined, prompt: undefined, description: undefined },
    hub: task.hub
      ? { ...task.hub, status: undefined, verifyEvidence: task.hub.verifyEvidence ?? null }
      : null,
    artifact: task.artifact
      ? {
          source: task.artifact.source,
          capturedAt: task.artifact.capturedAt,
          reason: task.artifact.reason ?? null,
          files: (task.artifact.files ?? []).map((f) => ({
            path: f.path, sha256: f.sha256?.slice?.(0, 12) ?? null, sizeBytes: f.sizeBytes ?? null,
            diff: f.diff ? { source: f.diff.source, text: f.diff.text, truncated: f.diff.truncated === true, reason: f.diff.reason ?? null } : null,
          })),
        }
      : null,
  }
}
