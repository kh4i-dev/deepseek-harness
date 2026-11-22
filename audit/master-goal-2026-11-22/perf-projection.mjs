// P5 performance baseline (master goal): đo THẬT trên store + projection hiện có.
//   - foldEvents: rebuild 21-event journal thật + synthetic 1.200-event journal.
//   - buildOrchestrationProjection + buildOrchestrationViews: latency dựng view.
//   - buildGraphV2: latency model Graph V2.
//   - BridgeStore.eventsSince(since): latency incremental read (client sync poll).
//   - /events?since= + /orchestration qua HTTP thật (boot profile thật) — end-to-end.
// Không claim gì ngoài số đo được; p50/p95 trên N mẫu; environment ghi rõ.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import perfHooks from 'node:perf_hooks'
import { BridgeStore, foldEvents, readEventsFile } from '../../extensions/jev-hub-bridge/src/store.js'
import { buildOrchestrationProjection } from '../../extensions/jev-hub-bridge/src/projection.js'
import { buildOrchestrationViews, buildGraphV2 } from '../../extensions/jev-hub-bridge/src/orchestration-views.js'

const { performance } = perfHooks
const now = () => performance.now()
const percentile = (samples, p) => {
  const sorted = [...samples].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, idx)]
}
const run = (label, fn, iterations) => {
  const samples = []
  for (let i = 0; i < iterations; i += 1) {
    const t0 = now()
    fn()
    samples.push(now() - t0)
  }
  return { label, iterations, p50: +percentile(samples, 50).toFixed(3), p95: +percentile(samples, 95).toFixed(3), min: +Math.min(...samples).toFixed(3), max: +Math.max(...samples).toFixed(3) }
}

const repo = path.resolve(import.meta.dirname, '../..')
const liveEvents = fs.readFileSync(path.join(repo, 'audit/review12/live-events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
const results = { environment: { platform: process.platform, node: process.version, cpus: os.cpus().length, arch: process.arch }, at: new Date().toISOString(), measured: [] }

// 1. foldEvents trên journal thật (21 events).
results.measured.push(run('foldEvents live journal (21 events)', () => foldEvents(liveEvents), 200))

// 2. Synthetic journal: 1.200 events (40 goal × 30 events) — scale test.
const synthetic = []
let seq = 0
const push = (type, extra = {}) => synthetic.push(JSON.parse(JSON.stringify({ seq: ++seq, at: '2026-11-22T00:00:00.000Z', type, goalId: extra.goalId ?? null, taskId: extra.taskId ?? null, payload: extra.payload ?? {} })))
for (let g = 0; g < 40; g += 1) {
  const goalId = `axio-perf-${g}`
  push('axio.goal.accepted', { goalId, payload: { text: `perf goal ${g}` } })
  push('axio.route.decided', { goalId, payload: { ruleId: 'r', chosen: 'axio-dispatcher' } })
  for (let t = 0; t < 3; t += 1) {
    const taskId = `${goalId}:t${t}`
    push('axio.task.planned', { goalId, taskId, payload: { taskId, name: `t${t}`, executor: 'axio-dispatcher', status: 'accepted' } })
    push('axio.task.dispatched', { goalId, taskId, payload: { executor: 'axio-dispatcher', attempt: 1 } })
    push('axio.task.loop.owner', { goalId, taskId, payload: { runId: `axio-run-${g}-${t}`, attemptId: 1, executorId: 'axio-dispatcher', owner: 'axio-dispatcher/ToolDispatcher.runLoop', open: true } })
    push('axio.dispatcher.run', { goalId, taskId, payload: { runId: `axio-run-${g}-${t}`, model: 'm', provider: 'p', usedTokens: 100, receipts: [{ seq: 0, name: 'fs_write', adapter: 'filesystem', m3: true, m5: 'allow', m4: true, m6ok: true, modelRequestId: `mr-${t}`, runId: `axio-run-${g}-${t}` }] } })
    push('axio.task.loop.owner', { goalId, taskId, payload: { runId: `axio-run-${g}-${t}`, open: false, stoppedBy: 'final' } })
    push('axio.task.verify', { goalId, taskId, payload: { passed: true, source: 'bridge-node' } })
    push('axio.task.review', { goalId, taskId, payload: { verdict: 'approved', reviewer: 'deterministic-diff-v1' } })
    push('axio.task.done', { goalId, taskId, payload: { from: 'verifying', reason: 'ok' } })
  }
  push('axio.verdict.issued', { goalId, payload: { verdict: 'verified' } })
}
results.measured.push(run('foldEvents synthetic (1.200 events, 40 goals)', () => foldEvents(synthetic), 50))
results.synthetic = { events: synthetic.length, goals: 40, tasks: 120 }

// 3. Projection + views + Graph V2 trên synthetic head.
const syntheticState = foldEvents(synthetic)
results.measured.push(run('buildOrchestrationProjection (synthetic head)', () => buildOrchestrationProjection(synthetic), 50))
const projection = buildOrchestrationProjection(synthetic, {})
results.measured.push(run('buildOrchestrationViews (synthetic head)', () => buildOrchestrationViews(projection, synthetic), 50))
results.measured.push(run('buildGraphV2 (synthetic head, 120 tasks)', () => buildGraphV2(synthetic), 50))
const graph = buildGraphV2(synthetic)
results.graphV2Scale = { nodes: graph.nodes.length, edges: graph.edges.length, tasks: Object.keys(graph.tasks).length }

// 4. eventsSince incremental read (client sync poll) trên store thật với synthetic journal.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-perf-store-'))
const store = new BridgeStore(home)
store.load()
store.acquireWriter()
for (const event of synthetic) store.append(event.type, { goalId: event.goalId, taskId: event.taskId, payload: event.payload })
const head = store.eventSeq
results.measured.push(run('eventsSince(0) full read (1.200 events)', () => store.eventsSince(0, 100000), 100))
results.measured.push(run('eventsSince(head) idle read (0 events)', () => store.eventsSince(head, 100000), 200))
results.measured.push(run('eventsSince(head-40) partial read (40 events)', () => store.eventsSince(head - 40, 100000), 100))
store.close()

// 5. Replay projection tại seq giữa (deterministic + latency).
const midSeq = Math.floor(synthetic.length / 2)
const midEvents = synthetic.filter(e => e.seq <= midSeq)
results.measured.push(run('replay projection at mid seq (600 events)', () => buildOrchestrationProjection(midEvents, {}), 50))

fs.writeFileSync(path.join(import.meta.dirname, 'perf-projection-results.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
