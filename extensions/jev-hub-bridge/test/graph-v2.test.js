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
import path from 'node:path'
import { buildGraphV2 } from '../src/orchestration-views.js'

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
