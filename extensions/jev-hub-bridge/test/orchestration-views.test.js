// orchestration-views.test.js — GATE 3 (JEV-R-006): Board · Members · Graph ·
// Replay · Shared Agent Board — dựng từ events THẬT trên projection hiện có.
// Kiểm chứng chính:
//   V1 (acceptance 2)  — Board/Members/Graph dùng CÙNG projection: trạng thái
//                        task trong views == trạng thái projection (không tự tính).
//   V2 (acceptance 3)  — Replay tại seq: TRƯỚC/SAU crash+recovery khác nhau đúng;
//                        replay @ head == live; replay KHÔNG nhìn thấy event sau seq.
//   V3                 — Graph node/edge từ events (goal/planner/worker/reviewer/
//                        artifact; delegation/dependency/review/recovery).
//   V4                 — Task detail từ events: verify results, review history,
//                        artifact diff (event mang diffText ⇒ có; không mang ⇒ UNKNOWN).
//   V5                 — Members: catalog capabilities + ownership + usage + health.
//   V6                 — Shared Agent Board: CHỈ exchange từ events (không bịa).
//   V7 (luật §2)       — Thiếu dữ liệu ⇒ UNKNOWN (không suy diễn, không rỗng).
//   V8                 — Deterministic: dựng 2 lần ⇒ deep-equal.
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildBoardView,
  buildAppsView,
  buildCensusView,
  dispatchStateOf,
  buildGraphView,
  buildOrchestrationViews,
  buildOrchestrationViewsWithReplay,
  replayProjection,
  eventsUpto,
  UNKNOWN,
} from '../src/orchestration-views.js'
import { buildOrchestrationProjection } from '../src/projection.js'

/* ---- bộ events tổng hợp: 1 goal, 2 executor (A axio-dispatcher + B dsh, B phụ thuộc A),
   B: verify FAIL → review REJECT → repair → recovering → verify PASS → review
   APPROVED → done; goal verified. Mô phỏng đúng payload engine phát. ---- */
function syntheticEvents() {
  const G = 'axio-goal-test'
  const A = `${G}-brief`
  const B = `${G}-note`
  let seq = 0
  const ev = (type, fields = {}, payload = {}) => ({ seq: ++seq, at: `2026-11-15T00:00:${String(seq).padStart(2, '0')}Z`, type, goalId: fields.goalId ?? G, taskId: fields.taskId ?? null, payload })
  return [
    ev('axio.goal.accepted', {}, { text: 'gate 3 test', parts: ['brief', 'note'] }),
    ev('axio.route.decided', { taskId: A }, { taskId: A, ruleId: 'R1-multi-step-dispatcher', chosen: 'axio-dispatcher', reason: 'dag' }),
    ev('axio.route.decided', { taskId: B }, { taskId: B, ruleId: 'R2-single-file-write', chosen: 'dsh-agent-loop', reason: 'single' }),
    ev('axio.task.planned', { taskId: A }, { taskId: A, name: 'brief', kind: 'analysis-dag', executor: 'axio-dispatcher', idempotencyKey: `axio:${G}:brief`, dependencies: [], maxAttempts: 2, verifyChecks: [] }),
    ev('axio.task.planned', { taskId: B }, { taskId: B, name: 'note', kind: 'single-file-write', executor: 'dsh-agent-loop', idempotencyKey: `axio:${G}:note`, dependencies: ['brief'], maxAttempts: 2, verifyChecks: [{ type: 'sha256-equals', path: 'note.md', sha256: 'x' }] }),
    ev('axio.task.accepted', { taskId: A }, { executor: 'axio-dispatcher' }),
    ev('axio.task.accepted', { taskId: B }, { executor: 'dsh-agent-loop' }),
    ev('axio.task.running', { taskId: A }, { from: 'accepted', reason: 'dispatch' }),
    ev('axio.task.dispatched', { taskId: A }, { executor: 'axio-dispatcher', runId: 'run-1', attempt: 1 }),
    ev('axio.task.running', { taskId: B }, { from: 'accepted', reason: 'dispatch' }),
    ev('axio.task.side_effect.planned', { taskId: B }, { writeId: `axio:${G}:note:w1`, path: 'note.md', sha256: 'bad' }),
    ev('axio.task.dispatched', { taskId: B }, { executor: 'dsh-agent-loop', pid: 4242, attempt: 1 }),
    // — crash-recovery thật (kill worker, write chưa ack) TRÊN task B lượt 1 —
    ev('axio.task.interrupted', { taskId: B }, { from: 'running', reason: 'worker exit code=null killed=true' }),
    ev('axio.task.recovering', { taskId: B }, { from: 'interrupted', reason: 'worker exit code=null killed=true (bridge còn sống)' }),
    ev('axio.task.reconciled', { taskId: B }, { writeId: `axio:${G}:note:w1`, path: 'note.md', state: 'written', hash: 'bad', reconciledFrom: 'worker exit' }),
    ev('axio.task.verifying', { taskId: B }, { from: 'recovering', reason: 'reconcile: side-effect da du tren dia' }),
    ev('axio.task.verify', { taskId: B }, { source: 'bridge-node', passed: false, results: [{ type: 'sha256-equals', path: 'note.md', ok: false, detail: 'sha256 lệch' }] }),
    ev('axio.task.artifact.diff', { taskId: B }, { path: 'note.md', sizeBytes: 3, diffSource: 'git diff --no-index', diffChars: 100, truncated: false }),
    ev('axio.task.review', { taskId: B }, { reviewer: 'deterministic-diff-v1', verdict: 'rejected', blockers: [{ code: 'verify-evidence-invalid' }], repairs: 0, maxRepairs: 1 }),
    ev('axio.task.repair', { taskId: B }, { cause: [{ code: 'verify-evidence-invalid' }], repairs: 1, maxRepairs: 1, nextAttempt: 2, bounded: true }),
    ev('axio.task.recovering', { taskId: B }, { from: 'verifying', reason: 'reviewer REJECT — repair có giới hạn (1/1)' }),
    ev('axio.task.running', { taskId: B }, { from: 'recovering', reason: 'repair 1/1 sau reviewer REJECT' }),
    ev('axio.task.dispatched', { taskId: B }, { executor: 'dsh-agent-loop', pid: 4243, attempt: 2 }),
    ev('axio.task.verifying', { taskId: B }, { from: 'running', reason: 'worker exit 0' }),
    ev('axio.task.side_effect.acked', { taskId: B }, { writeId: `axio:${G}:note:w1`, path: 'note.md', hash: 'good', cause: 'worker-exit' }),
    ev('axio.task.verify', { taskId: B }, { source: 'bridge-node', passed: true, results: [{ type: 'sha256-equals', path: 'note.md', ok: true, detail: null }] }),
    ev('axio.task.artifact.diff', { taskId: B }, { path: 'note.md', sizeBytes: 40, diffSource: 'git diff --no-index', diffChars: 120, truncated: false, diffText: 'diff --git a/note.md +noi dung dung' }),
    ev('axio.task.review', { taskId: B }, { reviewer: 'deterministic-diff-v1', verdict: 'approved', blockers: [], repairs: 1, maxRepairs: 1 }),
    ev('axio.task.done', { taskId: B }, { from: 'verifying', reason: 'verify plan PASS + reviewer APPROVED' }),
    // — Task A: Universal dispatcher verdict
    ev('axio.task.budget.used', { taskId: A }, { usedTokens: 1600, tokensUnknown: false, stoppedBy: 'completed' }),
    ev('axio.dispatcher.run', { taskId: A }, { executor: 'axio-dispatcher', runId: 'run-1', attemptId: 1, stoppedBy: 'completed', usedTokens: 1600, turns: 2, toolCalls: 1, model: 'test-nim', provider: 'nvidia-nim', receipts: [], error: null }),
    ev('axio.task.verifying', { taskId: A }, { from: 'running', reason: 'dispatcher loop finished' }),
    ev('axio.task.verify', { taskId: A }, { source: 'bridge-node', passed: true, results: [], tokensUsed: 1600 }),
    ev('axio.task.artifact.diff', { taskId: A }, { path: 'brief-1.md', diffSource: 'git diff --no-index', diffChars: 200, truncated: false, diffText: 'diff --git a/brief-1.md +ke hoach' }),
    ev('axio.task.done', { taskId: A }, { from: 'verifying', reason: 'verify plan PASS + reviewer APPROVED' }),
    ev('axio.verdict.issued', {}, { verdict: 'verified', tasks: [{ taskId: A, status: 'done' }, { taskId: B, status: 'done' }] }),
  ]
}

const CRASH_SEQ = 13 // axio.task.interrupted đầu tiên của B
const BEFORE_CRASH_SEQ = CRASH_SEQ - 1 // 12: dispatched xong, chưa crash

test('admission state follows the latest sequence rather than event counts', () => {
  const pause = (seq) => ({ seq, type: 'axio.dispatch.paused' })
  const resume = (seq) => ({ seq, type: 'axio.dispatch.resumed' })
  assert.equal(dispatchStateOf([]), null)
  assert.equal(dispatchStateOf([pause(1), pause(2), resume(3)]), 'open')
  assert.equal(dispatchStateOf([pause(3), resume(2), resume(1)]), 'paused')
  assert.equal(dispatchStateOf([pause(1), { type: 'axio.dispatch.resumed' }]), 'paused')
  const events = [pause(1), pause(2), resume(3)]
  const views = buildOrchestrationViews(buildOrchestrationProjection(events), events)
  assert.equal(views.board.system.dispatchState, 'open')
  assert.equal(views.apps.system.dispatchState, 'open')
  assert.equal(views.apps.system.dispatchPauseCount, 2)
  assert.equal(views.apps.system.dispatchResumeCount, 1)
})

test('board active count includes unfinished states, not only running', () => {
  const tasks = ['accepted', 'running', 'verifying', 'interrupted', 'recovering', 'done', 'blocked', 'failed', 'cancelled']
    .map((status, index) => ({ taskId: String(index), status }))
  const { summary } = buildBoardView({ goals: [], tasks }, [])
  assert.equal(summary.active, 5)
  assert.equal(summary.byStatus.running, 1)
  assert.equal(summary.done, 1)
  assert.equal(summary.blocked, 1)
})

test('V1 — Board/Members/Graph dùng CÙNG projection: trạng thái khớp từng task (acceptance 2)', () => {
  const events = syntheticEvents()
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const views = buildOrchestrationViews(projection, events)
  assert.equal(views.board.summary.tasks, projection.tasks.length)
  assert.equal(views.board.summary.byStatus.done, 2)
  for (const t of projection.tasks) {
    const node = views.graph.nodes.find((n) => n.type === 'worker' && n.taskId === t.taskId)
    assert.equal(node.status, t.status, 'graph worker node status == projection status (cùng nguồn)')
    const boardTask = views.board.goals[0].tasks.find((x) => x.taskId === t.taskId)
    assert.equal(boardTask.status, t.status, 'board status == projection status')
    assert.equal(boardTask.attempts.dispatchCount, t.attempts.dispatchCount)
    assert.deepEqual(boardTask.dependencies, t.dependencies)
  }
  const members = views.members.members
  assert.equal(members.length, 2, '2 members theo executor')
  const dsh = members.find((m) => m.id === 'dsh-agent-loop')
  const dispatcher = members.find((m) => m.id === 'axio-dispatcher')
  assert.equal(dsh.ownershipCount, 1)
  assert.equal(dispatcher.ownershipCount, 1)
  assert.equal(dsh.attempts.dispatchCount, 2, 'B: 2 dispatched (crash + repair)')
  assert.equal(dsh.attempts.spawnCount, 2)
  assert.deepEqual(dispatcher.capabilities, ['single-file', 'multi-file', 'dag', 'independent-verify', 'review', 'fs-write', 'fs-read', 'tool-loop', 'budget-session'], 'capabilities từ catalog EXECUTORS (một nguồn)')
  assert.equal(dispatcher.usage.usedTokens, 1600)
  assert.equal(dispatcher.usage.tokensUnknown, false)
  assert.equal(dsh.usage.tokensUnknown, true)
  assert.equal(dispatcher.health.state, 'ok')
  assert.equal(dsh.health.state, 'ok')
})

test('V2 — Replay: TRƯỚC/SAU crash và recovery đúng; @head == live; không nhìn thấy event sau seq (acceptance 3)', () => {
  const events = syntheticEvents()
  const { live, replay } = buildOrchestrationViewsWithReplay(events, { uptoSeq: BEFORE_CRASH_SEQ })

  // TRƯỚC crash (seq = interrupted - 1): B đang running, chưa interrupted, chưa review.
  assert.equal(replay.projection.eventSeq, BEFORE_CRASH_SEQ, 'projection replay dừng đúng seq')
  const bBefore = replay.views.board.goals[0].tasks.find((t) => t.name === 'note')
  assert.equal(bBefore.status, 'running')
  assert.equal(bBefore.recovery.interruptedCount, 0)
  assert.equal(bBefore.review.verdict, null, 'chưa có review tại seq trước crash')
  assert.equal(bBefore.detail.reviews.length, 0)
  assert.equal(bBefore.attempts.dispatchCount, 1)
  assert.equal(replay.views.graph.counts.byKind.recovery ?? 0, 0, 'chưa có recovery edge trước crash')
  assert.equal(replay.views.agents.exchanges.filter((x) => x.kind === 'recovery' || x.kind === 'reconcile').length, 0)

  // SAU recovery (head): interrupted ×1, review APPROVED, goal verified.
  const head = events[events.length - 1].seq
  const after = replayProjection(events, head)
  const bAfter = buildOrchestrationViews(after, eventsUpto(events, head)).board.goals[0].tasks.find((t) => t.name === 'note')
  assert.equal(bAfter.status, 'done')
  assert.equal(bAfter.recovery.interruptedCount, 1)
  assert.equal(bAfter.recovery.recoveringCount, 2, '2 lần recovering: crash + repair')
  assert.equal(bAfter.review.verdict, 'approved')
  assert.equal(bAfter.review.repairCount, 1)
  assert.equal(bAfter.detail.reviews.length, 2, 'review history đầy đủ trong detail (từ events)')

  // replay @ head == live (cùng builder, cùng events).
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const liveViews = buildOrchestrationViews(projection, events)
  const replayHeadViews = buildOrchestrationViews(after, eventsUpto(events, head))
  assert.deepEqual(replayHeadViews.board.summary, liveViews.board.summary)
  assert.deepEqual(replayHeadViews.graph.nodes.map((n) => [n.id, n.status]), liveViews.graph.nodes.map((n) => [n.id, n.status]))
  void live
})

test('V2b — giữa recovery: seq sau interrupted → interruptedCount=1 nhưng review chưa approved', () => {
  const events = syntheticEvents()
  const mid = replayProjection(events, CRASH_SEQ + 1) // ngay sau interrupted (seq 14 = recovering)
  const b = buildOrchestrationViews(mid, eventsUpto(events, CRASH_SEQ + 1)).board.goals[0].tasks.find((t) => t.name === 'note')
  assert.equal(b.status, 'recovering')
  assert.equal(b.recovery.interruptedCount, 1)
  assert.equal(b.review.verdict, null)
})

test('graph dependencies resolve inside the owning goal', () => {
  const graph = buildGraphView({
    goals: [{ goalId: 'a' }, { goalId: 'b' }],
    tasks: [
      { goalId: 'a', taskId: 'a-prepare', name: 'prepare' },
      { goalId: 'a', taskId: 'a-write', name: 'write', dependencies: ['prepare'] },
      { goalId: 'b', taskId: 'b-prepare', name: 'prepare' },
    ],
  }, [{ type: 'axio.route.decided', goalId: 'a', taskId: 'a-write', seq: 1, payload: { chosen: 'dsh' } }])
  assert.equal(graph.edges.find(edge => edge.kind === 'dependency').from, 'worker:a-prepare')
  assert.equal(graph.nodes.find(node => node.id === 'worker:a-write').row, 3)
  assert.ok(graph.edges.some(edge => edge.from === 'goal:a' && edge.to === 'planner:a'))
})

test('V3 — Graph: node types + edge kinds đúng từ events; dependency resolve theo name; recovery edge', () => {
  const events = syntheticEvents()
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const graph = buildOrchestrationViews(projection, events).graph
  const types = new Set(graph.nodes.map((n) => n.type))
  for (const t of ['goal', 'planner', 'worker', 'reviewer', 'artifact']) assert.equal(types.has(t), true, `node ${t} tồn tại`)
  const kinds = graph.counts.byKind
  assert.ok(kinds.delegation >= 2, `delegation có (${kinds.delegation})`)
  assert.equal(kinds.dependency, 1, 'dependency B←A')
  assert.equal(kinds.review, 2, '2 review events')
  assert.ok(kinds.recovery >= 2, `recovery (repair + re-dispatch) có (${kinds.recovery})`)
  const dep = graph.edges.find((e) => e.kind === 'dependency')
  assert.equal(dep.from, `worker:axio-goal-test-brief`, 'dependency edge resolve name→taskId')
  assert.equal(dep.to, `worker:axio-goal-test-note`)
  const rep = graph.edges.find((e) => e.kind === 'recovery' && e.id.startsWith('rep:'))
  assert.ok(rep, 'recovery edge reviewer→worker từ repair event')
  assert.equal(rep.from, 'reviewer:axio-goal-test:deterministic-diff-v1')
  const crashRec = graph.edges.filter((e) => e.kind === 'recovery' && e.id.startsWith('rec:') && e.to === `worker:axio-goal-test-note`)
  assert.ok(crashRec.length >= 3, `crash recovery edges từ planner/engine (interrupted + recovering×2) (${crashRec.length})`)
  assert.ok(crashRec.every((e) => e.from === 'planner:axio-goal-test'), 'crash recovery đi qua planner (engine) node')
  // mọi node/edge đều có seq truy vết (replay-friendly) trừ node unknown dep.
  for (const e of graph.edges.filter((x) => x.kind !== 'dependency' || !x.unresolved)) assert.ok(Number.isFinite(e.seq), `edge ${e.id} có seq`)
})

test('V4 — Task detail từ events: verify results + review history + artifact diff (có/không diffText)', () => {
  const events = syntheticEvents()
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const views = buildOrchestrationViews(projection, events)
  const b = views.board.goals[0].tasks.find((t) => t.name === 'note')
  assert.equal(b.detail.verify.source, 'bridge-node')
  assert.equal(b.detail.verify.passed, true)
  assert.equal(b.detail.verify.results.length, 1)
  assert.equal(b.detail.reviews.length, 2)
  assert.equal(b.detail.reviews[0].verdict, 'rejected')
  assert.equal(b.detail.repairs.length, 1)
  assert.equal(b.detail.repairs[0].bounded, true)
  assert.equal(b.detail.artifact.files.length, 1)
  assert.equal(b.detail.artifact.files[0].diffText, 'diff --git a/note.md +noi dung dung', 'diffText từ event (GATE 3)')
  assert.equal(b.detail.sideEffects.length, 1)
  assert.equal(b.detail.sideEffects[0].state, 'acked')
  assert.equal(b.detail.transitions.length >= 6, true, 'timeline transitions từ events')
  assert.equal(b.detail.dispatched.length, 2)
  assert.deepEqual(b.detail.dispatched.map((d) => d.attempt), [1, 2])
  // Task A: diffText Hub cũng vào event
  const a = views.board.goals[0].tasks.find((t) => t.name === 'brief')
  assert.equal(a.detail.artifact.files[0].diffText, 'diff --git a/brief-1.md +ke hoach')
})

test('V5/V7 — events thiếu diffText/metadata ⇒ UNKNOWN (không suy diễn); replay trước capture ⇒ UNKNOWN', () => {
  const events = syntheticEvents()
  // Diff event ĐẦU của B (seq 18) KHÔNG mang diffText — replay tại seq đó ⇒ detail UNKNOWN diffText.
  const p18 = replayProjection(events, 18)
  const v18 = buildOrchestrationViews(p18, eventsUpto(events, 18))
  const b18 = v18.board.goals[0].tasks.find((t) => t.name === 'note')
  assert.equal(b18.detail.artifact.files[0].diffSource, 'git diff --no-index')
  assert.equal(b18.detail.artifact.files[0].diffText, null, 'event cũ không mang diffText ⇒ null (UI hiển thị UNKNOWN)')
  // Member UNKNOWN: executor lạ → id 'unknown', capabilities UNKNOWN, model luôn UNKNOWN.
  const odd = [...events, { seq: 999, at: 't', type: 'axio.task.planned', goalId: 'g2', taskId: 't2', payload: { taskId: 't2', name: 'odd', executor: null, dependencies: [] } }]
  const pOdd = buildOrchestrationProjection(odd, { generatedAt: 'X' })
  const mOdd = buildOrchestrationViews(pOdd, odd).members.members.find((m) => m.id === 'unknown')
  assert.equal(mOdd.model, UNKNOWN)
  assert.equal(mOdd.capabilities, null)
  assert.equal(mOdd.app, null)
  assert.equal(mOdd.health.state, 'idle')
})

test('V6 — Shared Agent Board: CHỈ exchange từ events (review/repair/recovery/reconcile/verdict), không bịa', () => {
  const events = syntheticEvents()
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const views = buildOrchestrationViews(projection, events)
  const xs = views.agents.exchanges
  const kinds = new Set(xs.map((x) => x.kind))
  assert.deepEqual([...kinds].sort(), ['reconcile', 'recovery', 'repair', 'review', 'verdict'])
  const reject = xs.find((x) => x.kind === 'review' && x.verdict === 'rejected')
  assert.equal(reject.from, 'reviewer:deterministic-diff-v1')
  assert.equal(reject.to, 'axio-goal-test-note')
  assert.ok(reject.summary.includes('verify-evidence-invalid'))
  const repair = xs.find((x) => x.kind === 'repair')
  assert.ok(repair.summary.includes('1/1'))
  const verdict = xs.find((x) => x.kind === 'verdict')
  assert.equal(verdict.to, 'caller')
  assert.equal(verdict.verdict, 'verified')
  // KHÔNG có exchange nào ngoài các event type đã liệt kê (đếm tổng khớp event source).
  const expectedCount = events.filter((e) => ['axio.task.review', 'axio.task.repair', 'axio.task.interrupted', 'axio.task.recovering', 'axio.task.reconciled', 'axio.verdict.issued'].includes(e.type)).length
  assert.equal(xs.length, expectedCount, 'mỗi event exchange đúng 1 row — không thêm không bớt')
})

test('V8 — Deterministic: dựng 2 lần ⇒ deep-equal; eventsUpto an toàn với rác', () => {
  const events = syntheticEvents()
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const v1 = buildOrchestrationViews(projection, events)
  const v2 = buildOrchestrationViews(projection, events)
  assert.deepEqual(v1, v2)
  assert.deepEqual(eventsUpto([null, 'rác', { seq: 2 }, { seq: 1 }], 1).length, 1)
  assert.deepEqual(eventsUpto(events, null).length, events.length)
  assert.deepEqual(eventsUpto(events, 'không-phải-số').length, events.length, 'seq NaN ⇒ nguyên danh sách (caller tự chặn trước)')
})

/* ==================== GATE 3.5 mục 9 — CENSUS (JEV-R-007) ==================== */

test('V9 (census) — card=goal, task trong card, member=nhóm executor: mọi đếm KHỚP nhau', () => {
  const events = syntheticEvents()
  const { live } = buildOrchestrationViewsWithReplay(events)
  const census = live.census
  assert.ok(census, 'views.census tồn tại (một nguồn — buildOrchestrationViews)')
  assert.equal(census.goals, 1)
  assert.equal(census.tasks, 2)
  assert.equal(census.boardCards, 1, 'board card = GOAL (không phải task)')
  assert.equal(census.members, 2, 'member = NHÓM EXECUTOR (axio-dispatcher + dsh)')
  assert.equal(census.tasksPerGoal[0].taskCount, 2)
  assert.equal(census.tasksPerGoal[0].taskIds.length, 2)
  const ownershipSum = census.memberOwnership.reduce((s, m) => s + m.taskCount, 0)
  assert.equal(ownershipSum, census.tasks, 'Σ ownership member == số task (không task biến mất)')
  assert.equal(census.tasksPerGoal.reduce((s, g) => s + g.taskCount, 0), census.tasks, 'Σ task mỗi goal == số task')
  assert.equal(census.reconcile.consistent, true)
  assert.ok(census.relationNote.includes('board card = goal'), 'relationNote ghi rõ quan hệ')
  assert.ok(census.relationNote.includes('2 native executors'))
})

test('V9b (census) — bỏ Hub subtask: hubSubtasks luôn null/empty với 2 executor native', () => {
  const events = syntheticEvents()
  const { live } = buildOrchestrationViewsWithReplay(events)
  const taskA = live.board.goals[0].tasks.find((t) => t.executor?.id === 'axio-dispatcher')
  assert.equal(taskA.hubSubtasks, null, 'không còn hub-orchestrator ⇒ hubSubtasks là null')
  assert.deepEqual(live.census.hubSubtasks, [])
})

test('V9c (census) — replay tại seq: census nhất quán với projection tại seq', () => {
  const events = syntheticEvents()
  const before = buildOrchestrationViewsWithReplay(events, { uptoSeq: BEFORE_CRASH_SEQ })
  const c = before.live.census
  // tasks đã planned từ đầu (planned events sớm) — census tại seq trước crash vẫn khớp
  assert.equal(c.reconcile.consistent, true)
  assert.equal(c.tasks, before.live.board.summary.tasks)
})

test('dispatcher evidence survives reconstruction and remains unavailable before its event', () => {
  const taskId = 'dispatcher-task'
  const identity = { model: 'test-model', provider: 'nvidia-nim', usedTokens: 42, turns: 2, toolCalls: 1, stoppedBy: 'completed', error: null }
  const events = [
    { seq: 1, type: 'axio.goal.accepted', goalId: 'g', payload: { text: 'Live goal', parts: ['Live task'] } },
    { seq: 2, type: 'axio.task.planned', taskId, goalId: 'g', payload: { taskId, executor: 'axio-dispatcher', name: 'Live task' } },
    { seq: 3, type: 'axio.task.budget.used', taskId, goalId: 'g', payload: { usedTokens: 42, tokensUnknown: false } },
    { seq: 4, type: 'axio.dispatcher.run', taskId, goalId: 'g', payload: identity },
  ]
  const projection = buildOrchestrationProjection(events)
  assert.deepEqual(projection.tasks[0].dispatcher, identity)
  const views = buildOrchestrationViews(projection, events)
  assert.deepEqual(views.board.goals.flatMap((goal) => goal.tasks).find((task) => task.taskId === taskId)?.dispatcher, identity)
  assert.equal(views.members.members.find((member) => member.id === 'axio-dispatcher').model, 'test-model')
  const before = buildOrchestrationViewsWithReplay(events, { uptoSeq: 3 })
  assert.equal(before.replay.projection.tasks[0].dispatcher, null)
})

test('V9d (apps) — catalog + điều budget executor TỰ khai + system facts (một nguồn)', () => {
  const events = syntheticEvents()
  const G = 'axio-goal-test'
  const declared = {
    seq: events.length + 1, at: '2026-11-15T00:01:00Z', type: 'axio.task.budget.declared',
    goalId: G, taskId: `${G}-note`,
    payload: { tokenBudget: 12000, hardCap: false, usageSignal: false, runtimeEnforcement: 'BUDGET_ENFORCEMENT_UNSUPPORTED', source: 'dsh-agent-loop', reason: 'DSH passes the budget down but cannot stop mid-run' },
  }
  const all = [...events, declared]
  const projection = buildOrchestrationProjection(all, { generatedAt: 'X' })
  const views = buildOrchestrationViews(projection, all)
  const apps = views.apps
  assert.equal(apps.executors.length, 8, 'catalog đóng: dsh + axio-dispatcher + axio-core + 5 BYOA CLI adapters (Pha 2)')
  const axioCore = apps.executors.find((e) => e.id === 'axio-core')
  assert.equal(typeof axioCore.id, 'string')
  assert.equal(axioCore.ownershipCount, 0, 'chưa task nào chạy axio-core ⇒ ownership 0')
  const dsh = apps.executors.find((e) => e.id === 'dsh-agent-loop')
  const dispatcher = apps.executors.find((e) => e.id === 'axio-dispatcher')
  assert.equal(dsh.declared.runtimeEnforcement, 'BUDGET_ENFORCEMENT_UNSUPPORTED', 'điều executor khai — passthrough, không nâng cấp')
  assert.equal(dsh.declared.hardCap, false)
  assert.equal(dsh.ownershipCount, 1)
  assert.equal(dispatcher.declared, null, 'executor chưa từng khai trong journal ⇒ UNKNOWN, không suy')
  assert.equal(dispatcher.ownershipCount, 1)
  assert.equal(apps.system.eventCount, all.length)
  assert.equal(apps.system.headSeq, all[all.length - 1].seq)
  assert.equal(apps.system.goals, projection.goals.length)
  assert.equal(apps.system.tasks, projection.tasks.length)
  assert.equal(apps.system.dispatchPauseCount, 0)
  assert.equal(apps.system.budgetDeclarations, 1)
  // Deterministic: dựng 2 lần ⇒ deep-equal
  assert.deepEqual(buildOrchestrationViews(buildOrchestrationProjection(all, { generatedAt: 'X' }), all).apps, apps)
  // Replay TRƯỚC event khai budget ⇒ declared UNKNOWN (view không nhìn thấy sau seq)
  const { replay } = buildOrchestrationViewsWithReplay(all, { uptoSeq: events.length })
  const dshBefore = replay.views.apps.executors.find((e) => e.id === 'dsh-agent-loop')
  assert.equal(dshBefore.declared, null, 'replay tại seq trước declared ⇒ UNKNOWN')
  assert.equal(replay.views.apps.system.budgetDeclarations, 0)
})

// Regression (UI bug B1): task có executor dạng object {id: null, identity} —
// executor key PHẢI là string; nếu key là object thì client render object làm
// React child (React error #31) trong sidebar.footer.action.
test('B1 regression - executor group key luôn là string, không bao giờ là object {id, identity}', () => {
  const projection = {
    generatedAt: 'X',
    eventSeq: 1,
    goals: [{ goalId: 'g1', tasks: ['t1', 't2', 't3'] }],
    tasks: [
      { taskId: 't1', goalId: 'g1', status: 'blocked', executor: { id: null, identity: { kind: 'dsh', pid: 1 } } },
      { taskId: 't2', goalId: 'g1', status: 'running', executor: { id: 'axio-dispatcher', identity: { kind: 'dispatcher', runId: 'r1' } } },
      { taskId: 't3', goalId: 'g1', status: 'done', executor: 'dsh-agent-loop' },
      { taskId: 't4', goalId: 'g1', status: 'done', executor: { id: '   ', identity: null } },
      { taskId: 't5', goalId: 'g1', status: 'done', executor: '  ' },
    ],
  }
  const events = [{ seq: 1, at: 'X', type: 'axio.task.blocked', goalId: 'g1', taskId: 't1', payload: {} }]

  const apps = buildAppsView(projection, events)
  for (const e of apps.executors) {
    assert.equal(typeof e.id, 'string', `apps.executors id phải là string, nhận được: ${JSON.stringify(e.id)}`)
  }
  assert.ok(apps.executors.some((e) => e.id === 'unknown'), 'task executor {id:null} gom vào nhóm unknown')
  assert.ok(apps.executors.some((e) => e.id === 'axio-dispatcher'))
  assert.ok(apps.executors.some((e) => e.id === 'dsh-agent-loop'))

  const census = buildCensusView(projection, events)
  for (const m of census.memberOwnership) {
    assert.equal(typeof m.executorId, 'string', `census memberOwnership executorId phải là string, nhận được: ${JSON.stringify(m.executorId)}`)
  }
  assert.deepEqual(
    [...census.memberOwnership].map((m) => m.executorId).sort(),
    ['axio-dispatcher', 'dsh-agent-loop', 'unknown'],
  )
})
