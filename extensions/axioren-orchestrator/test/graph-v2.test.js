// graph-v2.test.js — P2 (master goal): buildGraphV2 two-level orchestration
// graph, dựng THUẦN từ canonical events. Fixture = journal LIVE NIM thật
// (audit/review12/live-events.jsonl — goal VERIFIED với dispatcher receipts).
//   C04 — deterministic: cùng events ⇒ cùng model (×2, bất kể thứ tự input).
//   C06 — không node/edge giả: mọi node map về event thật; không node planner
//         khi không có route.decided; executors chỉ từ dispatched.
//   Replay — uptoSeq=N cho tập con đúng (node chỉ từ events ≤N).

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildGraphV2 } from '../src/orchestration-views.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'

const fixturePath = path.resolve(import.meta.dirname, '../../../audit/review12/live-events.jsonl')
const liveEvents = fs.existsSync(fixturePath)
  ? fs.readFileSync(fixturePath, 'utf8').trim().split('\n').map(JSON.parse)
  : null

test('C04/C06 — Graph V2 trên journal LIVE thật: đủ node từ events, deterministic, không node giả', () => {
  if (!liveEvents) { console.log('skip: fixture live-events.jsonl không tồn tại'); return }
  const a = buildGraphV2(liveEvents)
  const b = buildGraphV2([...liveEvents].reverse())
  assert.deepEqual(a, b, 'cùng events ⇒ cùng model bất kể thứ tự input (deterministic)')

  const kinds = Object.fromEntries(a.nodes.map((n) => [n.kind, n]))
  assert.equal(kinds.goal?.kind, 'goal')
  assert.equal(kinds.router?.kind, 'router', 'route.decided thật ⇒ node router')
  assert.equal(kinds.executor?.executorId, 'axio-dispatcher', 'executor node từ dispatched thật')
  assert.equal(kinds.verify?.kind, 'verify')
  assert.equal(kinds.review?.kind, 'review')
  assert.equal(kinds.verdict?.verdict, 'verified')

  // C06: mọi node đều truy được về event thật (goal/route/dispatched/verify/review/verdict).
  const seqs = new Set(liveEvents.map((e) => e.seq))
  for (const node of a.nodes) assert.ok(seqs.has(node.seq), `node ${node.id} phải gắn với event thật (seq ${node.seq})`)

  // Level 2 — execution detail: model/tool từ dispatcher.run receipts thật.
  const taskIds = Object.keys(a.tasks)
  assert.equal(taskIds.length, 1)
  const detail = a.tasks[taskIds[0]]
  assert.equal(detail.executorId, 'axio-dispatcher')
  assert.equal(detail.model, 'z-ai/glm-5.3-flash')
  assert.equal(detail.provider, 'nvidia-nim')
  assert.equal(typeof detail.usage, 'number')
  assert.ok(detail.usage > 0, 'usage thật từ provider')
  assert.equal(detail.toolCallsTotal >= 1, true, 'model đã gọi tool thật')
  assert.equal(detail.toolCalls[0].validated, true)
  assert.equal(detail.toolCalls[0].permitted, 'allow')
  assert.equal(detail.toolCalls[0].executed, true)
  assert.equal(detail.toolCallsBounded, false)
  // Edges nối các stage thật: goal→router→executor→verify→review→verdict.
  const kindsInEdges = new Set(a.edges.map((e) => e.kind))
  for (const kind of ['delegation', 'assignment', 'verification', 'review', 'verdict']) assert.ok(kindsInEdges.has(kind), `edge kind ${kind} phải có`)
})

test('C04 — replay uptoSeq=N: node/edge chỉ phản ánh events ≤N (tập con đúng của live)', () => {
  if (!liveEvents) { console.log('skip: fixture live-events.jsonl không tồn tại'); return }
  const full = buildGraphV2(liveEvents)
  const beforeVerifySeq = full.tasks[Object.keys(full.tasks)[0]].seqs.verify
  const partial = buildGraphV2(liveEvents, { uptoSeq: beforeVerifySeq - 1 })
  assert.equal(partial.nodes.some((n) => n.kind === 'verify'), false, 'chưa tới verify ⇒ không node verify')
  assert.equal(partial.nodes.some((n) => n.kind === 'verdict'), false, 'chưa tới verdict ⇒ không node verdict')
  assert.ok(partial.nodes.length < full.nodes.length, 'replay là tập con')
  // Tại seq = head ⇒ giống live.
  const atHead = buildGraphV2(liveEvents, { uptoSeq: liveEvents.at(-1).seq })
  assert.deepEqual(atHead, full)
})

test('C06 — journal không có route.decided ⇒ KHÔNG node router giả; node chỉ từ events', () => {
  const minimal = [
    { seq: 1, at: '2026-11-22T00:00:00Z', type: 'axio.goal.accepted', goalId: 'g-x', payload: { text: 'minimal' } },
    { seq: 2, at: '2026-11-22T00:00:01Z', type: 'axio.verdict.issued', goalId: 'g-x', payload: { verdict: 'verified' } },
  ]
  const g = buildGraphV2(minimal)
  assert.equal(g.nodes.some((n) => n.kind === 'router'), false, 'không có route.decided ⇒ không node router')
  assert.equal(g.nodes.some((n) => n.kind === 'goal'), true)
  assert.equal(g.nodes.some((n) => n.kind === 'verdict'), true)
  assert.deepEqual(g.tasks, {}, 'không dispatched ⇒ không task detail giả')
})

test('Scenario B — multi-task 3 phần với dependencies thật: thứ tự chạy đúng, Graph V2 gộp executor đúng (C02/C08)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-scenario-b-'))
  const store = new BridgeStore(root)
  store.load()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  fs.mkdirSync(dirs.dshWork, { recursive: true })
  // callModel theo turn-parity: task chạy TUẦN TỰ theo dependencies (a→b→c),
  // mỗi task đúng 2 lượt model (fs_write rồi final) — deterministic, 0 network.
  const files = ['a.md', 'b.md', 'c.md']
  let callIndex = 0
  const callModel = async () => {
    callIndex += 1
    const ordinal = Math.ceil(callIndex / 2) - 1
    const file = files[ordinal] ?? 'overflow.md'
    if (callIndex % 2 === 1) {
      return {
        httpStatus: 200, id: `m-${file}`,
        message: { content: null, tool_calls: [{ id: `call-${file}`, type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: file, content: `nội dung ${file.replace(/\.md$/, '')}` }) } }] },
        usage: { total_tokens: 10 }, elapsedMs: 2,
      }
    }
    return { httpStatus: 200, id: `m-final-${file}`, message: { content: `đã ghi ${file}` }, usage: { total_tokens: 5 }, elapsedMs: 2 }
  }
  const policy = resolvePolicyConfig({ env: {}, dirs, scratchRoot: root })
  const dispatcher = new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel })
  const engine = new BridgeEngine({
    store, hubExecutor: {}, dshExecutor: { cliEntry: 'stub', isAlive: () => false },
    dispatcherExecutor: dispatcher, dirs,
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root }, scratchRoot: root,
  })
  const part = (name, dependsOn) => ({
    name, kind: 'single-file-write', complexity: 'focused', dependsOn,
    spec: { description: `viết ${name}`, dispatcher: true, writes: [{ path: `${name}.md`, content: `nội dung ${name}` }], verifyChecks: [{ type: 'contains', path: `${name}.md`, text: `nội dung ${name}` }] },
  })
  const accepted = engine.acceptGoal({
    goalId: 'g-scenario-b', text: 'multi-task dependencies',
    parts: [part('a'), part('b', ['a']), part('c', ['a', 'b'])],
  })
  assert.equal(accepted.tasks.length, 3)
  for (let i = 0; i < 100 && engine.operations.size > 0; i += 1) await Promise.allSettled([...engine.operations])
  // Thứ tự chạy theo dependencies: a → b → c (done events theo seq).
  const doneSeqs = store.eventsSince(0, 100000).filter(e => e.type === 'axio.task.done').map(e => e.taskId)
  assert.deepEqual(doneSeqs, ['axio-g-scenario-b-a', 'axio-g-scenario-b-b', 'axio-g-scenario-b-c'], `thứ tự done: ${doneSeqs.join(', ')}`)
  for (const name of ['a', 'b', 'c']) {
    assert.equal(fs.readFileSync(path.join(dirs.dshWork, `${name}.md`), 'utf8'), `nội dung ${name}`)
    const task = store.state.tasks.find(t => t.name === name)
    assert.equal(task.status, 'done')
    assert.equal(task.verdict, 'verified')
  }
  assert.equal(store.state.goals[0].verdict, 'verified')

  // Graph V2: MỘT executor node gộp 3 task (C08 aggregation), 3 task detail,
  // mỗi tool call mang runId/modelRequestId thật (C02).
  const events = store.eventsSince(0, 100000)
  const graph = buildGraphV2(events)
  const executors = graph.nodes.filter(n => n.kind === 'executor')
  assert.equal(executors.length, 1)
  assert.equal(executors[0].taskIds.length, 3)
  assert.equal(Object.keys(graph.tasks).length, 3)
  for (const name of ['a', 'b', 'c']) {
    const detail = graph.tasks[`axio-g-scenario-b-${name}`]
    assert.equal(detail.status, 'done')
    assert.equal(detail.toolCalls.length, 1)
    assert.equal(detail.toolCalls[0].name, 'fs_write')
    assert.equal(detail.toolCalls[0].executed, true)
    assert.equal(detail.runId != null, true)
    assert.equal(graph.nodes.some(n => n.kind === 'verdict' && n.verdict === 'verified'), true)
  }
  // Edge assignment: 3 cạnh, mỗi cạnh gắn đúng taskId.
  const assignments = graph.edges.filter(e => e.kind === 'assignment')
  assert.equal(assignments.length, 3)
})

test('E03 — Graph V2 task detail mang sessionId (native) cho trace correlation khi loop-owner close có ghi', () => {
  // Journal chạy dsh thật: loop.owner close mang sessionId từ parseHeadless.
  const events = [
    { seq: 1, at: '2026-11-22T00:00:00Z', type: 'axio.goal.accepted', goalId: 'g-trace', payload: { text: 'trace probe' } },
    { seq: 2, at: '2026-11-22T00:00:01Z', type: 'axio.task.planned', goalId: 'g-trace', taskId: 'axio-g-trace:t', payload: { taskId: 'axio-g-trace:t', name: 't', executor: 'dsh-agent-loop', status: 'accepted' } },
    { seq: 3, at: '2026-11-22T00:00:02Z', type: 'axio.task.dispatched', goalId: 'g-trace', taskId: 'axio-g-trace:t', payload: { executor: 'dsh-agent-loop', attempt: 1 } },
    { seq: 4, at: '2026-11-22T00:00:03Z', type: 'axio.task.loop.owner', goalId: 'g-trace', taskId: 'axio-g-trace:t', payload: { runId: 'axio-run-t', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true } },
    { seq: 5, at: '2026-11-22T00:00:04Z', type: 'axio.task.loop.owner', goalId: 'g-trace', taskId: 'axio-g-trace:t', payload: { runId: 'axio-run-t', open: false, stoppedBy: 'final', sessionId: 'sess-native-42' } },
    { seq: 6, at: '2026-11-22T00:00:05Z', type: 'axio.task.done', goalId: 'g-trace', taskId: 'axio-g-trace:t', payload: { from: 'verifying', reason: 'ok' } },
  ]
  const graph = buildGraphV2(events)
  const detail = graph.tasks['axio-g-trace:t']
  assert.equal(detail.sessionId, 'sess-native-42', 'sessionId native vào task detail (E03 data plane)')
  // Dispatcher path (không có native session) ⇒ sessionId vắng mặt là trung thực.
  const graph2 = buildGraphV2(events.map(e => ({ ...e, payload: { ...e.payload, sessionId: undefined } })))
  const detail2 = graph2.tasks['axio-g-trace:t']
  assert.equal(detail2.sessionId ?? null, null, 'dispatcher path: sessionId UNKNOWN, không bịa')
})

test('C05 — recovery edges chỉ từ canonical events: interrupted/recovering/reconciled ⇒ recovery block + edge', () => {
  const events = [
    { seq: 1, at: '2026-11-22T00:00:00Z', type: 'axio.goal.accepted', goalId: 'g-rec', payload: { text: 'recovery probe' } },
    { seq: 2, at: '2026-11-22T00:00:01Z', type: 'axio.task.planned', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { taskId: 'axio-g-rec:rt', name: 'rt', executor: 'dsh-agent-loop', status: 'accepted' } },
    { seq: 3, at: '2026-11-22T00:00:02Z', type: 'axio.task.dispatched', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { executor: 'dsh-agent-loop', attempt: 1 } },
    { seq: 4, at: '2026-11-22T00:00:03Z', type: 'axio.task.interrupted', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { reason: 'worker exit code=1' } },
    { seq: 5, at: '2026-11-22T00:00:04Z', type: 'axio.task.recovering', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { reason: 'reconcile from disk' } },
    { seq: 6, at: '2026-11-22T00:00:05Z', type: 'axio.task.reconciled', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { writeId: 'w1', state: 'written' } },
    { seq: 7, at: '2026-11-22T00:00:06Z', type: 'axio.task.verifying', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { from: 'recovering' } },
    { seq: 8, at: '2026-11-22T00:00:07Z', type: 'axio.task.done', goalId: 'g-rec', taskId: 'axio-g-rec:rt', payload: { from: 'verifying', reason: 'resume by verify' } },
  ]
  const graph = buildGraphV2(events)
  const detail = graph.tasks['axio-g-rec:rt']
  assert.equal(detail.status, 'done')
  assert.equal(detail.recovery.interrupted, 1)
  assert.equal(detail.recovery.reconciled, 1)
  assert.equal(detail.recovery.lastReason, 'worker exit code=1')
  const recoveryEdges = graph.edges.filter(e => e.kind === 'recovery')
  assert.equal(recoveryEdges.length, 1, 'một recovery edge từ evidence thật')
  assert.equal(recoveryEdges[0].from, 'executor:dsh-agent-loop')
  assert.equal(recoveryEdges[0].taskId, 'axio-g-rec:rt')
  const execNode = graph.nodes.find(n => n.kind === 'executor')
  assert.equal(execNode.recoveryCount, 1)
  // Không recovery ⇒ không edge/block giả (C06).
  const clean = buildGraphV2(events.filter(e => !['axio.task.interrupted', 'axio.task.recovering', 'axio.task.reconciled'].includes(e.type)))
  assert.equal(clean.edges.some(e => e.kind === 'recovery'), false)
  assert.equal(clean.tasks['axio-g-rec:rt'].recovery ?? null, null)
})
