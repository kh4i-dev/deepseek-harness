// exactly-once.test.js — GATE 1.5 mục 1: exactly-once đo TRỰC TIẾP các đại lượng:
//   (a) dispatch count theo EVENT (axio.task.dispatched), không theo hệ quả gián tiếp;
//   (b) process spawn count theo MOCK EXECUTOR (process accounting) — 2 nguồn phải KHỚP;
//   (c) idempotency admission: Hub cùng idempotencyKey ⇒ CÙNG task, count=1;
//   (d) POST /goal trùng goalId ⇒ KHÔNG dispatch lại (chặn double-spawn ở cửa vào);
//   (e) independent write audit: 3 nguồn ĐỘC LẬP (events.jsonl · hash đĩa · log mock)
//       cùng khẳng định "ghi đúng MỘT lần, không spawn lại".
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, sha256, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-once-'))
}

/** Executor DSH giả = PROCESS ACCOUNTING: mỗi spawn ghi 1 dòng "mock log" (nguồn độc lập 3). */
function dshMock() {
  const logPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'axio-once-log-')), 'spawn-log.ndjson')
  return {
    calls: [],
    logPath,
    cliEntry: 'fake-cli',
    spawn({ prompt, cwd }) {
      this.calls.push({ prompt, cwd, at: new Date().toISOString() })
      fs.appendFileSync(this.logPath, `${JSON.stringify({ kind: 'spawn', n: this.calls.length, prompt: prompt.slice(0, 60) })}\n`)
      return { pid: 400000 + this.calls.length, exitPromise: new Promise(() => {}), outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false,
    kill: () => true,
  }
}

function hubMock() {
  const admissions = new Map() // idempotencyKey → taskId (Hub CHỦ admission theo key)
  return {
    admitLog: [],
    admitCalls: 0,
    async health() { return { project_root: 'C:\\tmp\\hub-work' } },
    async ensurePlanner() { return true },
    async admit({ idempotencyKey, title }) {
      this.admitCalls += 1
      if (admissions.has(idempotencyKey)) {
        // Hub thật: cùng key ⇒ 409 + trả lại CÙNG task (không tạo run thứ hai).
        return { status: 409, taskId: admissions.get(idempotencyKey), runId: 'run-1', state: 'running' }
      }
      const taskId = `hubtask-${admissions.size + 1}`
      admissions.set(idempotencyKey, taskId)
      this.admitLog.push({ idempotencyKey, taskId, title })
      return { status: 202, taskId, runId: 'run-1', state: 'queued' }
    },
    admissionCount(key) { return admissions.has(key) ? 1 : 0 },
    admissionTask(key) { return admissions.get(key) ?? null },
    async admissionState() { return { state: 'running' } },
    async status() { return { approved: true, usage: { total: 100 } } },
  }
}

function makeEngine(home) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-once-1'
  const dsh = dshMock()
  const hub = hubMock()
  const engine = new BridgeEngine({
    store, hubExecutor: hub, dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    isAlive: () => false,
    // GATE 2.1 P0: engine dựng như production — isolation resolve trước khi dispatch.
    isolation: isolationEvidence(resolveDshIsolation({
      env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
      scratchRoot: home, ensureDir: true,
    })),
    scratchRoot: home,
  })
  return { store, engine, dsh, hub }
}

const GOAL = {
  text: 'hardening exactly-once',
  parts: [
    { name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { description: 'PHU THUOC: dag 2 cap' } },
    { name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { writes: [{ path: 'axio-note.md', content: 'noi dung exactly-once' }] } },
  ],
}

test('(d) POST /goal trùng goalId: store 1 goal, dispatch count + spawn count KHÔNG tăng', async () => {
  const home = tmpHome()
  const { store, engine, dsh, hub } = makeEngine(home)

  const first = engine.acceptGoal({ ...GOAL, goalId: 'axio-goal-once-1' })
  await new Promise((r) => setTimeout(r, 30)) // dispatch async chạy xong
  const second = engine.acceptGoal({ ...GOAL, goalId: 'axio-goal-once-1' })

  assert.equal(second.duplicate, true, 'acceptGoal trùng goalId phải đánh dấu duplicate')
  assert.equal(store.state.goals.length, 1, 'store chỉ 1 goal')
  assert.equal(first.goal.goalId, second.goal.goalId)

  // ĐO TRỰC TIẾP dispatch count theo EVENT (mỗi task đúng 1 event dispatched đầu tiên).
  const events = readEventsFile(store.eventsPath)
  const dispatchedPerTask = {}
  for (const e of events) {
    if (e.type === 'axio.task.dispatched') dispatchedPerTask[e.taskId] = (dispatchedPerTask[e.taskId] ?? 0) + 1
  }
  // Task A (hub) có thể dispatch lần đầu; task B (dsh) 1 lần —KHÔNG task nào tăng vì goal trùng.
  const dispatchedAfterSecond = readEventsFile(store.eventsPath).filter((e) => e.type === 'axio.task.dispatched').length
  assert.equal(dispatchedAfterSecond, Object.keys(dispatchedPerTask).length, 'goal trùng KHÔNG phát thêm event dispatched mới')

  assert.equal(dsh.calls.length, 1, `Task B spawn ĐÚNG 1 process (nhận ${dsh.calls.length})`)
  assert.equal(dshMockAdmissionKey(events, 'axio:axio-goal-once-1:note'), null, 'task B không lên Hub')
  assert.equal(hub.admitLog.filter((a) => a.idempotencyKey === 'axio:axio-goal-once-1:brief').length, 1, 'Task A admission đúng 1 lần theo key')
})

function dshMockAdmissionKey(events, key) {
  const e = events.find((e) => e.type === 'axio.task.dispatched' && e.payload?.executor === 'hub-orchestrator' && e.taskId?.endsWith(':note'))
  return e ? key : null
}

test('(a+b) dispatch count (events) == spawn count (mock log) cho Task B qua cả retry path', async () => {
  const home = tmpHome()
  const { store, engine, dsh } = makeEngine(home)
  const goal = engine.acceptGoal({
    text: 'retry bounded',
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { writes: [{ path: 'b.md', content: 'x' }] } }],
  })
  const task = store.getTask(goal.tasks[0].taskId)
  assert.equal(task.executor, 'dsh-agent-loop')

  // Worker chết TRƯỚC khi write → retry có biên (maxAttempts=2 ⇒ spawn lần 2).
  task.dsh = { ...(task.dsh ?? {}), pid: 999999 }
  store.upsertTask(task)
  engine.setTask(task, 'interrupted', 'worker mat (test)')
  await engine.reconcileDsh(task, 'worker mat (test)')
  await new Promise((r) => setTimeout(r, 20))

  // ĐO ĐÚNG ĐẠI LƯỢNG: số event dispatched của task B == số spawn thật (mock log) == attempts.
  const events = readEventsFile(store.eventsPath)
  const dispatchCount = events.filter((e) => e.type === 'axio.task.dispatched' && e.taskId === task.taskId).length
  const spawnCount = dsh.calls.length
  const mockLogLines = fs.readFileSync(dsh.logPath, 'utf8').split('\n').filter(Boolean).length
  assert.equal(dispatchCount, 2, `event dispatched = 2 (lần đầu + 1 retry bounded)`)
  assert.equal(spawnCount, 2, 'spawn thật = 2 (không spawn thừa)')
  assert.equal(mockLogLines, 2, 'mock process log (nguồn độc lập) = 2 — khớp events')
  assert.equal(task.attempts, 2)
  assert.equal(task.dsh.spawnCount, 2, 'task.dsh.spawnCount (accounting trong task) = 2')
})

test('(c) Hub idempotency admission: resubmit cùng key ⇒ CÙNG hubTaskId, count=1 (không run thứ hai)', async () => {
  const home = tmpHome()
  const { store, engine, hub } = makeEngine(home)
  const goal = engine.acceptGoal({ ...GOAL, goalId: 'axio-goal-once-3' })
  const task = store.getTask(goal.tasks[0].taskId)
  await new Promise((r) => setTimeout(r, 30))
  const firstTaskId = task.hub.hubTaskId

  // Crash + resubmit CÙNG key (đường reconcileHub) — Hub phải trả CÙNG admission.
  engine.setTask(task, 'interrupted', 'bridge chết giữa chừng (test)')
  await engine.reconcileHub(task, 'reconcile-on-boot (test)')
  await new Promise((r) => setTimeout(r, 10))

  assert.equal(hub.admissionCount(task.idempotencyKey), 1, 'Hub chỉ có MỘT admission cho key (count=1)')
  assert.equal(task.hub.hubTaskId, firstTaskId, 'hubTaskId KHÔNG đổi sau resubmit')
  assert.equal(hub.admitLog.length, 1, 'admitLog (nguồn mock) đúng 1 bản ghi admission')
  const dispatchHubEvents = readEventsFile(store.eventsPath).filter((e) => e.type === 'axio.task.dispatched' && e.payload?.executor === 'hub-orchestrator')
  assert.equal(dispatchHubEvents.length, 2, '2 event dispatched (lần đầu + resubmit) là QUAN SÁT, không phải 2 admission')
})

test('(e) independent write audit: 3 nguồn độc lập cùng khẳng định "ghi đúng 1 lần, không spawn lại"', async () => {
  const home = tmpHome()
  const content = 'noi dung exactly-once'
  // Worker ĐÃ ghi file rồi crash trước khi ack (kịch bản reconcile chính).
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), content, 'utf8')

  const { store, engine, dsh, hub } = makeEngine(home)
  // Goal MỘT part (chỉ Task B) — verdict của goal không phụ thuộc task khác.
  const goal = engine.acceptGoal({
    text: 'audit 3 nguon',
    // GATE 2.1 (P1): verify check khai rõ — reviewer yêu cầu verify evidence hợp lệ
    // (results không rỗng); thiếu verify check ⇒ REJECT + repair (không thuộc cảnh này).
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { writes: [{ path: 'axio-note.md', content }], verifyChecks: [{ type: 'file-exists', path: 'axio-note.md' }] } }],
  })
  const task = store.getTask(goal.tasks[0].taskId)
  assert.equal(task.executor, 'dsh-agent-loop')
  // acceptGoal đã spawn worker lần đầu (dispatch) — đó là spawn DUY NHẤT của toàn cảnh.
  assert.equal(dsh.calls.length, 1, 'dispatch đầu: đúng 1 spawn')

  await engine.reconcileDsh(task, 'worker pid mat sau khi write (test)')
  await new Promise((r) => setTimeout(r, 30))

  // NGUỒN 1 — events.jsonl của bridge (independent của process sống/chết).
  const events = readEventsFile(store.eventsPath)
  const writtenAcks = events.filter((e) => e.type === 'axio.task.reconciled' && e.payload?.state === 'written' && e.taskId === task.taskId)
  assert.equal(writtenAcks.length, 1, 'events: đúng 1 event reconciled state=written cho writeId (doubleWrite=false)')
  assert.equal(writtenAcks[0].payload.doubleWrite, false)

  // NGUỒN 2 — đĩa: hash file khớp expected, đúng MỘT nội dung (không ghi đè thêm).
  const disk = fs.readFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'utf8')
  assert.equal(sha256(disk), task.sideEffects[0].expectedSha256, 'hash đĩa == expected (nội dung không bị viết lại)')

  // NGUỒN 3 — mock process log: đúng 1 dòng spawn (dispatch đầu), reconcile KHÔNG thêm.
  const mockLogLines = fs.readFileSync(dsh.logPath, 'utf8').split('\n').filter(Boolean)
  assert.equal(dsh.calls.length, 1, 'process accounting: tổng 1 spawn (không chạy lại worker trong recovery)')
  assert.equal(mockLogLines.length, 1, 'mock log (nguồn độc lập 3): đúng 1 dòng spawn — khớp events dispatched')
  const dispatchEvents = events.filter((e) => e.type === 'axio.task.dispatched' && e.taskId === task.taskId)
  assert.equal(dispatchEvents.length, 1, 'events dispatched = 1 — BA nguồn cùng con số')

  // Hợp nhất: task done + verdict.issued đúng 1 lần.
  assert.equal(task.status, 'done')
  const verdicts = events.filter((e) => e.type === 'axio.verdict.issued')
  assert.equal(verdicts.length, 1, 'verdict.issued đúng 1 lần')
  assert.ok(hub.admitLog.every((a) => a.idempotencyKey !== task.idempotencyKey), 'Task B không bao giờ chạm Hub admission')
})
