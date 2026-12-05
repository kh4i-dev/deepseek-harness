// routes.js — Bridge route handler, MỘT NGUỒN cho loopback server (driver,
// Bearer token) và same-origin webServer route (UI, Peer cookie). Test dùng
// CÙNG factory này qua createBridgeHttpServer — route thật, không bản sao.
import { buildOrchestrationProjection } from './projection.js'
import { buildOrchestrationViews, buildGraphV2, eventsUpto, UNKNOWN } from './orchestration-views.js'
import { HTTP_STATUS_BY_CODE, supervisorPrincipal } from './command-plane/host-mount.js'
import { ADAPTER_IDS, UnknownAdapterError, adapterDisabledState, describeAdapter, probeAdapter } from './adapter-registry.js'
import { buildUnifiedPermissionDock, deriveFullAccessState } from './permission-dock.js'

const BYOA_META = {
  'claude-code': { kind: 'byoa-cli', displayName: 'Claude Code', description: 'Claude Code CLI (BYOA subprocess adapter)' },
  codex: { kind: 'byoa-cli', displayName: 'Codex CLI', description: 'OpenAI Codex CLI (BYOA subprocess adapter)' },
  opencode: { kind: 'byoa-cli', displayName: 'OpenCode CLI', description: 'OpenCode CLI (BYOA subprocess adapter)' },
  'gemini-cli': { kind: 'byoa-cli', displayName: 'Gemini CLI', description: 'Gemini CLI (BYOA subprocess adapter)' },
}

async function listAdaptersWithProbes(engine, events) {
  const disabledState = adapterDisabledState(events)
  const registryAdapters = typeof engine?.executors?.list === 'function' ? engine.executors.list() : []
  const described = typeof engine?.describeAdapters === 'function' ? engine.describeAdapters() : []
  const byId = new Map()

  for (const item of described) {
    if (item?.id) byId.set(item.id, item)
  }

  const allIds = [...new Set([...ADAPTER_IDS, ...byId.keys(), ...registryAdapters.map((a) => a.id)])]
  const out = []

  for (const id of allIds) {
    const regAdapter = typeof engine?.executors?.get === 'function' ? engine.executors.get(id) : null
    const disabledMeta = disabledState.get(id) ?? null
    const disabled = disabledMeta?.disabled === true
    let base = byId.get(id)
    if (!base) {
      const executor = id === 'dsh-agent-loop'
        ? engine?.dsh ?? null
        : id === 'hub-orchestrator'
          ? engine?.hub ?? null
          : id === 'axio-dispatcher'
            ? engine?.dispatcher ?? null
            : regAdapter
      base = describeAdapter({ id, executor, disabled, disabledMeta })
      if (BYOA_META[id]) {
        base = {
          ...base,
          kind: base.kind === 'unknown' ? BYOA_META[id].kind : base.kind,
          displayName: base.displayName === id ? (regAdapter?.label ?? BYOA_META[id].displayName) : base.displayName,
          description: base.description ?? BYOA_META[id].description,
          binary: regAdapter?.binary ?? null,
        }
      }
    }

    let probe
    try {
      probe = typeof engine?.adapterProbe === 'function'
        ? await engine.adapterProbe(id)
        : await probeAdapter(engine ?? {}, id)
    } catch (error) {
      if (error instanceof UnknownAdapterError && regAdapter && typeof regAdapter.detect === 'function') {
        const measuredAt = new Date().toISOString()
        try {
          const detected = await regAdapter.detect()
          probe = detected?.available === true
            ? {
                ok: true,
                state: 'HEALTHY',
                source: 'byoa.detect()',
                detail: detected.version ? `${detected.version}${detected.binaryPath ? ` (${detected.binaryPath})` : ''}` : (detected.binaryPath ?? 'detected'),
                version: detected.version ?? null,
                binaryPath: detected.binaryPath ?? null,
                measuredAt,
              }
            : {
                ok: false,
                state: 'OFFLINE',
                source: 'byoa.detect()',
                detail: detected?.error ?? 'CLI binary not found',
                version: null,
                binaryPath: null,
                measuredAt,
              }
        } catch (detectErr) {
          probe = {
            ok: false,
            state: 'OFFLINE',
            source: 'byoa.detect()',
            detail: String(detectErr?.message ?? detectErr).slice(0, 200),
            version: null,
            binaryPath: null,
            measuredAt,
          }
        }
      } else {
        probe = {
          ok: false,
          state: regAdapter ? 'OFFLINE' : 'UNSUPPORTED',
          source: 'adapter-registry',
          detail: String(error?.message ?? error).slice(0, 200),
          measuredAt: new Date().toISOString(),
        }
      }
    }

    out.push({
      ...base,
      disabled,
      disabledReason: disabled ? disabledMeta?.reason ?? base.disabledReason ?? null : null,
      disabledAt: disabled ? disabledMeta?.at ?? base.disabledAt ?? null : null,
      probe,
      availability: probe,
      version: probe?.version ?? base.version ?? null,
      binaryPath: probe?.binaryPath ?? base.binaryPath ?? null,
    })
  }

  return out
}

/**
 * @param {object} o
 * @param {object} o.store BridgeStore instance giữ writer lock của host này.
 * @param {object} o.engine BridgeEngine của host (single writer).
 * @param {object|null} o.commandPlane Command plane mounted trên store/engine.
 * @param {string} o.instanceId Identity của host instance (evidence/surface).
 * @param {Function|null} [o.surfaceExtras] Optional async callback returning extra command surface fields.
 * @param {Function|null} [o.getDshApprovals] Optional callback returning pending DSH approval interactions.
 * @returns {(ctx: { method: string, pathname: string, query: URLSearchParams, body: object, sameOrigin?: boolean }) => Promise<{ status: number, body: object }>} Route handler.
 */
export function createBridgeHandler({ store, engine, commandPlane, instanceId, surfaceExtras = null, getDshApprovals = null }) {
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
      const dshApprovals = !replayValid && typeof getDshApprovals === 'function'
        ? await getDshApprovals()
        : (!replayValid && typeof engine?.getDshApprovals === 'function' ? await engine.getDshApprovals() : [])
      const fullAccess = !replayValid ? (engine?.fullAccess ?? deriveFullAccessState(usedEvents)) : null
      const views = buildOrchestrationViews(projection, usedEvents, {
        uptoSeq: replayValid ? replaySeq : null,
        dshApprovals,
        fullAccess,
      })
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
    const diffMatch = method === 'GET' ? /^\/tasks\/([^/]+)\/diff$/.exec(pathname) : null
    if (diffMatch) {
      const taskId = decodeURIComponent(diffMatch[1])
      if (typeof engine?.diffTask !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.diffTask is not implemented in this deployment' })
      }
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, code: 'NOT_FOUND', error: `task not found: ${taskId}` })
      try {
        const diff = await engine.diffTask(taskId)
        if (!diff) return json(404, { ok: false, code: 'NOT_FOUND', error: `diff unavailable for task ${taskId}` })
        if (diff.ok === false) {
          const status = diff.code === 'NOT_FOUND' ? 404 : diff.code === 'UNSUPPORTED' ? 501 : 409
          return json(status, diff)
        }
        return json(200, { ok: true, taskId, ...(typeof diff === 'object' ? diff : { diff }) })
      } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.status === 404) return json(404, { ok: false, code: 'NOT_FOUND', error: String(error.message ?? error) })
        if (error?.code === 'UNSUPPORTED' || error?.code === 'NOT_IMPLEMENTED') return json(501, { ok: false, code: error.code, error: String(error.message ?? error) })
        return json(409, { ok: false, code: error?.code ?? 'DIFF_FAILED', error: String(error?.message ?? error) })
      }
    }
    const cpMatch = method === 'GET' ? /^\/tasks\/([^/]+)\/checkpoints$/.exec(pathname) : null
    if (cpMatch) {
      const taskId = decodeURIComponent(cpMatch[1])
      if (typeof engine?.listTaskCheckpoints !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.listTaskCheckpoints is not implemented in this deployment' })
      }
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, code: 'NOT_FOUND', error: `task not found: ${taskId}` })
      try {
        const out = await engine.listTaskCheckpoints(taskId)
        if (Array.isArray(out)) return json(200, { ok: true, taskId, checkpoints: out })
        if (out?.ok === false) {
          const status = out.code === 'NOT_FOUND' ? 404 : out.code === 'UNSUPPORTED' ? 501 : 409
          return json(status, out)
        }
        return json(200, { ok: true, taskId, checkpoints: out?.checkpoints ?? [], ...(typeof out === 'object' ? out : {}) })
      } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.status === 404) return json(404, { ok: false, code: 'NOT_FOUND', error: String(error.message ?? error) })
        return json(409, { ok: false, code: error?.code ?? 'CHECKPOINTS_FAILED', error: String(error?.message ?? error) })
      }
    }
    if (method === 'GET' && pathname === '/adapters') {
      const events = store.eventsSince(0, 200000)
      const adapters = await listAdaptersWithProbes(engine, events)
      return json(200, { ok: true, adapters })
    }
    if (method === 'GET' && pathname === '/permissions/dock') {
      const events = store.eventsSince(0, 200000)
      const dshApprovals = typeof getDshApprovals === 'function'
        ? await getDshApprovals()
        : (typeof engine?.getDshApprovals === 'function' ? await engine.getDshApprovals() : [])
      const auditEvents = typeof engine?.getAuditEvents === 'function' ? await engine.getAuditEvents() : []
      const fullAccess = engine?.fullAccess ?? deriveFullAccessState(events)
      const dock = buildUnifiedPermissionDock({ bridgeEvents: events, dshApprovals, fullAccess, auditEvents })
      return json(200, { ok: true, ...dock })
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
    workspace: task.workspace ?? null,
    checkpoints: Array.isArray(task.checkpoints) ? task.checkpoints : null,
    merge: task.merge ?? null,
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
