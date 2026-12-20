// orchestration-views.js — GATE 3 (JEV-R-006): Board · Members · Graph · Replay ·
// Shared Agent Board — dựng từ events THẬT trên Shared Event Projection hiện có.
//
// LUẬT MỘT NGUỐN (AGENTS §5.1 — áp dụng cho repo AXIOREN): MỌI view (board /
// members / graph / agents) dựng TẠI ĐÂY từ đúng cặp (projection v1, events) —
// UI (lib/client.js) CHỈ hiển thị, KHÔNG tự đếm/tự suy lại thứ nào. Con số nào
// trên màn hình cũng trả lời được: "lấy từ projection/events, dựng ở module này".
//
// REPLAY (Graph Replay): dựng lại trạng thái TẠI MỘT eventSeq đã chọn =
// buildOrchestrationProjection(events seq ≤ uptoSeq) — tái dùng foldEvents của
// GATE 2.1 (dedupe seq + sort + fold). KHÔNG gọi lại executor, KHÔNG thực thi
// side effect — chỉ fold đọc-thuần.
//
// Mức tin cậy (AGENTS §2): deterministic fold của event đã ghi. Trường thiếu
// ⇒ UNKNOWN (không tự suy diễn, không rỗng im lặng, không bịa).

import { EXECUTORS, projectTaskWorkspace } from './contract.js'
import { buildOrchestrationProjection } from './projection.js'
import { adapterDisabledState } from './adapter-registry.js'
import { buildUnifiedPermissionDock, deriveFullAccessState } from './permission-dock.js'

const APP_LABELS = {
  'dsh-agent-loop': 'DSH CLI headless (child process, real agent loop)',
  'axio-dispatcher': 'Universal dispatcher (in-workspace NIM model + tool loop)',
  'axio-core': 'axio-core standalone loop (direct/orchestrated, 3 primitive: exec/run_plan/subloop)',
  'claude-code': 'Claude Code CLI (BYOA subprocess adapter)',
  codex: 'OpenAI Codex CLI (BYOA subprocess adapter)',
  opencode: 'OpenCode CLI (BYOA subprocess adapter)',
  'gemini-cli': 'Gemini CLI (BYOA subprocess adapter)',
}

export const VIEWS_VERSION = 1

/** Giá trị hiển thị cho dữ liệu thiếu — luật §2: unknown không được coi là false/rỗng. */
export const UNKNOWN = 'UNKNOWN'

/** Lọc events giữ seq ≤ uptoSeq (replay). uptoSeq null/NaN ⇒ nguyên danh sách. */
export function eventsUpto(events, uptoSeq) {
  if (uptoSeq == null) return Array.isArray(events) ? events : []
  const limit = Number(uptoSeq)
  if (!Number.isFinite(limit)) return Array.isArray(events) ? events : []
  return (Array.isArray(events) ? events : []).filter((e) => e && Number.isFinite(e.seq) && e.seq <= limit)
}

/** Replay: projection của sự kiện tại uptoSeq — cùng builder với live (một nguồn). */
export function replayProjection(events, uptoSeq, opts = {}) {
  return buildOrchestrationProjection(eventsUpto(events, uptoSeq), opts)
}

const TERMINAL = ['done', 'blocked', 'failed', 'cancelled']

/**
 * Executor group key LUÔN là string không rỗng: projection lưu executor dạng
 * {id, identity} (id có thể null/chuỗi rỗng khi task chưa gán worker) — fallback
 * về cả object sẽ biến key thành object và client render object làm React child
 * (React error #31). identity là runtime evidence (pid/runId), không phải tên
 * định danh, nên không dùng nó làm key.
 */
function executorKeyOfTask(t) {
  const ex = t.executor
  if (typeof ex === 'string') {
    const trimmed = ex.trim()
    if (trimmed) return trimmed
  }
  if (ex && typeof ex.id === 'string') {
    const trimmed = ex.id.trim()
    if (trimmed) return trimmed
  }
  return 'unknown'
}

/**
 * Compute admission state from the latest recorded pause/resume event.
 * No such event means the recorded state is unknown.
 */
export function dispatchStateOf(events) {
  let latest = null
  for (const event of events) {
    if (event?.type !== 'axio.dispatch.paused' && event?.type !== 'axio.dispatch.resumed') continue
    if (!Number.isFinite(event.seq)) continue
    if (latest === null || event.seq > latest.seq) latest = event
  }
  return latest === null ? null : latest.type === 'axio.dispatch.paused' ? 'paused' : 'open'
}

/* ============================== BOARD ============================== */

/**
 * Board: goal/task + executor identity + dependencies + trạng thái.
 * Trạng thái LẤY NGUYÊN từ projection (không tính lại) — Board/Members/Graph
 * đọc cùng projection ⇒ cùng trạng thái theo cấu tạo (acceptance 2).
 */
export function buildBoardView(projection, events, { uptoSeq = null } = {}) {
  const tasksById = new Map((projection.tasks ?? []).map((t) => [t.taskId, t]))
  const goalMetaById = new Map()
  for (const ev of eventsUpto(events, uptoSeq)) {
    if (!ev?.goalId) continue
    if (ev.type === 'axio.goal.accepted' || ev.type === 'axio.goal.admitted') {
      const src = ev.type === 'axio.goal.admitted' ? (ev.payload?.goal ?? {}) : (ev.payload ?? {})
      const prev = goalMetaById.get(ev.goalId) ?? {}
      goalMetaById.set(ev.goalId, {
        projectDir: src.projectDir ?? prev.projectDir ?? null,
        sessionId: src.sessionId ?? prev.sessionId ?? null,
        plannerModel: src.plannerModel ?? prev.plannerModel ?? null,
      })
    }
  }
  const goals = (projection.goals ?? []).map((g) => {
    const meta = goalMetaById.get(g.goalId) ?? {}
    return {
      goalId: g.goalId,
      text: g.text ?? '',
      verdict: g.verdict ?? null,
      verdictAt: g.verdictAt ?? null,
      createdAt: g.createdAt ?? null,
      projectDir: meta.projectDir ?? null,
      sessionId: meta.sessionId ?? null,
      plannerModel: meta.plannerModel ?? null,
      tasks: (g.tasks ?? []).map((id) => tasksById.get(id)).filter(Boolean).map((t) => boardTaskView(t, events, uptoSeq)),
    }
  })
  const all = (projection.tasks ?? [])
  const byStatus = {}
  for (const t of all) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1
  return {
    version: VIEWS_VERSION,
    source: 'projection-v1+events (single source — the UI computes nothing itself)',
    uptoSeq,
    goals,
    summary: {
      goals: (projection.goals ?? []).length,
      tasks: all.length,
      active: all.filter((t) => !TERMINAL.includes(t.status)).length,
      done: all.filter((t) => t.status === 'done').length,
      blocked: all.filter((t) => t.status === 'blocked').length,
      failed: all.filter((t) => t.status === 'failed').length,
      byStatus,
    },
    system: {
      dispatchState: dispatchStateOf(events),
    },
  }
}

function foldTaskWorktreeMeta(rawEvents, taskId, uptoSeq) {
  const evs = eventsUpto(rawEvents, uptoSeq).filter((e) => e && e.taskId === taskId)
  const checkpoints = []
  const rollbacks = []
  let merge = null
  for (const e of evs) {
    const p = e.payload ?? {}
    if (e.type === 'axio.task.checkpoint') {
      checkpoints.push({
        turn: p.turn ?? checkpoints.length + 1,
        ref: p.ref ?? null,
        sha: p.sha ?? null,
        changed: p.changed === true,
        message: p.message ?? '',
        branch: p.branch ?? null,
        at: p.at ?? e.at ?? null,
        seq: e.seq ?? null,
      })
    } else if (e.type === 'axio.task.rollback') {
      rollbacks.push({
        sha: p.sha ?? null,
        toCheckpoint: p.toCheckpoint ?? null,
        worktreePath: p.worktreePath ?? null,
        branch: p.branch ?? null,
        at: e.at ?? null,
        seq: e.seq ?? null,
      })
    } else if (e.type === 'axio.task.merged') {
      merge = {
        status: 'merged',
        sha: p.sha ?? null,
        branch: p.branch ?? null,
        targetBranch: p.targetBranch ?? null,
        mergedAt: e.at ?? null,
        seq: e.seq ?? null,
      }
    } else if (e.type === 'axio.task.merge.conflict') {
      merge = {
        status: 'merge_conflict',
        conflicts: Array.isArray(p.conflicts) ? p.conflicts : [],
        branch: p.branch ?? null,
        targetBranch: p.targetBranch ?? null,
        aborted: p.aborted === true,
        at: e.at ?? null,
        seq: e.seq ?? null,
      }
    }
  }
  const workspace = projectTaskWorkspace(evs)
  return { workspace, checkpoints, rollbacks, merge }
}

function boardTaskView(t, events, uptoSeq) {
  const worktreeMeta = foldTaskWorktreeMeta(events, t.taskId, uptoSeq)
  const checkpoints = worktreeMeta.checkpoints.length > 0
    ? worktreeMeta.checkpoints
    : (Array.isArray(t.checkpoints) ? t.checkpoints : [])
  return {
    taskId: t.taskId,
    name: t.name,
    status: t.status,
    statusReason: t.statusReason ?? null,
    verdict: t.verdict ?? null,
    dependencies: Array.isArray(t.dependencies) ? t.dependencies : [],
    executor: {
      id: t.executor?.id ?? null,
      identity: t.executor?.identity ?? null,
    },
    attempts: t.attempts ?? null,
    review: {
      verdict: t.review?.verdict ?? null,
      blockers: t.review?.blockers ?? [],
      repairCount: t.review?.repairCount ?? 0,
      repairsUsed: t.review?.repairsUsed ?? 0,
      maxRepairs: t.review?.maxRepairs ?? null,
    },
    verify: { source: t.verify?.source ?? null, passed: t.verify?.passed ?? null },
    // GATE 3.5 mục 9: quan hệ với run Hub — subtask nội bộ (projection mang sẵn
    // `hubSubtasks`; task cũ trước GATE 3.5 ⇒ count null = UNKNOWN, luật §2).
    hubSubtasks: t.hubSubtasks ?? null,
    recovery: {
      interruptedCount: t.recovery?.interruptedCount ?? 0,
      recoveringCount: t.recovery?.recoveringCount ?? 0,
      reconcileCount: t.recovery?.reconcileCount ?? 0,
      recovered: t.recovery?.recovered === true,
    },
    usage: t.usage ?? null,
    // REVIEW-11 P2: vòng model/tool của axio-dispatcher — số liệu executor
    // tự báo trong journal (stoppedBy/turns/toolCalls); task khác ⇒ null.
    dispatcher: t.dispatcher ?? null,
    requestedModel: t.requestedModel ?? null,
    cli: t.cli ?? null,
    // G1.4 A2: native worker lifecycle folded from canonical worker.* events
    // (store.js) — carried on the projection task as `worker` for the Inspector.
    worker: t.worker ?? null,
    // G2 D1.3: structured-stdio fault counters the Inspector renders.
    io: t.io ?? null,
    gates: t.gates ?? null,
    workspace: t.workspace ?? worktreeMeta.workspace ?? null,
    checkpoints,
    merge: worktreeMeta.merge ?? t.merge ?? null,
    // Bằng chứng click-node (acceptance 5): dựng từ events TẠI seq — cùng nguồn.
    detail: buildTaskDetailFromEvents(events, t.taskId, uptoSeq),
  }
}

/**
 * Task detail từ events (tùy chọn uptoSeq): verify results · review history ·
 * artifact (metadata + diffText NẾU event mang) · side effects · transitions ·
 * gates · dispatched. Event không mang dữ liệu ⇒ UNKNOWN (không suy diễn).
 */
export function buildTaskDetailFromEvents(rawEvents, taskId, uptoSeq = null) {
  const evs = eventsUpto(rawEvents, uptoSeq).filter((e) => e && e.taskId === taskId)
  const verifyEvs = evs.filter((e) => e.type === 'axio.task.verify')
  const lastVerify = verifyEvs[verifyEvs.length - 1] ?? null
  const reviews = evs.filter((e) => e.type === 'axio.task.review')
    .map((e) => ({ at: e.at, seq: e.seq, reviewer: e.payload?.reviewer ?? null, verdict: e.payload?.verdict ?? null, blockers: e.payload?.blockers ?? [] }))
  const repairs = evs.filter((e) => e.type === 'axio.task.repair')
    .map((e) => ({ at: e.at, seq: e.seq, cause: e.payload?.cause ?? null, repairs: e.payload?.repairs ?? null, maxRepairs: e.payload?.maxRepairs ?? null, nextAttempt: e.payload?.nextAttempt ?? null, bounded: e.payload?.bounded === true }))
  const artifacts = new Map()
  for (const e of evs.filter((e) => e.type === 'axio.task.artifact.diff')) {
    const p = e.payload ?? {}
    artifacts.set(p.path, {
      path: p.path ?? UNKNOWN,
      sizeBytes: p.sizeBytes ?? null,
      diffSource: p.diffSource ?? null,
      diffChars: p.diffChars ?? null,
      truncated: p.truncated === true,
      // diffText CHỈ có khi event mang (GATE 3 trở đi); event cũ/metadata-thuần ⇒ UNKNOWN.
      diffText: typeof p.diffText === 'string' ? p.diffText : null,
      at: e.at,
      seq: e.seq,
    })
  }
  const sideEffects = new Map()
  for (const e of evs) {
    const p = e.payload ?? {}
    if (e.type === 'axio.task.side_effect.planned' && p.writeId) {
      sideEffects.set(p.writeId, { writeId: p.writeId, path: p.path ?? null, expectedSha256: p.sha256 ?? null, acknowledgedAt: null, reconciledFrom: null, state: 'planned' })
    } else if (e.type === 'axio.task.side_effect.acked' && p.writeId) {
      const w = sideEffects.get(p.writeId) ?? { writeId: p.writeId, path: p.path ?? null, state: UNKNOWN }
      w.acknowledgedAt = e.at; w.state = 'acked'; w.reconciledFrom = w.reconciledFrom ?? null
      sideEffects.set(p.writeId, w)
    } else if (e.type === 'axio.task.reconciled' && p.writeId) {
      const w = sideEffects.get(p.writeId) ?? { writeId: p.writeId, path: p.path ?? null, state: UNKNOWN }
      if (p.state === 'written') { w.acknowledgedAt = e.at; w.reconciledFrom = p.reconciledFrom ?? e.at; w.state = 'reconciled-written' }
      else if (p.state === 'absent') w.state = 'reconciled-absent'
      else if (p.state === 'ambiguous') { w.state = 'reconciled-ambiguous'; w.reason = p.reason ?? null }
      sideEffects.set(p.writeId, w)
    }
  }
  const transitions = evs
    .filter((e) => typeof e.type === 'string' && e.type.startsWith('axio.task.'))
    .filter((e) => ['running', 'interrupted', 'recovering', 'verifying', 'done', 'blocked', 'failed', 'cancelled'].includes(e.type.slice('axio.task.'.length)))
    .map((e) => ({ at: e.at, seq: e.seq, to: e.type.slice('axio.task.'.length), from: e.payload?.from ?? null, reason: e.payload?.reason ?? null }))
  const dispatched = evs.filter((e) => e.type === 'axio.task.dispatched')
    .map((e) => ({ at: e.at, seq: e.seq, executor: e.payload?.executor ?? null, attempt: e.payload?.attempt ?? null, pid: e.payload?.pid ?? null, hubTaskId: e.payload?.hubTaskId ?? null, runId: e.payload?.runId ?? null, resumed: e.payload?.resumed === true }))
  const isolation = evs.find((e) => e.type === 'axio.task.isolation.blocked')?.payload ?? null
  const permission = evs.find((e) => e.type === 'axio.task.permission.blocked')?.payload ?? null
  const worktreeMeta = foldTaskWorktreeMeta(evs, taskId, null)
  return {
    taskId,
    uptoSeq,
    verify: lastVerify
      ? { at: lastVerify.at, seq: lastVerify.seq, source: lastVerify.payload?.source ?? null, passed: lastVerify.payload?.passed ?? null, results: lastVerify.payload?.results ?? null, verification: lastVerify.payload?.verification ?? null, review: lastVerify.payload?.review ?? null }
      : { at: null, seq: null, source: null, passed: null, results: null, verification: null, review: null },
    reviews,
    repairs,
    artifact: {
      source: [...artifacts.values()].find((a) => a.diffSource)?.diffSource ?? null,
      files: [...artifacts.values()],
    },
    sideEffects: [...sideEffects.values()],
    transitions,
    dispatched,
    gates: { isolation, permission },
    workspace: worktreeMeta.workspace,
    checkpoints: worktreeMeta.checkpoints,
    rollbacks: worktreeMeta.rollbacks,
    merge: worktreeMeta.merge,
    eventCount: evs.length,
  }
}

/* ============================== MEMBERS ============================== */

/**
 * Members: model/CLI/app · task ownership · capabilities · health · usage ·
 * attempts — nhóm theo executor từ projection + catalog EXECUTORS (contract.js,
 * một nguồn). Health là DERIVED có luật ghi rõ ở đây (không phải suy diễn UI).
 */
export function buildMembersView(projection, events, { uptoSeq = null } = {}) {
  void events; void uptoSeq // members đọc từ projection (đã đúng seq); giữ chữ ký đồng nhất
  const groups = new Map()
  for (const t of projection.tasks ?? []) {
    const id = t.executor?.id ?? null
    const key = id ?? 'unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  const members = []
  for (const [key, tasks] of groups) {
    const catalog = key !== 'unknown' ? EXECUTORS[key] ?? null : null
    const identities = tasks.map((t) => t.executor?.identity).filter(Boolean)
    const dispatchSum = tasks.reduce((s, t) => s + (t.attempts?.dispatchCount ?? 0), 0)
    const spawnSum = tasks.reduce((s, t) => s + (t.attempts?.spawnCount ?? 0), 0)
    const usageKnown = tasks.filter((t) => t.usage && t.usage.tokensUnknown === false)
    const usedSum = usageKnown.reduce((s, t) => s + (t.usage?.usedTokens ?? 0), 0)
    members.push({
      id: key,
      title: catalog?.title ?? null,
      app: APP_LABELS[key] ?? null,
      model: [...new Set(tasks.map((task) => task.dispatcher?.model).filter(Boolean))].join(', ') || UNKNOWN,
      capabilities: catalog?.toolSupport ?? null,
      identity: {
        pids: identities.map((i) => i.pid).filter((p) => typeof p === 'number'),
        spawnCount: identities.reduce((s, i) => s + (i.spawnCount ?? 0), 0),
        hubTaskIds: identities.map((i) => i.hubTaskId).filter(Boolean),
        runIds: identities.map((i) => i.runId).filter(Boolean),
      },
      tasks: tasks.map((t) => ({ taskId: t.taskId, name: t.name, status: t.status, verdict: t.verdict ?? null })),
      ownershipCount: tasks.length,
      attempts: { dispatchCount: dispatchSum, spawnCount: spawnSum },
      usage: {
        usedTokens: usageKnown.length === (projection.tasks ?? []).filter((t) => (t.executor?.id ?? 'unknown') === key).length ? usedSum : null,
        tokensUnknown: usageKnown.length === 0 ? true : usageKnown.length < tasks.length,
      },
      health: memberHealth(tasks),
    })
  }
  return {
    version: VIEWS_VERSION,
    source: 'projection-v1+EXECUTORS catalog (single source)',
    uptoSeq,
    members,
    note: 'health = the derived rule recorded in orchestration-views.js (not a UI guess); the model is not part of the event, so it shows UNKNOWN',
  }
}

/** Luật health DERIVED (một nguồn, có cấu trúc): từ trạng thái task đã fold. */
function memberHealth(tasks) {
  const bad = tasks.find((t) => t.status === 'blocked' || t.status === 'failed')
  if (bad) return { state: 'degraded', basis: `task ${bad.name} ${bad.status}${bad.statusReason ? `: ${String(bad.statusReason).slice(0, 80)}` : ''}` }
  const recovering = tasks.find((t) => t.status === 'interrupted' || t.status === 'recovering' || (t.recovery?.recovered === true && !TERMINAL.includes(t.status)))
  if (recovering) return { state: 'recovering', basis: `task ${recovering.name} ${recovering.status}` }
  const busy = tasks.find((t) => t.status === 'running' || t.status === 'verifying')
  if (busy) return { state: 'busy', basis: `task ${busy.name} ${busy.status}` }
  if (tasks.length > 0 && tasks.every((t) => t.status === 'done')) return { state: 'ok', basis: `${tasks.length} task done` }
  if (tasks.length > 0) return { state: 'idle', basis: `tasks: ${tasks.map((t) => t.status).join(',')}` }
  return { state: UNKNOWN, basis: 'no task exists yet' }
}

/** Per-executor availability derived from adapter binding, task history and health — single source rule (§2: no guess).
 * RULES — deterministic, documented here once so neither server nor UI recompute independently:
 *   UNSUPPORTED: runtime adapter is not bound in this deployment (catalog-only entry with no app/runtime description);
 *   UNKNOWN: runtime bound but no task recorded yet — liveness unproven;
 *   OFFLINE: runtime present and a task has reached a terminal failure state;
 *   HEALTHY: runtime present, at least one task observed, and no terminal failure. */
function resolveAvailability(runtime, tasks, health) {
  if (!runtime) return { state: 'UNSUPPORTED', basis: 'no runtime adapter is bound in this deployment' }
  if (tasks.length === 0) return { state: 'UNKNOWN', basis: 'no task recorded yet — liveness unproven' }
  if (health.state === 'degraded') return { state: 'OFFLINE', basis: health.basis }
  return { state: 'HEALTHY', basis: health.basis }
}

/* ============================== GRAPH ============================== */

/**
 * Graph: node = goal/planner/worker/reviewer/artifact; edge = delegation/
 * dependency/review/recovery (+ artifact — phụ thêm, ghi rõ). MỌI node/edge
 * đều có seq — replay at seq cho cùng graph (dựng từ events + projection tại seq).
 * Layout deterministic: row theo tầng (goal 0 · planner 1 · worker 2+depth ·
 * reviewer/artifact cuối) — UI không tự layout từ dữ liệu khác.
 */
export function buildGraphView(projection, events, { uptoSeq = null } = {}) {
  const evs = eventsUpto(events, uptoSeq)
  const tasksById = new Map((projection.tasks ?? []).map((t) => [t.taskId, t]))
  const nodes = []
  const edges = []
  const nodeById = new Map()
  const addNode = (n) => { if (!nodeById.has(n.id)) { nodeById.set(n.id, n); nodes.push(n) } return nodeById.get(n.id) }

  for (const g of projection.goals ?? []) {
    addNode({ id: `goal:${g.goalId}`, type: 'goal', label: String(g.text ?? g.goalId).slice(0, 28), goalId: g.goalId, verdict: g.verdict ?? null, seq: firstSeq(evs, (e) => e.type === 'axio.goal.accepted' && e.goalId === g.goalId) })
    // planner: MỘT node per goal — route.decided của bridge router (deterministic).
    const routeEvs = evs.filter((e) => e.type === 'axio.route.decided' && e.goalId === g.goalId)
    if (routeEvs.length > 0) {
      addNode({ id: `planner:${g.goalId}`, type: 'planner', label: 'planner (router)', goalId: g.goalId, row: 1, rules: [...new Set(routeEvs.map((e) => e.payload?.ruleId).filter(Boolean))], seq: routeEvs[0].seq })
      edges.push({ id: `plan:${g.goalId}`, kind: 'delegation', from: `goal:${g.goalId}`, to: `planner:${g.goalId}`, seq: routeEvs[0].seq })
    }
  }

  // worker theo tầng phụ thuộc (Kahn trên tên dependency — name ⇒ taskId).
  const allTasks = projection.tasks ?? []
  const tasksByGoal = new Map()
  for (const task of allTasks) {
    if (!tasksByGoal.has(task.goalId)) tasksByGoal.set(task.goalId, new Map())
    tasksByGoal.get(task.goalId).set(task.name, task)
  }
  const findDependency = (task, name) => tasksByGoal.get(task.goalId)?.get(name)
  const depth = new Map()
  const depthOf = (t, seen = new Set()) => {
    if (depth.has(t.taskId)) return depth.get(t.taskId)
    if (seen.has(t.taskId)) return 0
    seen.add(t.taskId)
    const deps = (t.dependencies ?? []).map((n) => findDependency(t, n)).filter(Boolean)
    const d = deps.length === 0 ? 0 : 1 + Math.max(...deps.map((d2) => depthOf(d2, seen)))
    depth.set(t.taskId, d)
    return d
  }
  const goalMaxRow = new Map()
  for (const t of allTasks) {
    const row = 2 + depthOf(t)
    goalMaxRow.set(t.goalId, Math.max(goalMaxRow.get(t.goalId) ?? 2, row))
    addNode({
      id: `worker:${t.taskId}`, type: 'worker', label: String(t.name ?? t.taskId).slice(0, 24), taskId: t.taskId,
      goalId: t.goalId, executor: t.executor?.id ?? null, status: t.status, verdict: t.verdict ?? null,
      row, seq: firstSeq(evs, (e) => e.type === 'axio.task.planned' && e.taskId === t.taskId),
    })
  }

  // edges: delegation (route.decided → worker; re-dispatch attempt ≥2 ⇒ recovery retryOf)
  for (const e of evs.filter((e) => e.type === 'axio.route.decided')) {
    if (!e.payload?.chosen) continue
    edges.push({ id: `del:${e.seq}`, kind: 'delegation', from: `planner:${e.goalId}`, to: `worker:${e.taskId}`, seq: e.seq, executor: e.payload.chosen, ruleId: e.payload.ruleId ?? null })
  }
  for (const e of evs.filter((e) => e.type === 'axio.task.dispatched')) {
    const t = tasksById.get(e.taskId)
    if (!t) continue
    const attempt = e.payload?.attempt ?? null
    edges.push({ id: `disp:${e.seq}`, kind: attempt != null && attempt >= 2 ? 'recovery' : 'delegation', from: `planner:${e.goalId}`, to: `worker:${e.taskId}`, seq: e.seq, attempt, note: attempt != null && attempt >= 2 ? 're-dispatch sau recovery/repair' : null })
  }
  // edges: dependency (worker → worker, name resolution; lạ ⇒ node UNKNOWN không bịa)
  for (const t of allTasks) {
    for (const depName of t.dependencies ?? []) {
      const dep = findDependency(t, depName)
      if (dep) {
        edges.push({ id: `dep:${t.taskId}:${depName}`, kind: 'dependency', from: `worker:${dep.taskId}`, to: `worker:${t.taskId}`, seq: firstSeq(evs, (e) => e.type === 'axio.task.planned' && e.taskId === t.taskId), depName })
      } else {
        const unk = addNode({ id: `unknown:dep:${t.taskId}:${depName}`, type: 'unknown', label: `UNKNOWN (${depName})`, taskId: t.taskId, row: 1 + (depth.get(t.taskId) ?? 0) })
        edges.push({ id: `dep:${t.taskId}:${depName}`, kind: 'dependency', from: unk.id, to: `worker:${t.taskId}`, seq: null, depName, unresolved: true })
      }
    }
  }
  const evidenceRow = (goalId) => (goalMaxRow.get(goalId) ?? 2) + 1
  // edges: review (worker → reviewer) + recovery (reviewer → worker khi REJECT/repair)
  for (const e of evs.filter((e) => e.type === 'axio.task.review')) {
    const reviewer = e.payload?.reviewer ?? UNKNOWN
    const rid = `reviewer:${e.goalId}:${reviewer}`
    addNode({ id: rid, type: 'reviewer', label: String(reviewer).slice(0, 24), goalId: e.goalId, reviewer, seq: e.seq, row: evidenceRow(e.goalId) })
    edges.push({ id: `rev:${e.seq}`, kind: 'review', from: `worker:${e.taskId}`, to: rid, seq: e.seq, verdict: e.payload?.verdict ?? null, blockers: (e.payload?.blockers ?? []).map((b) => b.code ?? b).slice(0, 4) })
  }
  for (const e of evs.filter((e) => e.type === 'axio.task.repair')) {
    const reviewer = (evs.find((r) => r.type === 'axio.task.review' && r.taskId === e.taskId)?.payload?.reviewer) ?? UNKNOWN
    edges.push({ id: `rep:${e.seq}`, kind: 'recovery', from: `reviewer:${e.goalId}:${reviewer}`, to: `worker:${e.taskId}`, seq: e.seq, repairs: e.payload?.repairs ?? null, maxRepairs: e.payload?.maxRepairs ?? null, note: 'repairs are bounded' })
  }
  // edges: recovery (engine → worker) — crash thực sự (interrupted/recovering) +
  // reconcile write (ack từ đĩa, không ghi lại). Bridge engine (router + recovery)
  // là CÙNG thành phần điều phối với planner node ⇒ recovery đi qua planner node
  // (ghi rõ ở đây để không bị coi là suy diễn UI).
  for (const e of evs.filter((e) => e.type === 'axio.task.interrupted' || e.type === 'axio.task.recovering')) {
    if (!nodeById.has(`planner:${e.goalId}`)) continue
    edges.push({ id: `rec:${e.seq}`, kind: 'recovery', from: `planner:${e.goalId}`, to: `worker:${e.taskId}`, seq: e.seq, event: e.type.slice('axio.task.'.length), note: String(e.payload?.reason ?? e.type).slice(0, 80) })
  }
  for (const e of evs.filter((e) => e.type === 'axio.task.reconciled')) {
    if (!nodeById.has(`planner:${e.goalId}`)) continue
    edges.push({ id: `recw:${e.seq}`, kind: 'recovery', from: `planner:${e.goalId}`, to: `worker:${e.taskId}`, seq: e.seq, event: 'reconciled', note: `write ${e.payload?.writeId ?? UNKNOWN} ${e.payload?.state ?? UNKNOWN}` })
  }
  // edges: artifact (worker → artifact file) — từ side_effect.planned / artifact.diff
  for (const e of evs) {
    const p = e.payload ?? {}
    if ((e.type === 'axio.task.side_effect.planned' || e.type === 'axio.task.artifact.diff') && p.path) {
      const aid = `artifact:${e.goalId}:${p.path}`
      addNode({ id: aid, type: 'artifact', label: String(p.path).slice(0, 24), goalId: e.goalId, path: p.path, seq: e.seq, row: evidenceRow(e.goalId) })
      edges.push({ id: `art:${e.seq}:${p.path}`, kind: 'artifact', from: `worker:${e.taskId}`, to: aid, seq: e.seq })
    }
  }

  // layout cột: trong mỗi row, node theo thứ tự xuất hiện (deterministic).
  const rows = new Map()
  for (const n of nodes) {
    const r = n.row ?? 0
    if (!rows.has(r)) rows.set(r, [])
    rows.get(r).push(n)
  }
  for (const [r, list] of rows) list.forEach((n, i) => { n.row = r; n.col = i })
  return {
    version: VIEWS_VERSION,
    source: 'events + projection at seq (single source)',
    uptoSeq,
    nodes,
    edges,
    // Sized for the full-width workspace column the graph now occupies; the
    // sidebar-era 132px columns and 74px rows left most of it empty. The server
    // owns this because the client renders exactly what it is given.
    layout: { rowHeight: 92, nodeWidth: 168, nodeHeight: 52, colWidth: 216, padding: 24 },
    counts: { nodes: nodes.length, edges: edges.length, byKind: edges.reduce((m, e) => ({ ...m, [e.kind]: (m[e.kind] ?? 0) + 1 }), {}) },
  }
}

function firstSeq(evs, pred) {
  const e = evs.find(pred)
  return e ? e.seq : null
}

/* ====================== SHARED AGENT BOARD ====================== */

/**
 * Shared Agent Board: trao đổi CÓ CẤU TRÚC giữa workers — CHỈ hiển thị sự kiện
 * ĐÃ TỒN TẠI (review · repair · recovery · reconcile · verdict). KHÔNG giả lập
 * hội thoại, KHÔNG sinh tin nhắn (JEV-R-006: "chỉ hiển thị sự kiện đã tồn tại").
 */
export function buildAgentsView(events, { uptoSeq = null } = {}) {
  const evs = eventsUpto(events, uptoSeq)
  const exchanges = []
  for (const e of evs) {
    const p = e.payload ?? {}
    if (e.type === 'axio.task.review') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'review', from: `reviewer:${p.reviewer ?? UNKNOWN}`, to: e.taskId ?? UNKNOWN, taskId: e.taskId ?? null, goalId: e.goalId ?? null, summary: `review ${p.verdict ?? UNKNOWN}${(p.blockers ?? []).length ? ` · blockers: ${(p.blockers ?? []).map((b) => b.code ?? b).join(', ')}` : ''}`, verdict: p.verdict ?? null, blockers: p.blockers ?? [] })
    } else if (e.type === 'axio.task.repair') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'repair', from: 'reviewer (repair directive)', to: e.taskId ?? UNKNOWN, taskId: e.taskId ?? null, goalId: e.goalId ?? null, summary: `repair ${p.repairs ?? UNKNOWN}/${p.maxRepairs ?? UNKNOWN} → attempt ${p.nextAttempt ?? UNKNOWN}${p.bounded ? ' (bounded)' : ''}`, repairs: p.repairs ?? null, maxRepairs: p.maxRepairs ?? null })
    } else if (e.type === 'axio.task.interrupted' || e.type === 'axio.task.recovering') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'recovery', from: 'engine (recovery)', to: e.taskId ?? UNKNOWN, taskId: e.taskId ?? null, goalId: e.goalId ?? null, summary: `${e.type.slice('axio.task.'.length)}: ${p.reason ?? '(unknown)'}`, reason: p.reason ?? null })
    } else if (e.type === 'axio.task.reconciled') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'reconcile', from: 'engine (reconcile)', to: e.taskId ?? UNKNOWN, taskId: e.taskId ?? null, goalId: e.goalId ?? null, summary: `write ${p.writeId ?? UNKNOWN} ${p.state ?? UNKNOWN}${p.state === 'written' ? ' (acknowledged from disk, not re-recorded)' : ''}`, writeState: p.state ?? null })
    } else if (e.type === 'axio.verdict.issued') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'verdict', from: 'engine (verdict)', to: 'caller', taskId: null, goalId: e.goalId ?? null, summary: `goal verdict: ${p.verdict ?? UNKNOWN}`, verdict: p.verdict ?? null })
    } else if (e.type === 'axio.swarm.message') {
      exchanges.push({ seq: e.seq, at: e.at, kind: 'swarm', from: p.from ?? UNKNOWN, to: p.to ?? 'all', topic: p.topic ?? 'contract', taskId: e.taskId ?? null, goalId: e.goalId ?? null, summary: `[${p.topic ?? 'contract'}] ${p.body ?? ''}` })
    }
  }
  return {
    version: VIEWS_VERSION,
    source: 'events (only events that exist — no conversation is fabricated)',
    uptoSeq,
    exchanges,
    note: 'Shared Agent Board GATE 3: the bridge has no dedicated agent-to-agent messaging — it only shows structured exchanges from real events',
  }
}

/* ============================ CENSUS ============================ */

/**
 * Census (GATE 3.5 mục 9 — JEV-R-007): quan hệ SỐ LƯỢNG giữa các view phải
 * tự giải thích được — "2 board cards" là 2 GOALS (không phải 2 tasks), tasks
 * nằm TRONG goal card; "members" là NHÓM THEO EXECUTOR (2 executor type ≠ số
 * task); Hub subtask là run NỘI BỘ của Hub task (không phải bridge task).
 * Mọi số đếm ở đây dựng từ projection — UI chỉ hiển thị, không tự đếm.
 */
export function buildCensusView(projection, events, { uptoSeq = null } = {}) {
  void events; void uptoSeq // census đọc từ projection (đã đúng seq); giữ chữ ký đồng nhất
  const goals = projection.goals ?? []
  const tasks = projection.tasks ?? []
  const tasksPerGoal = goals.map((g) => ({ goalId: g.goalId, taskCount: (g.tasks ?? []).length, taskIds: [...(g.tasks ?? [])] }))
  // Members = nhóm theo executor id — CÙNG luật nhóm với buildMembersView (một nguồn luật).
  const groups = new Map()
  for (const t of tasks) {
    const key = executorKeyOfTask(t)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t.taskId)
  }
  const memberOwnership = [...groups.entries()].map(([executorId, taskIds]) => ({ executorId, taskCount: taskIds.length, taskIds }))
  const hubSubtasks = []
  const tasksPerGoalSum = tasksPerGoal.reduce((s, g) => s + g.taskCount, 0)
  const memberOwnershipSum = memberOwnership.reduce((s, m) => s + m.taskCount, 0)
  return {
    version: VIEWS_VERSION,
    source: 'projection-v1 (single source — the UI computes nothing itself)',
    uptoSeq,
    goals: goals.length,
    tasks: tasks.length,
    boardCards: goals.length, // board card = GOAL; tasks hiển thị trong card
    members: memberOwnership.length, // member = NHÓM EXECUTOR, không phải task
    tasksPerGoal,
    memberOwnership,
    hubSubtasks,
    reconcile: {
      tasksPerGoalSum,
      memberOwnershipSum,
      consistent: tasksPerGoalSum === tasks.length && memberOwnershipSum === tasks.length,
    },
    relationNote:
      'board card = goal (each card contains exactly the tasks of that goal — no task sits outside its card); '
      + 'members = grouped BY EXECUTOR (2 native executors: dsh-agent-loop and axio-dispatcher; members ≠ tasks count is the correct structure); '
      + 'all verification runs deterministically inside AXIOREN without external daemons',
  }
}

/* ============================== APPS ============================== */

/**
 * Apps: registry executor/app của runtime. Bốn nguồn, mỗi cái đúng vai:
 *   - catalog tĩnh EXECUTORS (contract.js) — capability thiết kế;
 *   - điều budget executor TỰ TUYÊN BỐ trong journal (`axio.task.budget.declared`,
 *     engine.budgetCapability — lần khai gần nhất theo seq; chưa từng chạy ⇒ null,
 *     UI hiển thị UNKNOWN, luật §2);
 *   - ownership + health từ projection (cùng luật nhóm với buildMembersView);
 *   - system facts: eventCount/headSeq từ CHÍNH events được handler truyền vào
 *     (đã cắt đúng seq khi replay — view không tự đọc đĩa).
 */
export function buildAppsView(projection, events, { uptoSeq = null } = {}) {
  const tasksByExecutor = new Map()
  for (const t of projection.tasks ?? []) {
    const key = executorKeyOfTask(t)
    if (!tasksByExecutor.has(key)) tasksByExecutor.set(key, [])
    tasksByExecutor.get(key).push(t)
  }
  const executorOfTask = new Map()
  for (const t of projection.tasks ?? []) executorOfTask.set(t.taskId, executorKeyOfTask(t))
  const declaredByExecutor = new Map()
  for (const e of events) {
    if (e.type !== 'axio.task.budget.declared') continue
    const id = e.payload?.source ?? executorOfTask.get(e.taskId ?? '') ?? 'unknown'
    declaredByExecutor.set(id, {
      tokenBudget: e.payload?.tokenBudget ?? null,
      hardCap: e.payload?.hardCap ?? null,
      usageSignal: e.payload?.usageSignal ?? null,
      runtimeEnforcement: e.payload?.runtimeEnforcement ?? null,
      reason: e.payload?.reason ?? null,
      at: e.at ?? null,
      seq: e.seq ?? null,
    })
  }
  const ids = [...new Set([...Object.keys(EXECUTORS), ...tasksByExecutor.keys()])]
  const disabledState = adapterDisabledState(events)
  const executors = ids.map((id) => {
    const catalog = EXECUTORS[id] ?? null
    const tasks = tasksByExecutor.get(id) ?? []
    const health = memberHealth(tasks)
    const app = APP_LABELS[id] ?? null
    const disabledMeta = disabledState.get(id) ?? null
    return {
      id,
      title: catalog?.title ?? null,
      app,
      capabilities: catalog?.toolSupport ?? null,
      costModel: catalog?.costModel ?? null,
      latency: catalog?.latency ?? null,
      contextCapacity: catalog?.contextCapacity ?? null,
      declared: declaredByExecutor.get(id) ?? null,
      ownershipCount: tasks.length,
      health,
      availability: resolveAvailability(app, tasks, health),
      // G2: trạng thái operator enable/disable từ journal (một nguồn sự kiện);
      // enabled default true — chưa từng bị disable nghĩa là đang bật.
      enabled: disabledMeta?.disabled !== true,
      disabledReason: disabledMeta?.disabled === true ? disabledMeta.reason ?? null : null,
      disabledAt: disabledMeta?.disabled === true ? disabledMeta.at ?? null : null,
    }
  })
  const headSeq = events.length > 0 ? (events[events.length - 1].seq ?? null) : null
  const dispatchPauseCount = events.filter((e) => e.type === 'axio.dispatch.paused').length
  const dispatchResumeCount = events.filter((e) => e.type === 'axio.dispatch.resumed').length
  const dispatchState = dispatchStateOf(events)
  return {
    version: VIEWS_VERSION,
    source: 'projection-v1+events+EXECUTORS catalog (single source — the UI computes nothing itself)',
    uptoSeq,
    executors,
    system: {
      eventCount: events.length,
      dispatchState,
      headSeq,
      eventSeq: projection.eventSeq ?? null,
      generatedAt: projection.generatedAt ?? null,
      goals: (projection.goals ?? []).length,
      tasks: (projection.tasks ?? []).length,
      dispatchPauseCount,
      dispatchResumeCount,
      budgetDeclarations: [...declaredByExecutor.values()].length > 0
        ? events.filter((e) => e.type === 'axio.task.budget.declared').length
        : 0,
    },
    note: 'declared = the capability the executor declared in the journal (never ran, so UNKNOWN); writer/eventSeq live on /command/surface — the UI joins them and derives nothing itself',
  }
}

/* ============================ ENTRYPOINT ============================ */

/**
 * Dựng TOÀN BỘ view từ (projection, events) — MỘT điểm gọi cho HTTP handler.
 * projection PHẢI đã dựng ở đúng seq (live hoặc replay) bởi caller.
 */
export function buildOrchestrationViews(projection, events, { uptoSeq = null, dshApprovals = [], fullAccess = null, auditEvents = [] } = {}) {
  const evs = eventsUpto(events, uptoSeq)
  const effectiveFullAccess = fullAccess ?? deriveFullAccessState(evs)
  const permissionDock = buildUnifiedPermissionDock({
    bridgeEvents: evs,
    dshApprovals,
    fullAccess: effectiveFullAccess,
    auditEvents,
  })
  return {
    version: VIEWS_VERSION,
    board: buildBoardView(projection, events, { uptoSeq }),
    members: buildMembersView(projection, events, { uptoSeq }),
    graph: buildGraphView(projection, events, { uptoSeq }),
    agents: buildAgentsView(events, { uptoSeq }),
    census: buildCensusView(projection, events, { uptoSeq }),
    apps: buildAppsView(projection, events, { uptoSeq }),
    permissionDock,
  }
}

/**
 * Live + replay trong MỘT gọi (tiện handler + test): replay = projection + views
 * dựng lại tại uptoSeq từ events seq ≤ uptoSeq (foldEvents đọc-thuần).
 */
export function buildOrchestrationViewsWithReplay(events, { uptoSeq = null, generatedAt } = {}) {
  const opts = generatedAt != null ? { generatedAt } : {}
  const liveProjection = buildOrchestrationProjection(events, opts)
  const live = buildOrchestrationViews(liveProjection, events)
  const replayEvents = eventsUpto(events, uptoSeq)
  const replayProjectionObj = buildOrchestrationProjection(replayEvents, opts)
  const replay = {
    projection: replayProjectionObj,
    views: buildOrchestrationViews(replayProjectionObj, replayEvents, { uptoSeq }),
  }
  return { live, replay }
}

/**
 * Graph V2 (master goal P2) — two-level orchestration graph dựng THUẦN từ
 * canonical events: Level 1 overview (Goal → Router → Executor → Verify →
 * Review → Verdict), Level 2 execution detail per task (model request, tool
 * calls, artifact, verify, review) — chỉ những thành phần CÓ event thật
 * (C06: không node/edge giả). Deterministic: không timestamp "now", thứ tự
 * node theo seq đầu tiên; cùng builder cho live và replay (`uptoSeq`) nên
 * replay tại seq=N là tập con đúng của live (C04).
 */
export function buildGraphV2(events, { uptoSeq = null, toolCallLimit = 12 } = {}) {
  const evs = eventsUpto(events, uptoSeq)
  const nodes = []
  const nodeById = new Map()
  const addNode = (node) => { if (!nodeById.has(node.id)) { nodeById.set(node.id, node); nodes.push(node) } return nodeById.get(node.id) }
  const edges = []
  const tasks = {}

  const goalEvents = evs.filter((e) => e.type === 'axio.goal.accepted')
  for (const accepted of goalEvents) {
    const goalId = accepted.goalId
    if (!goalId) continue
    const goalNode = addNode({ id: `goal:${goalId}`, kind: 'goal', label: String(accepted.payload?.text ?? goalId).slice(0, 60), goalId, seq: accepted.seq, status: 'done' })
    // Router: chỉ khi có route.decided thật — không dựng node planner giả.
    const routes = evs.filter((e) => e.type === 'axio.route.decided' && e.goalId === goalId)
    const routerNode = routes.length > 0
      ? addNode({ id: `router:${goalId}`, kind: 'router', label: 'router', goalId, seq: routes[0].seq, rules: [...new Set(routes.map((e) => e.payload?.ruleId).filter(Boolean))], chosen: [...new Set(routes.map((e) => e.payload?.chosen).filter(Boolean))], status: 'done' })
      : null
    if (routerNode) edges.push({ id: `e-route:${goalId}`, kind: 'delegation', from: goalNode.id, to: routerNode.id, seq: routes[0].seq })

    // Executor theo task thật (dispatched là bằng chứng executor nhận việc).
    const dispatched = evs.filter((e) => e.type === 'axio.task.dispatched' && e.goalId === goalId)
    const executorNodes = new Map()
    for (const dispatch of dispatched) {
      const taskId = dispatch.taskId
      const executorId = String(dispatch.payload?.executor ?? 'unknown')
      const execNode = (() => {
        const id = `executor:${executorId}`
        if (executorNodes.has(id)) { const existing = executorNodes.get(id); existing.taskIds = [...new Set([...existing.taskIds, taskId])]; return existing }
        const created = addNode({ id, kind: 'executor', label: executorId, executorId, taskIds: [taskId], seq: dispatch.seq, status: 'running' })
        executorNodes.set(id, created)
        return created
      })()
      edges.push({ id: `e-assign:${taskId}`, kind: 'assignment', from: routerNode ? routerNode.id : goalNode.id, to: execNode.id, seq: dispatch.seq, taskId })

      // Level 2 — execution detail của task, chỉ từ events thật.
      const taskEvents = evs.filter((e) => e.taskId === taskId)
      const planned = taskEvents.find((e) => e.type === 'axio.task.planned')
      const run = taskEvents.find((e) => e.type === 'axio.dispatcher.run')
      const receipts = Array.isArray(run?.payload?.receipts) ? run.payload.receipts : []
      const verify = taskEvents.find((e) => e.type === 'axio.task.verify')
      const review = taskEvents.find((e) => e.type === 'axio.task.review')
      const artifact = taskEvents.find((e) => e.type === 'axio.task.artifact.diff')
      const done = taskEvents.find((e) => e.type === 'axio.task.done')
      const failed = taskEvents.find((e) => e.type === 'axio.task.failed')
      const blocked = taskEvents.find((e) => e.type === 'axio.task.blocked')
      const status = failed ? 'failed' : blocked ? 'blocked' : done ? 'done' : 'running'
      execNode.status = status
      // C05 — recovery evidence từ canonical events: interrupted/recovering/
      // reconciled là các events thật của đường recovery; edges recovery chỉ
      // tồn tại khi có evidence (không dựng đường giả).
      const interruptedEvents = taskEvents.filter((e) => e.type === 'axio.task.interrupted')
      const recoveringEvents = taskEvents.filter((e) => e.type === 'axio.task.recovering')
      const reconciledEvents = taskEvents.filter((e) => e.type === 'axio.task.reconciled')
      const recovery = interruptedEvents.length + recoveringEvents.length + reconciledEvents.length > 0
        ? {
          interrupted: interruptedEvents.length,
          recovering: recoveringEvents.length,
          reconciled: reconciledEvents.length,
          lastReason: (interruptedEvents.at(-1) ?? recoveringEvents.at(-1))?.payload?.reason ?? null,
          seq: (reconciledEvents.at(-1) ?? recoveringEvents.at(-1) ?? interruptedEvents.at(-1)).seq,
        }
        : null
      // E03 (P4): native sessionId của phiên DSH — cầu nối Graph ↔ Observability
      // trace (correlation bằng stable ID, không phải đoán từ tên node).
      const loopOwnerClose = taskEvents.filter((e) => e.type === 'axio.task.loop.owner').at(-1)
      const sessionId = loopOwnerClose?.payload?.sessionId ?? null
      const detail = {
        taskId,
        name: planned?.payload?.name ?? taskId,
        executorId,
        status,
        attempt: dispatch.payload?.attempt ?? null,
        runId: run?.payload?.runId ?? dispatch.payload?.runId ?? null,
        sessionId,
        model: run?.payload?.model ?? null,
        provider: run?.payload?.provider ?? null,
        usage: run?.payload?.usedTokens ?? null,
        modelRequests: run ? 1 : 0,
        toolCalls: receipts.slice(0, toolCallLimit).map((r) => ({ seq: r.seq ?? null, name: r.name, adapter: r.adapter ?? null, toolCallId: null, modelRequestId: r.modelRequestId ?? null, runId: r.runId ?? null, attemptId: r.attemptId ?? null, validated: r.m3 === true, permitted: r.m5 ?? null, executed: r.m4 === true, ok: r.m6ok === true, code: r.code ?? null })),
        toolCallsTotal: receipts.length,
        toolCallsBounded: receipts.length > toolCallLimit,
        artifact: artifact?.payload?.path ?? null,
        verify: verify ? { passed: verify.payload?.passed ?? null, source: verify.payload?.source ?? null, results: verify.payload?.results ?? null } : null,
        review: review ? { verdict: review.payload?.verdict ?? null, reviewer: review.payload?.reviewer ?? null, blockers: review.payload?.blockers ?? [] } : null,
        recovery,
        terminalReason: (done ?? failed ?? blocked)?.payload?.reason ?? null,
        seqs: { planned: planned?.seq ?? null, dispatched: dispatch.seq, run: run?.seq ?? null, verify: verify?.seq ?? null, review: review?.seq ?? null, artifact: artifact?.seq ?? null, terminal: (done ?? failed ?? blocked)?.seq ?? null },
      }
      tasks[taskId] = detail
      if (recovery) {
        execNode.recoveryCount = (execNode.recoveryCount ?? 0) + 1
        // C05: recovery edge từ executor quay lại executor (retry/reconcile) —
        // chỉ khi có evidence; id ổn định theo task.
        edges.push({ id: `e-recovery:${taskId}`, kind: 'recovery', from: execNode.id, to: execNode.id, seq: recovery.seq, taskId, evidence: recovery })
      }
    }

    // Verify / Review / Verdict nodes — chỉ khi có event thật.
    const verifyEvents = evs.filter((e) => e.type === 'axio.task.verify' && e.goalId === goalId)
    if (verifyEvents.length > 0) {
      const passed = verifyEvents.every((e) => e.payload?.passed === true)
      const verifyNode = addNode({ id: `verify:${goalId}`, kind: 'verify', label: 'verification', goalId, seq: verifyEvents[0].seq, passed, status: passed ? 'done' : 'failed' })
      for (const execNode of executorNodes.values()) edges.push({ id: `e-verify:${execNode.id}`, kind: 'verification', from: execNode.id, to: verifyNode.id, seq: verifyEvents[0].seq })
      const reviewEvents = evs.filter((e) => e.type === 'axio.task.review' && e.goalId === goalId)
      if (reviewEvents.length > 0) {
        const verdict = reviewEvents.at(-1)?.payload?.verdict ?? null
        const reviewNode = addNode({ id: `review:${goalId}`, kind: 'review', label: `review (${verdict ?? UNKNOWN})`, goalId, seq: reviewEvents[0].seq, verdict, status: verdict === 'approved' ? 'done' : 'failed' })
        edges.push({ id: `e-review:${goalId}`, kind: 'review', from: verifyNode.id, to: reviewNode.id, seq: reviewEvents[0].seq })
      }
    }
    const verdictEvent = evs.find((e) => e.type === 'axio.verdict.issued' && e.goalId === goalId)
    if (verdictEvent) {
      const verdict = verdictEvent.payload?.verdict ?? null
      const target = [...nodeById.values()].filter((n) => n.kind === 'review').at(0) ?? [...nodeById.values()].filter((n) => n.kind === 'executor').at(0) ?? goalNode
      const verdictNode = addNode({ id: `verdict:${goalId}`, kind: 'verdict', label: `verdict: ${verdict ?? UNKNOWN}`, goalId, seq: verdictEvent.seq, verdict, status: verdict === 'verified' ? 'done' : 'failed' })
      edges.push({ id: `e-verdict:${goalId}`, kind: 'verdict', from: target.id, to: verdictNode.id, seq: verdictEvent.seq })
    }
  }

  return {
    version: 2,
    nodes,
    edges,
    tasks,
    counts: { nodes: nodes.length, edges: edges.length, toolCallsTotal: Object.values(tasks).reduce((sum, t) => sum + t.toolCallsTotal, 0), toolCallLimit },
  }
}
