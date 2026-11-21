// recover.test.js — Q3 crash recovery: reconcile TRƯỚC retry, KHÔNG double-write,
// fail-closed khi write không chứng minh được, retry có biên, reconnect Hub idempotent.
// Mọi kịch bản chạy trên BridgeEngine THẬT + store tmp (SQLite không dùng — JSON store).

import { inventoryWorkspace } from '../src/workspace-inventory.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, foldEvents, readEventsFile, sha256 } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

const beforeSnapshots = new Map()
function tmpHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-bridge-test-'))
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  beforeSnapshots.set(home, inventoryWorkspace(path.join(home, 'dsh-work')))
  return home
}

/** Isolation OK cho engine test (GATE 2.1 P0: engine dựng như production — fail-closed). */
function okIsolation(home) {
  return isolationEvidence(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') }, scratchRoot: home, ensureDir: true }))
}

/** Executor DSH giả — đếm số spawn (double-write check = spawn không tăng thêm). */
function dshMock() {
  return {
    calls: [],
    cliEntry: 'fake-cli',
    spawn({ prompt, cwd }) {
      this.calls.push({ prompt, cwd })
      return { pid: 400000 + this.calls.length, exitPromise: new Promise(() => {}), outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false,
    kill: () => true,
  }
}

/** Executor Hub giả — mô phỏng REST daemon. */
function hubMock({ healthOk = true } = {}) {
  return {
    admitCalls: 0,
    healthOk,
    async health() {
      if (!this.healthOk) throw new Error('ECONNREFUSED')
      return { project_root: 'C:\\tmp\\hub-work' }
    },
    async admit() {
      this.admitCalls += 1
      return { status: 202, taskId: 'hubtask-1', runId: 'run-1', state: 'queued' }
    },
    async admissionState() { return { state: 'running' } },
    async status() { return { approved: true, usage: { total: 1234 } } },
  }
}

function makeEngine({ home, dsh, hub, files = () => ({}) }) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-test-1'
  const engine = new BridgeEngine({
    store,
    hubExecutor: hub,
    dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    isAlive: () => false,
    isolation: okIsolation(home),
    scratchRoot: home,
  })
  return { store, engine }
}

/** Tạo task B running với 1 planned write (như dispatchDsh đã chạy, worker chết). */
function runningTaskB(store, { content = 'noi dung that B', acked = false } = {}) {
  const task = {
    workspaceBefore: beforeSnapshots.get(store.homeDir),
    taskId: 'axio-goal-r1:note',
    goalId: 'axio-goal-r1',
    name: 'note',
    kind: 'single-file-write',
    executor: 'dsh-agent-loop',
    idempotencyKey: 'axio:axio-goal-r1:note',
    title: 'note',
    spec: { writes: [{ path: 'axio-task-b.md', content }] },
    status: 'running',
    statusReason: 'dispatch',
    attempts: 1,
    maxAttempts: 2,
    sideEffects: [{
      writeId: 'axio:axio-goal-r1:note:w1',
      path: 'axio-task-b.md',
      content,
      expectedSha256: sha256(content),
      acknowledgedAt: acked ? new Date().toISOString() : null,
      reconciledFrom: null,
    }],
    budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [{ type: 'file-exists', path: 'axio-task-b.md' }], passed: null, ranAt: null, source: null },
    hub: null, dsh: { pid: 999999, spawnCount: 1, exitCode: null },
    lease: { owner: 'bridge-old', pid: 1, acquiredAt: 1, expiresAt: 2 },
    verdict: null,
  }
  store.upsertTask(task)
  const goal = { goalId: 'axio-goal-r1', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] }
  store.upsertGoal(goal)
  return task
}

test('CA CHÍNH — write ĐÃ xảy ra nhưng CHƯA ghi acknowledgment: reconcile từ đĩa, KHÔNG chạy lại worker, không double-write', async () => {
  const home = tmpHome()
  const content = 'noi dung that B'
  // Worker đã ghi file TRƯỚC khi crash (mô phỏng side-effect trên đĩa).
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), content, 'utf8')

  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content })

  await engine.reconcileDsh(task, 'worker pid 999999 mat (crash co kiem soat)')

  // KHÔNG spawn lại — write đã có trên đĩa, resume bằng verify.
  assert.equal(dsh.calls.length, 0, `reconcile không được spawn lại worker (nhận ${dsh.calls.length})`)
  assert.ok(['verifying', 'done'].includes(task.status), `sau reconcile phải verifying (→done ngay khi verify sync), nhận ${task.status}`)
  assert.equal(task.sideEffects[0].acknowledgedAt != null, true, 'acknowledgment phải được ghi từ trạng thái đĩa')
  assert.match(task.sideEffects[0].reconciledFrom, /crash|mat|reconcile/)

  // verify đã chạy trong cùng tick (sync sau reconcile) → done.
  assert.equal(task.status, 'done', 'verify plan node chạy thật → done')
  assert.equal(task.verdict, 'verified')
  assert.equal(task.verify.source, 'bridge-node')

  // Bằng chứng event: reconciled state=written + doubleWrite:false.
  const events = store.eventsSince(0, 1000)
  const rec = events.find((e) => e.type === 'axio.task.reconciled')
  assert.ok(rec, 'phải có event axio.task.reconciled')
  assert.equal(rec.payload.state, 'written')
  assert.equal(rec.payload.doubleWrite, false)
  // File vẫn nguyên nội dung duy nhất (không ai ghi thêm).
  assert.equal(fs.readFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), 'utf8'), content)
})

test('write CHƯA xảy ra + còn biên retry → retry CÓ GIỚI HẠN (spawn lại đúng 1 lần)', async () => {
  const home = tmpHome()
  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, {})
  // file KHÔNG tồn tại.

  await engine.reconcileDsh(task, 'worker chet truoc khi write')

  assert.equal(task.status, 'running', 'retry hợp lệ → running')
  assert.equal(task.attempts, 2)
  assert.equal(dsh.calls.length, 1, 'spawn lại đúng 1 lần (bounded)')
  assert.match(task.statusReason, /retry 2\/2/)
})

test('FAIL-CLOSED: write tồn tại nhưng hash LỆCH → blocked, KHÔNG retry, KHÔNG ghi lại', async () => {
  const home = tmpHome()
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), 'noi dung LECH — khac expected', 'utf8')
  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content: 'noi dung that B' })

  await engine.reconcileDsh(task, 'worker chet giua write')

  assert.equal(task.status, 'blocked')
  assert.match(task.statusReason, /fail-closed/)
  assert.equal(dsh.calls.length, 0, 'fail-closed không được retry')
  assert.equal(fs.readFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), 'utf8'), 'noi dung LECH — khac expected', 'không ghi đè')
  const events = store.eventsSince(0, 1000)
  const rec = events.find((e) => e.type === 'axio.task.reconciled' && e.payload.state === 'ambiguous')
  assert.ok(rec, 'phải ghi event ambiguous')
})

test('hết biên retry (attempts = maxAttempts) → blocked escalate', async () => {
  const home = tmpHome()
  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, {})
  task.attempts = 2 // đã retry đủ
  store.upsertTask(task)

  await engine.reconcileDsh(task, 'worker chet lan 2')

  assert.equal(task.status, 'blocked')
  assert.match(task.statusReason, /het biên retry/)
  assert.equal(dsh.calls.length, 0)
})

test('onDshExit: worker bị KILL khi bridge CÒN SỐNG → interrupted → reconcile NGAY từ đĩa (không đợi restart)', async () => {
  const home = tmpHome()
  const content = 'noi dung crash-live'
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), content, 'utf8')

  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content })

  await engine.onDshExit(task, { code: null, killed: true, signal: 'SIGTERM' })
  await new Promise((r) => setTimeout(r, 30))

  assert.equal(task.status, 'done', `recovery sống phải chạy ngay (nhận ${task.status}: ${task.statusReason})`)
  assert.equal(task.verdict, 'verified')
  assert.equal(dsh.calls.length, 0, 'không spawn lại — write đã chứng minh trên đĩa')
  assert.equal(task.dsh.spawnCount, 1, 'spawnCount giữ 1 (không dispatch write trùng)')
  assert.equal(task.sideEffects[0].acknowledgedAt != null, true, 'ack từ đĩa')
  const events = store.eventsSince(0, 1000)
  const types = events.map((e) => e.type)
  assert.ok(types.includes('axio.task.interrupted') && types.includes('axio.task.recovering') && types.includes('axio.task.verifying'), `chain đầy đủ: ${types.join(' → ')}`)
})

test('G1.3 — loop-owner trace đường DSH: exit 0 ⇒ close stoppedBy final; task done không repair', async () => {
  const home = tmpHome()
  const content = 'noi dung exit0'
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), content, 'utf8')

  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content })
  // Seed planned event để rebuild từ events có task (fold create-if-absent —
  // live state không đổi vì task đã tồn tại).
  store.append('axio.task.planned', { goalId: task.goalId, taskId: task.taskId, payload: { taskId: task.taskId, name: task.name, kind: task.kind, executor: task.executor, idempotencyKey: task.idempotencyKey, title: task.title, spec: task.spec, status: 'accepted' } })
  // dispatchDsh đã mở trace cho attempt này (mô phỏng đúng cấu trúc engine ghi).
  task.loopOwner = { runId: 'axio-run-test-1', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true, openedAt: new Date().toISOString() }
  store.upsertTask(task)

  await engine.onDshExit(task, { code: 0, killed: false })
  await new Promise((r) => setTimeout(r, 30))

  assert.equal(task.status, 'done')
  assert.equal(task.verdict, 'verified')
  assert.equal(task.loopOwner.open, false, 'owner trace đóng sau khi vòng kết thúc')
  assert.equal(task.loopOwner.stoppedBy, 'final')
  assert.equal(task.loopOwner.runId, 'axio-run-test-1')
  const close = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId).at(-1)
  assert.equal(close?.payload?.open, false)
  assert.equal(close?.payload?.stoppedBy, 'final')
  assert.equal(close?.payload?.executorId, 'dsh-agent-loop')
  assert.equal(close?.payload?.owner, 'dsh-headless-native-loop')
  // Trace sống qua rebuild từ events (fold lấy event cuối).
  const rebuilt = foldEvents(readEventsFile(store.eventsPath))
  const refolded = rebuilt.tasks.find((t) => t.taskId === task.taskId)
  assert.equal(refolded?.loopOwner?.open, false)
  assert.equal(refolded?.loopOwner?.stoppedBy, 'final')
})

test('G1.4 — loop-owner trace DSH: supervised stop ⇒ close stoppedBy cancelled; task blocked, không retry', async () => {
  const home = tmpHome()
  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content: 'chua ghi gi' })
  task.loopOwner = { runId: 'axio-run-test-2', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true, openedAt: new Date().toISOString() }
  store.upsertTask(task)
  task.supervisedStop = true

  await engine.onDshExit(task, { code: null, killed: true, signal: 'SIGTERM' })
  await new Promise((r) => setTimeout(r, 30))

  assert.equal(task.status, 'blocked', 'operator stop là terminal — không recovery/retry')
  assert.equal(dsh.calls.length, 0, 'không spawn lại sau supervised stop')
  assert.equal(task.loopOwner.open, false)
  assert.equal(task.loopOwner.stoppedBy, 'cancelled')
  const close = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId).at(-1)
  assert.equal(close?.payload?.stoppedBy, 'cancelled')
  assert.equal(close?.payload?.signal, 'SIGTERM')
})

test('G1.3 — native session evidence vào canonical journal: sessionId/final trong worker.exit + loop-owner close; rebuild giữ được', async () => {
  const home = tmpHome()
  const content = 'noi dung native session'
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), content, 'utf8')

  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, { content })
  store.append('axio.task.planned', { goalId: task.goalId, taskId: task.taskId, payload: { taskId: task.taskId, name: task.name, kind: task.kind, executor: task.executor, idempotencyKey: task.idempotencyKey, title: task.title, spec: task.spec, status: 'accepted' } })
  task.loopOwner = { runId: 'axio-run-test-3', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true, openedAt: new Date().toISOString() }
  store.upsertTask(task)
  // Native runtime output thật của DSH headless (JSONL: session + final).
  const stdoutTail = [
    JSON.stringify({ type: 'session', sessionId: 'sess-native-77' }),
    JSON.stringify({ type: 'final', text: 'đã ghi axio-task-b.md', reason: 'completed' }),
  ].join('\n')

  await engine.onDshExit(task, { code: 0, killed: false, stdoutTail })
  await new Promise((r) => setTimeout(r, 30))

  const events = store.eventsSince(0, 1000)
  const workerExit = events.find((e) => e.type === 'axio.task.worker.exit' && e.taskId === task.taskId)
  assert.equal(workerExit?.payload?.sessionId, 'sess-native-77', 'native sessionId vào canonical event (G1.3)')
  assert.equal(workerExit?.payload?.finalText, 'đã ghi axio-task-b.md')
  assert.equal(workerExit?.payload?.reason, 'completed')
  const close = events.filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId).at(-1)
  assert.equal(close?.payload?.sessionId, 'sess-native-77', 'correlation set đủ sessionId trên loop-owner close')
  assert.equal(task.dsh.final?.sessionId, 'sess-native-77')
  // Rebuild từ events giữ native evidence (không chỉ snapshot runtime).
  const rebuilt = foldEvents(readEventsFile(store.eventsPath)).tasks.find((t) => t.taskId === task.taskId)
  assert.equal(rebuilt?.dsh?.final?.sessionId, 'sess-native-77', 'sessionId sống qua rebuild')
  assert.equal(rebuilt?.dsh?.final?.finalText, 'đã ghi axio-task-b.md')
})

test('worker CÒN SỐNG (lease hợp lệ) → tick không đụng task', async () => {
  const home = tmpHome()
  const dsh = dshMock()
  dsh.isAlive = () => true
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const task = runningTaskB(store, {})
  store.upsertTask(task)

  await engine.tick()
  assert.equal(task.status, 'running', 'worker sống → không interrupted')
})

test('TASK A reconnect: Hub admission đã finished + ok → verifying → done theo verdict Hub, KHÔNG resubmit tạo run mới', async () => {
  const home = tmpHome()
  const hub = hubMock()
  hub.admissionState = async () => ({ state: 'finished', ok: true })
  const { store, engine } = makeEngine({ home, dsh: dshMock(), hub })
  const task = {
    taskId: 'axio-goal-h1:brief', goalId: 'axio-goal-h1', name: 'brief', kind: 'analysis-dag',
    executor: 'hub-orchestrator', idempotencyKey: 'axio:axio-goal-h1:brief', title: 'brief',
    spec: {}, status: 'running', statusReason: 'dispatch', attempts: 1, maxAttempts: 2,
    sideEffects: [], budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [], passed: null, ranAt: null, source: null },
    hub: { hubTaskId: 'hubtask-1', projectRoot: 'C:\\tmp\\hub-work' }, dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-h1', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  await engine.pollHubTask(task)
  await new Promise((r) => setTimeout(r, 10))

  assert.equal(task.status, 'done', `Hub finished+ok+approved ⇒ done (nhận ${task.status}: ${task.statusReason})`)
  assert.equal(task.verdict, 'verified')
  assert.equal(hub.admitCalls, 0, 'poll KHÔNG được resubmit admission (run chỉ có 1)')
  assert.equal(task.budget.usedTokens, 1234, 'budget đọc số đo từ Hub (unknown ≠ 0)')
  assert.equal(task.budget.tokensUnknown, false)
  assert.equal(task.verify.source, 'hub', 'verify Task A đọc verdict Hub — bridge không chấm lại')
})

test('TASK A bridge chết TRƯỚC khi POST tới Hub → reconcile resubmit idempotent CÙNG key', async () => {
  const home = tmpHome()
  const hub = hubMock()
  hub.ensurePlanner = async () => true
  let lastAdmitKey = null
  hub.admit = async ({ idempotencyKey }) => { lastAdmitKey = idempotencyKey; hub.admitCalls += 1; return { status: 202, taskId: 'hubtask-2', runId: 'run-2' } }
  const { store, engine } = makeEngine({ home, dsh: dshMock(), hub })
  const task = {
    taskId: 'axio-goal-h2:brief', goalId: 'axio-goal-h2', name: 'brief', kind: 'analysis-dag',
    executor: 'hub-orchestrator', idempotencyKey: 'axio:axio-goal-h2:brief', title: 'brief',
    spec: {}, status: 'interrupted', statusReason: 'boot: instance cũ chết', attempts: 1, maxAttempts: 2,
    sideEffects: [], budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [], passed: null, ranAt: null, source: null },
    hub: { projectRoot: 'C:\\tmp\\hub-work' }, dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-h2', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  await engine.reconcileHub(task, 'reconcile-on-boot')

  assert.equal(task.status, 'running')
  assert.equal(lastAdmitKey, 'axio:axio-goal-h2:brief', 'resubmit phải dùng CÙNG idempotency key')
  assert.equal(task.hub.hubTaskId, 'hubtask-2')
})

test('TASK A Hub không sống sau nhiều lần → blocked (không re-run mù)', async () => {
  const home = tmpHome()
  const hub = hubMock({ healthOk: false })
  const { store, engine } = makeEngine({ home, dsh: dshMock(), hub })
  const task = {
    taskId: 'axio-goal-h3:brief', goalId: 'axio-goal-h3', name: 'brief', kind: 'analysis-dag',
    executor: 'hub-orchestrator', idempotencyKey: 'axio:axio-goal-h3:brief', title: 'brief',
    spec: {}, status: 'interrupted', statusReason: 'x', attempts: 1, maxAttempts: 2,
    sideEffects: [], budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [], passed: null, ranAt: null, source: null },
    hub: { projectRoot: 'C:\\tmp\\hub-work' }, dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-h3', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  for (let i = 0; i < 5; i++) {
    await engine.reconcileHub(task, `poll mat lan ${i + 1}`)
  }
  assert.equal(task.status, 'blocked', 'hết 5 lần không chạm được Hub ⇒ escalate')
  assert.equal(hub.admitCalls, 0, 'không resubmit khi Hub chưa sống')
})

test('verdict hợp nhất goal phát ra đúng một lần cho mỗi chuyển tiếp', async () => {
  const home = tmpHome()
  const dsh = dshMock()
  const { store, engine } = makeEngine({ home, dsh, hub: hubMock() })
  const taskA = runningTaskB(store, { content: 'a' })
  taskA.taskId = 'axio-goal-v1:brief'
  taskA.goalId = 'axio-goal-v1'
  taskA.idempotencyKey = 'axio:axio-goal-v1:brief'
  store.upsertTask(taskA)
  const taskB = runningTaskB(store, { content: 'b' })
  taskB.taskId = 'axio-goal-v1:note'
  taskB.goalId = 'axio-goal-v1'
  taskB.idempotencyKey = 'axio:axio-goal-v1:note'
  taskB.name = 'note2'
  store.upsertTask(taskB)
  store.upsertGoal({ goalId: 'axio-goal-v1', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [taskA.taskId, taskB.taskId] })

  // taskA done, taskB blocked → goal verdict blocked.
  engine.setTask(taskA, 'verifying', 'test')
  taskA.verify = { checks: [], passed: true, ranAt: new Date().toISOString(), source: 'bridge-node' }
  taskA.verdict = 'verified'
  engine.setTask(taskA, 'done', 'test')
  taskB.verdict = 'blocked'
  engine.setTask(taskB, 'blocked', 'test')
  engine.finishTask(taskB)

  const goal = store.getGoal('axio-goal-v1')
  assert.equal(goal.verdict, 'blocked')
  const verdicts = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.verdict.issued')
  assert.equal(verdicts.length, 1, 'verdict issued đúng một lần')
})

test('store: state.json atomic + events JSONL đơn điệu (eventSeq tăng)', async () => {
  const home = tmpHome()
  const store = new BridgeStore(home)
  store.load()
  const e1 = store.append('axio.test.1', { payload: {} })
  const e2 = store.append('axio.test.2', { payload: {} })
  assert.equal(e2.seq, e1.seq + 1)
  const reloaded = new BridgeStore(home)
  reloaded.load()
  assert.equal(reloaded.eventSeq, e2.seq, 'state.json giữ eventSeq qua reload')
  assert.equal(reloaded.eventsSince(0, 100).length, 2)
})
