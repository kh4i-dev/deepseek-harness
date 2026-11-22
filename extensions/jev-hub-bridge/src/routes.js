// routes.js — Bridge route handler, MỘT NGUỒN cho loopback server (driver,
// Bearer token) và same-origin webServer route (UI, Peer cookie). Test dùng
// CÙNG factory này qua createBridgeHttpServer — route thật, không bản sao.
import { buildOrchestrationProjection } from './projection.js'
import { buildOrchestrationViews, buildGraphV2, eventsUpto, UNKNOWN } from './orchestration-views.js'
import { HTTP_STATUS_BY_CODE, supervisorPrincipal } from './command-plane/host-mount.js'

/**
 * @param {object} o
 * @param {object} o.store BridgeStore instance giữ writer lock của host này.
 * @param {object} o.engine BridgeEngine của host (single writer).
 * @param {object|null} o.commandPlane Command plane mounted trên store/engine.
 * @param {string} o.instanceId Identity của host instance (evidence/surface).
 * @returns {(ctx: { method: string, pathname: string, query: URLSearchParams, body: object, sameOrigin?: boolean }) => Promise<{ status: number, body: object }>} Route handler.
 */
export function createBridgeHandler({ store, engine, commandPlane, instanceId, surfaceExtras = null }) {
  return async function handle({ method, pathname, query, body }) {
    const json = (code, obj) => ({ status: code, body: obj })
    if (method === 'OPTIONS') return json(204, { ok: true })
    if (method === 'GET' && pathname === '/health') {
      return json(200, { ok: true, bridge: 'jev-hub-bridge', instanceId, pid: process.pid, startedAt: store.state.startedAt, eventSeq: store.eventSeq })
    }
    if (method === 'POST' && pathname === '/goal') {
      if (typeof body.text !== 'string' || body.text.trim() === '') return json(400, { ok: false, error: 'thiếu text' })
      if (!Array.isArray(body.parts) || body.parts.length === 0) return json(400, { ok: false, error: 'thiếu parts (nghiệp vụ task — routing contract quyết executor)' })
      if (body.goalId !== undefined && (typeof body.goalId !== 'string' || !body.goalId.trim())) return json(422, { ok: false, code: 'invalid-goal', error: 'goalId must be a nonempty string' })
      if (body.goalId !== undefined && store.getGoal(body.goalId)) {
        // IDEMPOTENCY ADMISSION: cùng goalId đã nhận ⇒ KHÔNG dispatch lại (GATE 1.5 mục 1).
        return json(409, { ok: false, error: 'goalId đã tồn tại — idempotency admission, không dispatch lại', goalId: String(body.goalId) })
      }
      let admitted
      try { admitted = engine.acceptGoal({ text: body.text, parts: body.parts, goalId: body.goalId }) } catch (error) {
        if (error?.code === 'invalid-goal') return json(422, { ok: false, code: error.code, error: error.message })
        throw error
      }
      const { goal, tasks, duplicate } = admitted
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
      // P1 live sync: client theo dõi headSeq và chỉ hỏi events TỪ seq đã áp —
      // rỗng ⇒ không cần refetch projection (idle = không tốn gì); headSeq luôn
      // kèm theo để client phát hiện gap (head nhảy ⇒ refetch full snapshot).
      const since = Number(query.get('since') ?? 0)
      return json(200, { ok: true, events: store.eventsSince(since), headSeq: store.eventSeq })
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
        // Graph V2: two-level model từ CÙNG tập events (live hoặc replay) —
        // cùng builder nên replay tại seq=N là tập con đúng của live (C04).
        graphV2: buildGraphV2(usedEvents),
      })
    }
    if (method === 'POST' && pathname.startsWith('/tasks/') && pathname.endsWith('/verify')) {
      // Kích verify thủ công (driver dùng cho kịch bản đặc biệt) — không vượt quyền gì.
      const taskId = pathname.split('/')[2]
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, error: 'không có task' })
      try { await engine.track(engine.verifyTask(task)) } catch (error) {
        if (error?.status === 409) return json(409, { ok: false, code: error.code, error: error.message })
        throw error
      }
      return json(200, { ok: true, status: task.status, verdict: task.verdict })
    }
    if (method === 'GET' && pathname === '/command/surface') {
      // Surface = những gì plane này thực sự hỗ trợ; UI enable nút theo đây.
      // Q2 (REVIEW-7): surface PHỈ bày PID/handle — chỉ taskId + fence + state
      // version để UI request stop, backend tự resolve worker thật.
      const extras = typeof surfaceExtras === 'function' ? await surfaceExtras() : {}
      return json(200, { ok: true, surface: commandPlane.surface(), writer: instanceId, eventSeq: store.eventSeq, ...extras })
    }
    if (method === 'POST' && pathname === '/command') {
      // Narrow command API — MỌI mutation của UI đi qua đây (loopback + token,
      // hoặc same-origin Peer auth). Body: { command, payload: { requestId, ... } }.
      const command = typeof body.command === 'string' ? body.command : null
      const payload = body.payload !== null && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : null
      if (!command || !payload) {
        return json(422, { ok: false, code: 'INVALID_COMMAND', reason: 'body must be { command, payload } and payload must carry a requestId' })
      }
      let result
      try { result = await commandPlane.execute({ command, payload, principal: supervisorPrincipal() }) } catch (error) {
        return json(500, { ok: false, code: 'INTERNAL', reason: `command plane failed: ${String(error?.message ?? error)}` })
      }
      return json(HTTP_STATUS_BY_CODE[result.code] ?? 500, result)
    }
    return json(404, { ok: false, error: 'không có route' })
  }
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
