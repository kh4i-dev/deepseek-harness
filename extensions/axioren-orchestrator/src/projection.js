// projection.js — ORCHESTRATION PROJECTION CHUẨN HOÁ (GATE 2.1 P2 — JEV-R-005).
//
// Đề bài: goal, dependencies, executor identity, attempts, review, recovery,
// usage — chuẩn hoá MỘT SHAPE (một nguồn) + DỰNG LẠI ĐƯỢC từ events.jsonl.
//
// Nguồn: CHỈ events.jsonl (nguồn canonical của bridge — store.js). state.json
// KHÔNG được dùng khi dựng projection ở đây: projection là read model tái dựng
// được (JEV-R-004 Q-b — "events.jsonl và state.json là checkpoint/read model có
// thể tái dựng"). Shape cố định v1 — A1 (goal orchestration) lẫn A2 (executor
// run view) đọc cùng shape này, không tự suy lại.
//
// Mức tin cậy: deterministic fold của event đã ghi — projection KHÔNG phát minh
// dữ liệu; trường thiếu ⇒ null/rỗng (không bịa).

import { foldEvents, readEventsFile } from './store.js'
import { goalVerdict, projectTaskWorkspace } from './contract.js'
import { BYOA_EXECUTORS } from './routing/router.js'

export const PROJECTION_VERSION = 1

/**
 * Dựng orchestration projection từ DANH SÁCH event thô (đã parse JSON).
 * Thuần — không I/O; caller đọc events.jsonl (readEventsFile) rồi truyền vào.
 */
export function buildOrchestrationProjection(rawEvents, { generatedAt = new Date().toISOString() } = {}) {
  const events = (Array.isArray(rawEvents) ? rawEvents : []).filter((e) => e && typeof e === 'object')
  const state = foldEvents(events)

  // Gom event theo taskId + goalId (ngoài foldEvents — các event evidence thuần).
  const byTask = new Map()
  const byGoal = new Map()
  for (const e of events) {
    if (e.taskId) {
      if (!byTask.has(e.taskId)) byTask.set(e.taskId, [])
      byTask.get(e.taskId).push(e)
    }
    if (e.goalId) {
      if (!byGoal.has(e.goalId)) byGoal.set(e.goalId, [])
      byGoal.get(e.goalId).push(e)
    }
  }

  const goals = state.goals.map((g) => {
    const goalEvents = byGoal.get(g.goalId) ?? []
    const verdictEvents = goalEvents.filter((e) => e.type === 'axio.verdict.issued')
    // Verdict: ưu tiên event axio.verdict.issued; thiếu (event cũ/synthetic) ⇒ suy theo
    // CÙNG luật goalVerdict của contract (một nguồn — không đặt luật thứ hai).
    const taskObjs = (g.tasks ?? []).map((id) => state.tasks.find((t) => t.taskId === id)).filter(Boolean)
    const derived = goalVerdict(taskObjs)
    return {
      goalId: g.goalId,
      text: g.text ?? '',
      createdAt: g.createdAt ?? null,
      verdict: g.verdict ?? derived ?? null,
      verdictAt: g.verdictAt ?? null,
      taskCount: (g.tasks ?? []).length,
      tasks: [...(g.tasks ?? [])],
      verdictIssueCount: verdictEvents.length,
    }
  })

  const tasks = state.tasks.map((t) => {
    const evs = byTask.get(t.taskId) ?? []
    const dispatched = evs.filter((e) => e.type === 'axio.task.dispatched')
    const reviews = evs.filter((e) => e.type === 'axio.task.review')
    const repairs = evs.filter((e) => e.type === 'axio.task.repair')
    const reconciles = evs.filter((e) => e.type === 'axio.task.reconciled')
    const interrupted = evs.filter((e) => e.type === 'axio.task.interrupted')
    const recovering = evs.filter((e) => e.type === 'axio.task.recovering')
    const isolation = evs.find((e) => e.type === 'axio.task.isolation.blocked')
    const permission = evs.find((e) => e.type === 'axio.task.permission.blocked')
    const lastReview = reviews[reviews.length - 1]?.payload ?? null
    const dispatcherRun = evs.findLast((event) => event.type === 'axio.dispatcher.run')?.payload
    const workspace = projectTaskWorkspace(evs)

    let executorIdentity = null
    if (t.executor === 'dsh-agent-loop') {
      executorIdentity = { kind: 'dsh', pid: t.dsh?.pid ?? null, spawnCount: t.dsh?.spawnCount ?? 0, patchFile: t.dsh?.patchFile ?? null }
    } else if (t.executor === 'axio-dispatcher') {
      executorIdentity = { kind: 'dispatcher', runId: t.dispatcher?.runId ?? t.loopOwner?.runId ?? null }
    } else if (t.executor === 'axio-core') {
      executorIdentity = { kind: 'axio-core', runId: t.dispatcher?.runId ?? t.loopOwner?.runId ?? null }
    }

    return {
      taskId: t.taskId,
      goalId: t.goalId,
      name: t.name,
      kind: t.kind,
      status: t.status,
      statusReason: t.statusReason ?? null,
      verdict: t.verdict ?? null,
      dependencies: Array.isArray(t.dependencies) ? t.dependencies : [],
      executor: {
        id: t.executor ?? null,
        identity: executorIdentity,
      },
      attempts: {
        count: t.attempts ?? 0,
        max: t.maxAttempts ?? null,
        dispatchCount: dispatched.length,
        spawnCount: t.dsh?.spawnCount ?? 0,
      },
      review: {
        reviewer: lastReview?.reviewer ?? t.review?.reviewer ?? null,
        verdict: lastReview?.verdict ?? t.review?.verdict ?? null,
        blockers: lastReview?.blockers ?? [],
        repairCount: repairs.length,
        maxRepairs: lastReview?.maxRepairs ?? t.review?.maxRepairs ?? null,
        repairsUsed: t.review?.repairs ?? repairs.length,
        history: (t.review?.history ?? reviews.map((e) => ({ at: e.at, verdict: e.payload?.verdict ?? null, blockers: e.payload?.blockers ?? [] }))),
      },
      recovery: {
        interruptedCount: interrupted.length,
        recoveringCount: recovering.length,
        reconcileCount: reconciles.length,
        lastReconcileCause: reconciles[reconciles.length - 1]?.payload?.state ?? null,
        recovered: recovering.length > 0,
      },
      usage: {
        tokenBudget: t.budget?.tokenBudget ?? null,
        usedTokens: t.budget?.usedTokens ?? null,
        tokensUnknown: t.budget?.tokensUnknown !== false,
      },
      // Model chosen for an external CLI run; null ⇒ the CLI's own default.
      cli: BYOA_EXECUTORS.includes(t.executor) ? { model: t.spec?.model ?? dispatched.at(-1)?.payload?.model ?? null } : null,
      // Model asked for by an in-process run; `dispatcher.model` is the one that answered.
      requestedModel: BYOA_EXECUTORS.includes(t.executor) ? null : dispatched.at(-1)?.payload?.model ?? null,
      dispatcher: dispatcherRun === undefined ? null : {
        model: dispatcherRun.model ?? null,
        provider: dispatcherRun.provider ?? null,
        stoppedBy: dispatcherRun.stoppedBy ?? null,
        usedTokens: dispatcherRun.usedTokens ?? null,
        turns: dispatcherRun.turns ?? null,
        toolCalls: dispatcherRun.toolCalls ?? null,
        error: dispatcherRun.error ?? null,
      },
      verify: {
        source: t.verify?.source ?? null,
        passed: t.verify?.passed ?? null,
        ranAt: t.verify?.ranAt ?? null,
      },
      // G1.4 A2: native worker lifecycle folded from canonical worker.* events
      // (store.js) — carried explicitly because this shape picks fields.
      worker: t.dsh
        ? {
            workerId: t.dsh.workerId ?? null,
            attemptId: t.dsh.attemptId ?? null,
            pid: t.dsh.pid ?? null,
            exitCode: t.dsh.exitCode ?? null,
            state: t.dsh.workerState ?? null,
          }
        : null,
      // G2 D1.3: structured-stdio fault counters (counts/codes only, no bytes).
      io: t.dsh?.io
        ? {
            invalidFrames: t.dsh.io.invalidFrames ?? 0,
            droppedFrames: t.dsh.io.droppedFrames ?? 0,
            droppedBytes: t.dsh.io.droppedBytes ?? 0,
            timeouts: t.dsh.io.timeouts ?? 0,
            eofs: t.dsh.io.eofs ?? 0,
            bytesRead: t.dsh.io.bytesRead ?? 0,
            bytesWritten: t.dsh.io.bytesWritten ?? 0,
            framesReceived: t.dsh.io.framesReceived ?? 0,
            degraded: t.dsh.io.degraded === true,
            lastType: t.dsh.io.lastType ?? null,
            lastAt: t.dsh.io.lastAt ?? null,
          }
        : null,
      // Optional legacy census field retained as null when absent.
      hubSubtasks: null,
      gates: {
        isolation: isolation
          ? { blocked: true, code: isolation.payload?.code ?? null, at: isolation.at }
          : { blocked: false, code: null, at: null },
        permission: permission
          ? { blocked: true, decision: permission.payload?.decision ?? null, at: permission.at }
          : { blocked: false, decision: null, at: null },
      },
      ...(workspace ? { workspace } : {}),
    }
  })

  return {
    version: PROJECTION_VERSION,
    source: 'events.jsonl',
    generatedAt,
    eventSeq: state.eventSeq ?? 0,
    eventCount: events.length,
    goals,
    tasks,
  }
}

/** Tiện ích: đọc events.jsonl từ đĩa rồi dựng projection (một nguồn canonical). */
export function buildProjectionFromEventsFile(eventsPath, opts = {}) {
  return buildOrchestrationProjection(readEventsFile(eventsPath), opts)
}
