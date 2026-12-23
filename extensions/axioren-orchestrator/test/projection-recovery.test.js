// projection-recovery.test.js — GATE 1.5 mục 2: projection phục hồi được từ NGUỒN
// CANONICAL (events.jsonl): duplicate seq · out-of-order · restart giữa projection
// · XÓA state.json → rebuild hoàn toàn đủ để resume (không dispatch lại).
//
// QUYẾT ĐỊNH (GATE 1.5): state.json REBUILD ĐƯỢC HOÀN TOÀN cho mục đích resume.
// Những gì KHÔNG rebuild (runtime-only, mất không ảnh hưởng nghiệp vụ):
//   - task.lease (thuộc về instance cũ — instance mới tự cấp lease mới)
//   - task.dsh.outPath/errPath (đường log stdout/stderr của lần spawn cũ)
//   - state.instanceId / state.startedAt (định danh instance cũ)
// Mọi thứ còn lại (task spec/writes/sideEffects/verify/budget/hub ids/status chain/
// verdict/route decision) đều fold lại từ event.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, foldEvents, readEventsFile, sha256 } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { reviewTaskBDiff } from '../src/reviewer.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-rec-'))
}

/** Isolation OK cho engine test (GATE 2.1 P0: engine dựng như production). */
function okIsolation(home) {
  return isolationEvidence(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') }, scratchRoot: home, ensureDir: true }))
}

function dshMock() {
  return {
    calls: [], cliEntry: 'fake-cli',
    spawn({ prompt, cwd }) {
      this.calls.push({ prompt, cwd })
      return { pid: 400000 + this.calls.length, exitPromise: new Promise(() => {}), outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false, kill: () => true,
  }
}

function hubMock() {
  return {
    admitCalls: 0,
    async health() { return { project_root: 'C:\\tmp\\hub-work' } },
    async ensurePlanner() { return true },
    async admit({ idempotencyKey }) { this.admitCalls += 1; return { status: 202, taskId: `hubtask-${this.admitCalls}`, runId: 'run-1', state: 'queued' } },
    async admissionState() { return { state: 'running' } },
    async status() { return { approved: true, usage: { total: 555 } } },
  }
}

function makeEngine(home) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-rec-1'
  const dsh = dshMock()
  const hub = hubMock()
  const engine = new BridgeEngine({
    store, hubExecutor: hub, dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    isAlive: () => false,
    isolation: okIsolation(home),
    scratchRoot: home,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  return { store, engine, dsh, hub }
}

test('foldEvents: duplicate seq (cùng seq 2 lần) → áp đúng MỘT lần', () => {
  const events = [
    { seq: 1, at: 't1', type: 'axio.goal.accepted', goalId: 'g1', taskId: null, payload: { text: 'x' } },
    { seq: 2, at: 't2', type: 'axio.task.planned', goalId: 'g1', taskId: 'axio-g1:note', payload: { taskId: 'axio-g1:note', name: 'note', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g1:note', spec: { writes: [{ path: 'b.md', content: 'c' }] }, verifyChecks: [] } },
    // trùng seq 2 — dòng lặp lại (vd append bị replay): KHÔNG được nhân đôi task/side effect.
    { seq: 2, at: 't2', type: 'axio.task.planned', goalId: 'g1', taskId: 'axio-g1:note', payload: { taskId: 'axio-g1:note', name: 'note', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g1:note', spec: { writes: [{ path: 'b.md', content: 'c' }] }, verifyChecks: [] } },
    { seq: 3, at: 't3', type: 'axio.task.dispatched', goalId: 'g1', taskId: 'axio-g1:note', payload: { executor: 'dsh-agent-loop', pid: 1, attempt: 1 } },
    // trùng seq 3 — dispatched lặp: KHÔNG được cộng thêm spawnCount.
    { seq: 3, at: 't3', type: 'axio.task.dispatched', goalId: 'g1', taskId: 'axio-g1:note', payload: { executor: 'dsh-agent-loop', pid: 1, attempt: 1 } },
  ]
  const state = foldEvents(events)
  assert.equal(state.tasks.length, 1, 'task planned 2 lần (cùng seq) → 1 task')
  assert.equal(state.tasks[0].dsh.spawnCount, 1, 'dispatched lặp (cùng seq) → spawnCount = 1 (exactly-once read)')
  assert.equal(state.goals.length, 1)
  assert.equal(state.eventSeq, 3)
})

test('foldEvents: out-of-order (seq 5 tới trước 3) → fold theo seq, trạng thái cuối đúng', () => {
  const events = [
    { seq: 1, at: 't1', type: 'axio.goal.accepted', goalId: 'g2', taskId: null, payload: { text: 'x' } },
    { seq: 2, at: 't2', type: 'axio.task.planned', goalId: 'g2', taskId: 'axio-g2:note', payload: { taskId: 'axio-g2:note', name: 'note', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g2:note', spec: { writes: [{ path: 'b.md', content: 'c' }] }, verifyChecks: [] } },
    // FILE ghi seq 5 TRƯỚC seq 3 (out-of-order do replay từ hai nguồn):
    { seq: 5, at: 't5', type: 'axio.task.done', goalId: 'g2', taskId: 'axio-g2:note', payload: { from: 'verifying', reason: 'verify PASS' } },
    { seq: 3, at: 't3', type: 'axio.task.dispatched', goalId: 'g2', taskId: 'axio-g2:note', payload: { executor: 'dsh-agent-loop', pid: 7, attempt: 1 } },
    { seq: 4, at: 't4', type: 'axio.task.verifying', goalId: 'g2', taskId: 'axio-g2:note', payload: { from: 'running', reason: 'chay verify' } },
  ]
  const state = foldEvents(events)
  const task = state.tasks[0]
  assert.equal(task.status, 'done', 'fold theo seq: trạng thái cuối = done (không bị event trước đó ghi đè ngược)')
  assert.equal(task.dsh.pid, 7, 'dispatch (seq 3) vẫn được áp dù đến sau trong file')
  assert.equal(task.dsh.spawnCount, 1)
  assert.equal(state.eventSeq, 5)
})

test('restart giữa projection: events đủ để dựng lại trạng thái đang dở (interrupted + side effects)', async () => {
  const home = tmpHome()
  const { store, engine } = makeEngine(home)
  const goal = engine.acceptGoal({
    text: 'restart giua projection',
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { writes: [{ path: 'b.md', content: 'noi dung' }] } }],
  })
  const task = store.getTask(goal.tasks[0].taskId)
  engine.setTask(task, 'interrupted', 'crash co kiem soat (test)')

  const rebuilt = foldEvents(readEventsFile(store.eventsPath))
  const rtask = rebuilt.tasks.find((t) => t.taskId === task.taskId)
  assert.ok(rtask, 'rebuild thấy task')
  assert.equal(rtask.status, 'interrupted')
  assert.equal(rtask.executor, 'dsh-agent-loop')
  assert.equal(rtask.idempotencyKey, task.idempotencyKey)
  assert.deepEqual(rtask.spec.writes, task.spec.writes, 'spec.writes (kể cả content) rebuild đủ từ event planned')
  assert.equal(rtask.sideEffects.length, 1)
  assert.equal(rtask.sideEffects[0].expectedSha256, sha256('noi dung'), 'expectedSha256 rebuild khớp')
  assert.equal(rtask.dsh.spawnCount, 1, 'spawn count rebuild từ dispatched')
  assert.equal(rtask.attempts, 1)
  assert.equal(rebuilt.goals[0].text, 'restart giua projection')
  assert.equal(rebuilt.eventSeq, store.eventSeq)
})

test('XÓA state.json → load() rebuild từ events.jsonl + engine resume KHÔNG dispatch lại', async () => {
  const home = tmpHome()
  const content = 'noi dung da ghi'
  // Worker đã ghi file, bridge chết trước khi ack — sự thật nằm trong events.jsonl + đĩa.
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'b.md'), content, 'utf8')

  const { store, engine, dsh } = makeEngine(home)
  const goal = engine.acceptGoal({
    text: 'mat state.json',
    // GATE 2.1 (P1): verify check khai rõ — reviewer yêu cầu verify evidence hợp lệ.
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { writes: [{ path: 'b.md', content }], verifyChecks: [{ type: 'file-exists', path: 'b.md' }] } }],
  })
  const oldTask = store.getTask(goal.tasks[0].taskId)
  const oldEventSeq = store.eventSeq
  const oldEvents = readEventsFile(store.eventsPath).length

  // XÓA state.json — crash thật giữa chừng.
  fs.rmSync(store.statePath)
  assert.equal(fs.existsSync(store.statePath), false)

  // Instance MỚI load lại từ nguồn canonical.
  const store2 = new BridgeStore(home)
  const state2 = store2.load()
  assert.ok(fs.existsSync(store2.statePath), 'state.json được ghi lại từ rebuild')
  assert.equal(state2.eventSeq, oldEventSeq, 'eventSeq khôi phục đúng — reconnect since=<seq> không mất event')
  assert.equal(readEventsFile(store2.eventsPath).length, oldEvents, 'events.jsonl nguyên vẹn (không bị ghi đè)')
  const task2 = store2.getTask(oldTask.taskId)
  assert.ok(task2, 'task khôi phục từ events')
  assert.equal(task2.status, 'running', 'trạng thái tại thời điểm mất = running (chưa kịp interrupted)')
  assert.equal(task2.sideEffects[0].expectedSha256, sha256(content))

  // Runtime-only fields KHÔNG rebuild — ghi rõ: lease + log paths là của instance cũ.
  assert.equal(task2.lease, null, 'lease = runtime-only (instance mới tự cấp)')

  // Engine MỚI resume: reconcile từ đĩa → verify → done, KHÔNG spawn lại (không double-write).
  const dsh2 = dshMock()
  const hub2 = hubMock()
  const engine2 = new BridgeEngine({
    store: store2, hubExecutor: hub2, dshExecutor: dsh2,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    isAlive: () => false,
    isolation: okIsolation(home),
    scratchRoot: home,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  await engine2.reconcileDsh(task2, 'reconcile-on-boot (state.json da mat, rebuild tu events)')
  await new Promise((r) => setTimeout(r, 20))

  assert.equal(dsh2.calls.length, 0, 'KHÔNG spawn lại — write đã chứng minh trên đĩa')
  assert.equal(task2.status, 'done')
  assert.equal(task2.verdict, 'verified')
  assert.equal(task2.sideEffects[0].acknowledgedAt != null, true)
  assert.equal(fs.readFileSync(path.join(home, 'dsh-work', 'b.md'), 'utf8'), content, 'file trên đĩa nguyên vẹn — đúng 1 lần ghi từ đầu đến cuối')
})

test('REBUILD không đủ khi chưa có event planned (task tạo trước bản hardening) — ghi rõ giới hạn', () => {
  // Events CŨ (trước khi engine phát axio.task.planned) chỉ có goal.accepted:
  // rebuild cho thấy task KHÔNG dựng lại được → đây là giới hạn đã biết, dữ liệu cũ
  // phải dựa state.json còn sống; state.json mất + events cũ ⇒ task mất (fail-closed
  // ở tầng xử lý: goal vẫn rebuild, task thiếu phải đối chiếu Hub event store).
  const events = [
    { seq: 1, at: 't1', type: 'axio.goal.accepted', goalId: 'g9', taskId: null, payload: { text: 'cu' } },
    { seq: 2, at: 't2', type: 'axio.task.accepted', goalId: 'g9', taskId: 'axio-g9:note', payload: { executor: 'dsh-agent-loop', kind: 'single-file-write' } },
  ]
  const state = foldEvents(events)
  assert.equal(state.goals.length, 1, 'goal vẫn rebuild được')
  assert.equal(state.tasks.length, 0, 'task KHÔNG rebuild được nếu thiếu event planned (giới hạn đã ghi)')
})

test('a replanned write rebuilt from events alone still needs its resolved gate and its own dispatch', () => {
  const merged = 'merged'
  const oldSha = sha256('old')
  const newSha = sha256(merged)
  const gate = { gateId: 'gate-t', type: 'answer_conflict' }
  const replanned = { gateId: 'gate-t', dispatchId: 'd1', path: 'a.txt', supersedesPlannedSha: oldSha, newPlannedSha: newSha, mergedContent: merged }
  const review = (payloads) => {
    const events = [
      ['axio.goal.admitted', { goal: { goalId: 'g', tasks: ['t'] }, tasks: [{ taskId: 't', goalId: 'g', status: 'accepted', spec: { writes: [{ path: 'a.txt', content: 'old' }] }, sideEffects: [{ writeId: 'w', path: 'a.txt', expectedSha256: oldSha }] }] }],
      ...payloads,
    ].map(([type, payload], i) => ({ seq: i + 1, at: '2026-12-19T00:00:00.000Z', type, goalId: 'g', taskId: 't', payload }))
    const [task] = foldEvents(events).tasks
    // A later attempt first wrote something else, then repaired the file to the merged content.
    task.sideEffects[0].reconcileState = 'ambiguous'
    return reviewTaskBDiff({
      task,
      spec: task.spec,
      verify: { passed: true, source: 'bridge-node', results: [{ ok: true }] },
      artifact: { workspace: { complete: true, outOfScope: [] }, files: [{ path: 'a.txt', diskSha256: newSha, diff: { source: 'git diff --no-index', text: '+merged' } }] },
    })
  }
  const open = ['team/gate', { ...gate, paths: ['a.txt'], status: 'open' }]
  const resolved = ['team/gate', { ...gate, status: 'resolved', resolution: 'merge' }]
  const replan = ['axio.task.side_effect.replanned', replanned]

  assert.deepEqual(review([open, resolved, replan]).blockers, [])
  assert.equal(review([open, replan]).verdict, 'rejected', 'the gate is still open')
  assert.equal(review([open, resolved, ['axio.task.side_effect.replanned', { ...replanned, gateId: 'gate-other' }]]).verdict, 'rejected', 'another gate authorized it')
})
