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
import { inventoryWorkspace } from '../src/workspace-inventory.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-once-'))
}

/** Chờ bounded cho đến khi predicate đúng (poll mỗi intervalMs); hết hạn trả false — không sleep cứng. */
async function waitUntil(predicate, { timeoutMs = 3000, intervalMs = 25 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() >= deadline) return false
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  return true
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

/** Mock Universal Dispatcher cho exactly-once & idempotency tests. */
function dispatcherMock(workDir) {
  return {
    available: true,
    calls: [],
    modelIdentity: { model: 'test-nim', provider: 'nvidia-nim' },
    async execute(task, { runId }) {
      this.calls.push({ taskId: task.taskId, idempotencyKey: task.idempotencyKey, runId })
      if (workDir) {
        fs.mkdirSync(workDir, { recursive: true })
        fs.writeFileSync(path.join(workDir, 'brief.md'), 'brief ok', 'utf8')
      }
      return { ok: true, stoppedBy: 'completed', usedTokens: 120, turns: 1, toolCalls: 0, model: 'test-nim', receipts: [], error: null }
    },
  }
}

function makeEngine(home) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-once-1'
  const dsh = dshMock()
  const dshWork = path.join(home, 'dsh-work')
  const dispatcher = dispatcherMock(dshWork)
  const engine = new BridgeEngine({
    store, dispatcherExecutor: dispatcher, dshExecutor: dsh,
    dirs: { workRoot: home, dshWork },
    isAlive: () => false,
    // GATE 2.1 P0: engine dựng như production — isolation resolve trước khi dispatch.
    isolation: isolationEvidence(resolveDshIsolation({
      env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
      scratchRoot: home, ensureDir: true,
    })),
    scratchRoot: home,
  })
  return { store, engine, dsh, dispatcher }
}

// preferredAgent tường minh (đường rollback được document trong router.js R2): file này
// đo spawn-accounting qua MOCK EXECUTOR dsh — default executor R2 hiện là 'axio-core'
// (in-process, không qua dshMock) nên task đơn phải pin về dsh-agent-loop để đo được.
const GOAL = {
  text: 'hardening exactly-once',
  parts: [
    { name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { writes: [{ path: 'brief.md', content: 'brief ok' }], verifyChecks: [{ type: 'file-exists', path: 'brief.md' }] } },
    { name: 'note', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [{ path: 'axio-note.md', content: 'noi dung exactly-once' }] } },
  ],
}

test('(d) POST /goal trùng goalId: store 1 goal, dispatch count + spawn count KHÔNG tăng', async () => {
  const home = tmpHome()
  const { store, engine, dsh, dispatcher } = makeEngine(home)

  const first = engine.acceptGoal({ ...GOAL, goalId: 'axio-goal-once-1' })
  // Chuỗi dispatcher → verify → review → done mất ~100-200ms: sleep cứng 30ms là quá ngắn —
  // poll bounded (≤3s, 25ms/lần) cho đến khi CẢ HAI task được dispatch đúng 1 lần.
  const dispatched = await waitUntil(() => dsh.calls.length === 1 && dispatcher.calls.length === 1)
  assert.equal(dispatched, true, `cả hai task phải được dispatch trong 3s (dsh=${dsh.calls.length}, dispatcher=${dispatcher.calls.length})`)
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
  const dispatchedAfterSecond = readEventsFile(store.eventsPath).filter((e) => e.type === 'axio.task.dispatched').length
  assert.equal(dispatchedAfterSecond, Object.keys(dispatchedPerTask).length, 'goal trùng KHÔNG phát thêm event dispatched mới')

  assert.equal(dsh.calls.length, 1, `Task B spawn ĐÚNG 1 process (nhận ${dsh.calls.length})`)
  assert.equal(dispatcher.calls.length, 1, `Task A (axio-dispatcher) execute ĐÚNG 1 lần (nhận ${dispatcher.calls.length})`)
})

test('(a+b) dispatch count (events) == spawn count (mock log) cho Task B qua cả retry path', async () => {
  const home = tmpHome()
  const { store, engine, dsh } = makeEngine(home)
  const goal = engine.acceptGoal({
    text: 'retry bounded',
    // preferredAgent tường minh: test này đo retry path của dsh spawn (mock log) — xem ghi chú trên GOAL.
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [{ path: 'b.md', content: 'x' }] } }],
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

test('(c) Universal dispatcher reconcile idempotent: side-effect đã đủ trên đĩa ⇒ KHÔNG execute lại', async () => {
  const home = tmpHome()
  const content = 'brief ok'
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  const workspaceBefore = inventoryWorkspace(path.join(home, 'dsh-work'))
  fs.writeFileSync(path.join(home, 'dsh-work', 'brief.md'), content, 'utf8')
  const { store, engine, dispatcher } = makeEngine(home)
  const task = {
    workspaceBefore,
    taskId: 'axio-goal-once-3:brief',
    goalId: 'axio-goal-once-3',
    name: 'brief',
    kind: 'analysis-dag',
    executor: 'axio-dispatcher',
    idempotencyKey: 'axio:axio-goal-once-3:brief',
    title: 'brief',
    spec: { writes: [{ path: 'brief.md', content }], verifyChecks: [{ type: 'file-exists', path: 'brief.md' }] },
    status: 'interrupted',
    statusReason: 'boot recovery',
    attempts: 1,
    maxAttempts: 2,
    sideEffects: [{
      writeId: 'axio:axio-goal-once-3:brief:w1',
      path: 'brief.md',
      content,
      expectedSha256: sha256(content),
      acknowledgedAt: null,
      reconciledFrom: null,
    }],
    budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [{ type: 'file-exists', path: 'brief.md' }], passed: null, ranAt: null, source: null },
    dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-once-3', text: 'idempotent', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })
  await engine.reconcileDsh(task, 'reconcile-on-boot (test)')
  assert.equal(dispatcher.calls.length, 0, 'side-effect đã đủ ⇒ không execute dispatcher lại')
  assert.equal(task.status, 'done')
  assert.equal(task.verdict, 'verified')
})

test('(e) independent write audit: 3 nguồn độc lập cùng khẳng định "ghi đúng 1 lần, không spawn lại"', async () => {
  const home = tmpHome()
  const content = 'noi dung exactly-once'
  // Worker ĐÃ ghi file rồi crash trước khi ack (kịch bản reconcile chính).
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), content, 'utf8')

  const { store, engine, dsh } = makeEngine(home)
  // Goal MỘT part (chỉ Task B) — verdict của goal không phụ thuộc task khác.
  const goal = engine.acceptGoal({
    text: 'audit 3 nguon',
    // GATE 2.1 (P1): verify check khai rõ — reviewer yêu cầu verify evidence hợp lệ
    // (results không rỗng); thiếu verify check ⇒ REJECT + repair (không thuộc cảnh này).
    // preferredAgent tường minh: audit 3 nguồn đo spawn qua dshMock — xem ghi chú trên GOAL.
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [{ path: 'axio-note.md', content }], verifyChecks: [{ type: 'file-exists', path: 'axio-note.md' }] } }],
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
})
