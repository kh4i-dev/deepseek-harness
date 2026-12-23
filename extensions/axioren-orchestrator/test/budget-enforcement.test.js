// budget-enforcement.test.js — P2-08: ngân sách token của Task B phải chặn
// TRƯỚC khi có lời gọi model, và usage thiếu phải là UNKNOWN chứ không phải 0.
// Chạy trên BridgeEngine THẬT + store tmp; executor giả chỉ đếm số lần spawn.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile, foldEvents } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r)) }

function fixture(tokenBudget, dshCapability) {
  const root = mkTempDir(path.join(os.tmpdir(), 'axio-budget-'))
  const store = new BridgeStore(root)
  store.load()
  const dsh = {
    cliEntry: 'controlled',
    calls: 0,
    // Mặc định KHÔNG khai capability, đúng như một adapter chưa hỗ trợ hard cap.
    ...(dshCapability ? { budgetCapability: dshCapability } : {}),
    spawn() { this.calls += 1; return { pid: 900000 + this.calls, exitPromise: new Promise(() => {}), outPath: 'o', errPath: 'e' } },
    isAlive: () => false,
    kill: () => true,
  }
  const engine = new BridgeEngine({
    store, dshExecutor: dsh, hubExecutor: {},
    dirs: { workRoot: root, dshWork: path.join(root, 'work'), hubWork: root },
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root },
    scratchRoot: root,
  })
  const accepted = engine.acceptGoal({
    goalId: 'budget-goal', text: 'budget enforcement',
    // Budget suite nhắm hành vi dsh-agent-loop cụ thể — neo tường minh qua preferredAgent
    // (Pha 3a lật default R2 sang axio-core, không phụ thuộc mặc định).
    parts: [{ name: 'a', complexity: 'focused', preferredAgent: 'dsh-agent-loop', tokenBudget, spec: { writes: [] } }],
  })
  return { root, store, dsh, engine, task: accepted.tasks[0] }
}

test('token budget 0 blocks the task before any model call', async () => {
  const f = fixture(0)
  await settle()
  assert.equal(f.dsh.calls, 0, 'không được spawn worker khi ngân sách bằng 0')
  assert.equal(f.task.status, 'blocked')
  assert.match(String(f.task.statusReason), /token budget 0/, `reason phải nêu ngân sách, nhận: ${f.task.statusReason}`)
  assert.equal(f.task.budget.usedTokens, 0, 'không gọi model ⇒ đã dùng 0 token, và con số này là đã biết')
  assert.equal(f.task.budget.tokensUnknown, false)
  assert.equal(f.task.budget.enforced, 'budget-exhausted')
  const types = readEventsFile(f.store.eventsPath).map((e) => e.type)
  assert.ok(types.includes('axio.task.budget.blocked'), `journal phải ghi lần chặn: ${types.join(' ')}`)
})

test('a declared budget stops a task whose recorded usage already reached it', async () => {
  const f = fixture(500)
  await settle()
  f.dsh.calls = 0
  // Đặt thẳng trạng thái đã dùng hết ngân sách: đây là điều kiện đầu vào của gate,
  // không phải một transition hợp lệ nên không đi qua setTask.
  f.task.budget.usedTokens = 500
  f.task.status = 'accepted'
  await f.engine.dispatchTask(f.task)
  assert.equal(f.dsh.calls, 0, 'usage đã chạm trần ⇒ không được gọi model lần nữa')
  assert.equal(f.task.status, 'blocked')
  assert.equal(f.task.budget.enforced, 'budget-exhausted')
})

test('no declared budget dispatches, and missing usage stays UNKNOWN rather than 0', async () => {
  const f = fixture(undefined)
  await settle()
  assert.equal(f.dsh.calls, 1, 'không khai ngân sách ⇒ vẫn dispatch bình thường')
  assert.equal(f.task.status, 'running')
  assert.equal(f.task.budget.tokenBudget, null)
  assert.equal(f.task.budget.usedTokens, null, 'chưa có số đo usage ⇒ không được ghi 0')
  assert.equal(f.task.budget.tokensUnknown, true)
})

test('a declared budget records the real executor capability, never a claimed hard cap', async () => {
  const f = fixture(1000)
  await settle()
  assert.equal(f.task.status, 'running', 'có ngân sách nhưng executor thiếu hard cap ⇒ vẫn chạy bình thường')
  assert.equal(f.task.budget.tokenBudget, 1000)
  assert.equal(f.task.budget.runtimeEnforcement, 'BUDGET_ENFORCEMENT_UNSUPPORTED')
  assert.equal(f.task.budget.enforcementSource, 'dsh-agent-loop')
  const declared = readEventsFile(f.store.eventsPath).find((e) => e.type === 'axio.task.budget.declared')
  assert.ok(declared, 'journal phải ghi khai báo ngân sách')
  assert.equal(declared.payload.hardCap, false)
  assert.equal(declared.payload.usageSignal, false)
  assert.ok(declared.payload.reason, 'phải nêu lý do thiếu hỗ trợ chứ không im lặng')
})

test('an executor that declares a hard cap is recorded as supported', async () => {
  const f = fixture(1000, { hardCap: true, usageSignal: true, reason: null })
  await settle()
  assert.equal(f.task.budget.runtimeEnforcement, 'SUPPORTED')
  assert.equal(f.task.budget.enforcementSource, 'dsh-agent-loop')
})

test('journal replay keeps the enforcement verdict and does not upgrade it', async () => {
  const f = fixture(1000)
  await settle()
  const rebuilt = foldEvents(readEventsFile(f.store.eventsPath))
  const task = rebuilt.tasks.find((t) => t.taskId === f.task.taskId)
  assert.equal(task.budget.tokenBudget, 1000)
  assert.equal(task.budget.runtimeEnforcement, 'BUDGET_ENFORCEMENT_UNSUPPORTED')
  assert.equal(task.budget.tokensUnknown, true, 'chưa có usage ⇒ vẫn UNKNOWN sau replay')
})

test('journal replay rebuilds the blocked budget evidence', async () => {
  const f = fixture(0)
  await settle()
  const rebuilt = foldEvents(readEventsFile(f.store.eventsPath))
  const task = rebuilt.tasks.find((t) => t.taskId === f.task.taskId)
  assert.ok(task, 'task phải rebuild được từ journal')
  assert.equal(task.status, 'blocked')
  assert.equal(task.budget.tokenBudget, 0)
  assert.equal(task.budget.usedTokens, 0)
  assert.equal(task.budget.tokensUnknown, false)
  assert.equal(task.budget.enforced, 'budget-exhausted')
})
