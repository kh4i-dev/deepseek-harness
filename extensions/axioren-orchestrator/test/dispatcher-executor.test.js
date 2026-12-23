// dispatcher-executor.test.js — REVIEW-11 P2 vertical slice: universal
// dispatcher là executor thứ BA của engine (application path wiring).
// Kiểm chứng (callModel giả deterministic — KHÔNG network):
//   E1  — routing theo spec.dispatcher + availability gate (không model ⇒ blocked).
//   E2  — pipeline đầy đủ qua engine: model → tool_call → validate → policy →
//         filesystem adapter → tool result → final → verify/review → VERIFIED.
//   E3  — policy deny: model xin ghi NGOÀI ranh giới ⇒ không execute, file không tồn tại.
//   E4  — budget runtime: tokenBudget chạm ngưỡng ⇒ dừng TRƯỚC call tiếp theo;
//         budget 0 ⇒ 0 model call (budgetExhausted gate).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, foldEvents, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { NimClient } from '../src/nim-client.js'
import { resolvePolicyConfig } from '../src/policy.js'

function fixture({ callModel, withDispatcher = true }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dispatcher-'))
  const store = new BridgeStore(root)
  store.load()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
  const dsh = { cliEntry: 'controlled', calls: 0, spawn() { this.calls++; return { pid: 800001, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
  const dispatcherExecutor = withDispatcher
    ? new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel })
    : null
  const engine = new BridgeEngine({
    store, hubExecutor: {}, dshExecutor: dsh, dispatcherExecutor, dirs,
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root }, scratchRoot: root,
  })
  return { root, store, engine, dirs, dsh, dispatcherExecutor }
}

const toolCall = (name, args, id = 'call_1') => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })
const toolTurn = (calls, tokens = 30) => ({ httpStatus: 200, id: `m-${calls.length}`, message: { content: null, tool_calls: calls }, usage: { total_tokens: tokens }, elapsedMs: 3 })
const finalTurn = (text = 'xong', tokens = 10) => ({ httpStatus: 200, id: 'm-final', message: { content: text }, usage: { total_tokens: tokens }, elapsedMs: 3 })

const DISPATCH_PART = {
  name: 'loop',
  kind: 'analysis-dag',
  complexity: 'focused',
  spec: {
    description: 'dispatcher loop probe',
    dispatcher: true,
    writes: [{ path: 'note.md', content: 'dispatcher loop baseline' }],
    verifyChecks: [{ type: 'contains', path: 'note.md', text: 'dispatcher loop baseline' }],
  },
}

// scheduleReady fire-and-forgets dispatchTask qua engine.track — chờ TRẬN TẬT
// operations (gồm chuỗi dispatch→verify) để test không đua với auto-dispatch.
async function settle(engine) {
  for (let i = 0; i < 100; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('E1 — spec.dispatcher route tới axio-dispatcher; thiếu model ⇒ blocked, không fallback', async () => {
  const withModel = fixture({ callModel: () => finalTurn() })
  const accepted = withModel.engine.acceptGoal({ goalId: 'disp-route', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  assert.equal(accepted.tasks[0].executor, 'axio-dispatcher')
  await settle(withModel.engine)
  // The fake never writes, so verify fails and the reviewer rejects with the
  // repair budget exhausted — the honest terminal is failed, not verifying.
  assert.equal(accepted.tasks[0].status, 'failed')
  assert.equal(accepted.tasks[0].verdict, 'rejected')

  const withoutModel = fixture({ callModel: () => finalTurn(), withDispatcher: false })
  const rejected = withoutModel.engine.acceptGoal({ goalId: 'disp-nomodel', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  assert.equal(rejected.tasks[0].executor, null, 'availability gate: không model ⇒ router không chọn, không fallback mù')
  await settle(withoutModel.engine)
  assert.equal(rejected.tasks[0].status, 'blocked')
  assert.match(String(rejected.tasks[0].statusReason), /axio-dispatcher.*no real model available/)
})

test('E2 — pipeline đầy đủ qua engine: fs_write trong ranh giới → verify/review → VERIFIED', async () => {
  let turn = 0
  const calls = []
  const f = fixture({ callModel: async () => {
    turn += 1
    if (turn === 1) { calls.push('fs_write'); return toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' })]) }
    calls.push('final')
    return finalTurn('đã ghi note.md')
  } })
  const accepted = f.engine.acceptGoal({ goalId: 'disp-e2e', text: 'dispatcher loop probe', parts: [structuredClone(DISPATCH_PART)] })
  const task = accepted.tasks[0]
  await settle(f.engine)
  assert.deepEqual(calls, ['fs_write', 'final'])
  assert.equal(task.status, 'done', `task status: ${task.status} ${task.statusReason ?? ''}`)
  assert.equal(f.store.state.goals[0].verdict, 'verified')
  assert.equal(fs.readFileSync(path.join(f.dirs.dshWork, 'note.md'), 'utf8'), 'dispatcher loop baseline')
  // Bằng chứng 8 mức trong journal: dispatched (executor mới) + run receipt với m3/m4/m5/m6.
  const events = f.store.eventsSince(0, 100000)
  const dispatched = events.find((e) => e.type === 'axio.task.dispatched' && e.taskId === task.taskId)
  assert.equal(dispatched?.payload?.executor, 'axio-dispatcher')
  const run = events.find((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  assert.equal(run?.payload?.stoppedBy, 'final')
  assert.equal(run?.payload?.toolCalls, 1)
  const receipt = run?.payload?.receipts?.[0]
  assert.equal(receipt?.m3, true, 'args đã qua Schema Validator')
  assert.equal(receipt?.m5, 'allow', 'policy allow trong ranh giới')
  assert.equal(receipt?.m4, true, 'adapter đã thực thi')
  assert.equal(receipt?.m6ok, true, 'tool result ok')
  assert.equal(task.dispatcher?.usedTokens, 40, 'usage đếm THẬT từ model response (30+10)')
})

test('an answer cut off by the output limit is continued, at most twice, until the declared file exists', async () => {
  const cutOff = { ...finalTurn(''), finishReason: 'length' }
  const turns = [cutOff, toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' })]), finalTurn()]
  const prompts = []
  const f = fixture({ callModel: async ({ messages }) => { prompts.push(messages.at(-1).content); return turns.shift() } })
  const { tasks: [task] } = f.engine.acceptGoal({ goalId: 'disp-cut', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  await settle(f.engine)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 1)
  assert.match(prompts[1], /output limit.*note\.md/)

  let calls = 0
  const stuck = fixture({ callModel: async () => { calls += 1; return finalTurn() } })
  const part = structuredClone(DISPATCH_PART)
  part.spec.maxReviewerRepairs = 0
  const { tasks: [failed] } = stuck.engine.acceptGoal({ goalId: 'disp-stuck', text: 'probe', parts: [part] })
  await settle(stuck.engine)
  assert.equal(calls, 3)
  assert.equal(failed.status, 'failed')

  // On the last turn there is nothing left to continue: the answer is kept.
  const last = fixture({ callModel: async () => finalTurn('không làm được') })
  const onlyTurn = structuredClone(part)
  onlyTurn.spec.dispatcher = { maxTurns: 1 }
  last.engine.acceptGoal({ goalId: 'disp-last', text: 'probe', parts: [onlyTurn] })
  await settle(last.engine)
  assert.equal(last.store.eventsSince(0, 100000).find((e) => e.type === 'axio.dispatcher.run').payload.stoppedBy, 'final')
})

test('a run that only reads is told to write while it still has turns for it', async () => {
  let reminder = null
  const f = fixture({ callModel: async ({ messages }) => {
    const last = messages.at(-1)
    if (last.role === 'user' && last.content.includes('turns are left')) reminder = last.content
    if (reminder === null) return toolTurn([toolCall('fs_list', {})])
    return messages.some((m) => m.name === 'fs_write') ? finalTurn() : toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' })])
  } })
  const { tasks: [task] } = f.engine.acceptGoal({ goalId: 'disp-reader', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  await settle(f.engine)
  assert.equal(task.status, 'done', task.statusReason)
  assert.match(reminder, /Only 2 turns.*note\.md/)
})

test('E3 — policy deny: model xin ghi NGOÀI ranh giới ⇒ không execute, file không tồn tại', async () => {
  let turn = 0
  const f = fixture({ callModel: async () => {
    turn += 1
    if (turn === 1) return toolTurn([toolCall('fs_write', { file_path: '../../escape.md', content: 'should never exist' }, 'call_esc')])
    return finalTurn('thử ghi ngoài ranh giới')
  } })
  const accepted = f.engine.acceptGoal({ goalId: 'disp-escape', text: 'escape probe', parts: [structuredClone(DISPATCH_PART)] })
  const task = accepted.tasks[0]
  await settle(f.engine)
  // The loop completes honestly: the denied write returns a tool error to the
  // model, the declared artifact never appears, verify fails and the reviewer
  // rejects — terminal failed, never a silent success.
  assert.equal(task.status, 'failed')
  assert.equal(task.verdict, 'rejected')
  assert.equal(fs.existsSync(path.join(f.dirs.dshWork, 'escape.md')), false, 'file ngoài workspace KHÔNG được ghi')
  assert.equal(fs.existsSync(path.resolve(f.dirs.dshWork, '../../escape.md')), false)
  const run = f.store.eventsSince(0, 100000).find((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  const receipt = run?.payload?.receipts?.[0]
  assert.equal(receipt?.m5, 'deny', 'policy chặn ghi ngoài ranh giới')
  assert.equal(receipt?.m4, false, 'adapter KHÔNG thực thi khi denied')
  assert.equal(task.status, 'failed', 'vòng kết thúc trung thực: tool result lỗi → verify fail → reviewer reject')
})

test('E4 — budget runtime: chạm ngưỡng ⇒ dừng TRƯỚC call tiếp theo; budget 0 ⇒ 0 call', async () => {
  let modelCalls = 0
  const f = fixture({ callModel: async () => {
    modelCalls += 1
    if (modelCalls === 1) return toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' }, 'call_1')], 30)
    return toolTurn([toolCall('fs_read', { file_path: 'note.md' }, 'call_2')], 30)
  } })
  const part = structuredClone(DISPATCH_PART)
  part.spec.dispatcher = { maxTurns: 6 }
  part.tokenBudget = 30
  const accepted = f.engine.acceptGoal({ goalId: 'disp-budget', text: 'budget probe', parts: [part] })
  const task = accepted.tasks[0]
  await settle(f.engine)
  assert.equal(modelCalls, 1, 'call 2 bị chặn TRƯỚC khi dùng (usedTokens 30 >= budget 30)')
  assert.equal(task.status, 'blocked')
  assert.match(String(task.statusReason), /token budget 30/)
  assert.equal(task.dispatcher?.usedTokens, 30)
  assert.equal(f.engine.budgetCapability(task).hardCap, false, 'an in-flight call has no token reservation')
  assert.equal(f.engine.budgetCapability(task).usageSignal, true)

  const f2 = fixture({ callModel: async () => { throw new Error('model must never be called') } })
  const zeroPart = structuredClone(DISPATCH_PART)
  zeroPart.tokenBudget = 0
  const accepted2 = f2.engine.acceptGoal({ goalId: 'disp-budget0', text: 'budget zero probe', parts: [zeroPart] })
  await settle(f2.engine)
  assert.equal(accepted2.tasks[0].status, 'blocked')
  assert.equal(modelCalls, 1, 'budget 0: zero model call toàn suite (callCount không tăng)')
})

test('dispatcher does not publish zero consumption when model usage is absent', async () => {
  const f = fixture({ callModel: async () => ({ ...finalTurn(), usage: null }) })
  const accepted = f.engine.acceptGoal({ goalId: 'disp-unknown-usage', text: 'usage probe', parts: [structuredClone(DISPATCH_PART)] })
  await settle(f.engine)
  const taskId = accepted.tasks[0].taskId
  const event = f.store.eventsSince(0, 100000).find(event => event.type === 'axio.dispatcher.run' && event.taskId === taskId)
  assert.equal(event.payload.usedTokens, null)
  assert.equal(accepted.tasks[0].budget.tokensUnknown, true)
})

test('E5 — G1 loop ownership: engine cấp runId, event axio.task.loop.owner, receipts stamp correlation (G1-A01/A1.3)', async () => {
  let turn = 0
  const f = fixture({ callModel: async () => {
    turn += 1
    if (turn === 1) return toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' })])
    return finalTurn('đã ghi note.md')
  } })
  const accepted = f.engine.acceptGoal({ goalId: 'disp-loop-owner', text: 'loop owner probe', parts: [structuredClone(DISPATCH_PART)] })
  const task = accepted.tasks[0]
  await settle(f.engine)
  const events = f.store.eventsSince(0, 100000)
  // Ownership trace: cặp event mở/đóng (open:true → open:false) trong canonical events —
  // engine là nguồn cấp runId, executor chạy dưới runId đó.
  const ownerEvents = events.filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId)
  assert.equal(ownerEvents.length, 2, 'một attempt: đúng một cặp ownership mở/đóng')
  const owner = ownerEvents[0].payload
  assert.equal(owner.open, true)
  assert.equal(ownerEvents[1].payload.open, false, 'event đóng sau khi vòng kết thúc')
  assert.equal(ownerEvents[1].payload.stoppedBy, 'final')
  assert.equal(ownerEvents[1].payload.runId, owner.runId)
  assert.equal(owner.executorId, 'axio-dispatcher')
  assert.equal(owner.owner, 'axio-dispatcher/ToolDispatcher.runLoop')
  assert.equal(owner.attemptId, 1)
  assert.match(owner.runId, /^axio-run-\d+-[a-z0-9]+$/)
  // Canonical run event mang correlation khớp owner + receipts stamp từng receipt.
  const run = events.find((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  assert.equal(run?.payload?.runId, owner.runId)
  assert.equal(run?.payload?.attemptId, 1)
  assert.equal(run?.payload?.receipts?.[0]?.runId, owner.runId, 'receipt stamp runId từ adapter (G1.3)')
  assert.equal(run?.payload?.receipts?.[0]?.attemptId, 1)
  assert.equal(run?.payload?.receipts?.[0]?.executorId, 'axio-dispatcher')
  assert.equal(run?.payload?.receipts?.[0]?.modelRequestId, 'm-1', 'tool_call gắn đúng model request id phát ra nó (G1.3)')
  // Owner đã đóng sau khi vòng kết thúc; trace rebuild được từ events (fold).
  assert.equal(task.loopOwner.open, false)
  assert.equal(task.loopOwner.stoppedBy, 'final')
  assert.equal(task.loopOwner.runId, owner.runId)
  const refolded = foldEvents(readEventsFile(f.store.eventsPath))
  const foldedTask = refolded.tasks.find((t) => t.taskId === task.taskId)
  assert.equal(foldedTask?.loopOwner?.runId, owner.runId, 'loop ownership trace sống qua rebuild từ events')
  assert.equal(foldedTask?.loopOwner?.open, false)
})

test('E6 — G1.4 cancel seam: executor.requestCancel tới đúng loop owner; task blocked cancelled-by-operator', async () => {
  let calls = 0
  let release
  let markEntered
  const entered = new Promise((resolve) => { markEntered = resolve })
  const gate = new Promise((resolve) => { release = resolve })
  const f = fixture({ callModel: async () => {
    calls += 1
    if (calls === 1) { markEntered(); await gate; return toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'dispatcher loop baseline' }, 'call_c1')], 25) }
    return finalTurn('không bao giờ tới', 5)
  } })
  const accepted = f.engine.acceptGoal({ goalId: 'disp-cancel', text: 'cancel probe', parts: [structuredClone(DISPATCH_PART)] })
  const task = accepted.tasks[0]
  // Deterministic: entered chỉ resolve khi callModel #1 đang giữ gate ⇒ vòng
  // chắc chắn đang chạy và turn 0 đã qua điểm kiểm cancel đầu tiên.
  await entered
  const cancelled = f.dispatcherExecutor.requestCancel(task.taskId)
  assert.equal(cancelled.requested, true, 'cancel tới đúng loop owner đang chạy')
  release()
  await settle(f.engine)
  assert.equal(calls, 1, 'KHÔNG model call thêm sau cancel')
  assert.equal(task.status, 'blocked')
  assert.match(String(task.statusReason), /cancelled by operator/, 'operator cancel là terminal — không tự retry')
  assert.equal(task.dispatcher?.stoppedBy, 'cancelled')
  assert.equal(task.dispatcher?.usedTokens, 25, 'usage của model call đã chạy vẫn fold thật')
  assert.equal(fs.existsSync(path.join(f.dirs.dshWork, 'note.md')), false, 'không side effect sau cancel')
  const events = f.store.eventsSince(0, 100000)
  const run = events.find((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  assert.equal(run?.payload?.stoppedBy, 'cancelled')
  assert.equal(run?.payload?.receipts?.length, 0, 'tool_call phát ra bị bỏ — không receipt')
  assert.equal(f.dispatcherExecutor.requestCancel(task.taskId).requested, false, 'cancel muộn khi không còn vòng ⇒ từ chối trung thực')
})

test('E7 — per-task spec.dispatcher.model chọn đúng NimClient cho từng task và cache theo model', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dispatcher-model-'))
  const workDir = path.join(root, 'work')
  fs.mkdirSync(workDir, { recursive: true })
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const defaultNim = new NimClient({ apiKey: 'test-only-dummy', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' })
  const executor = new DispatcherExecutor({ policy, workDir, nim: defaultNim })

  const sentModels = []
  const origFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    sentModels.push(body.model)
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          id: 'cmpl-1',
          model: body.model,
          choices: [{ message: { content: 'done' }, finish_reason: 'stop' }],
          usage: { total_tokens: 15 },
        })
      },
    }
  }
  try {
    const r1 = await executor.execute({
      taskId: 't-override',
      title: 'override',
      spec: { dispatcher: { model: 'minimaxai/minimax-m3.1-flash' }, description: 'probe' },
      budget: {},
    }, { cwd: workDir })
    const r2 = await executor.execute({
      taskId: 't-override-cached',
      title: 'override2',
      spec: { dispatcher: { model: 'minimaxai/minimax-m3.1-flash' }, description: 'probe' },
      budget: {},
    }, { cwd: workDir })
    const r3 = await executor.execute({
      taskId: 't-default',
      title: 'default',
      spec: { description: 'probe' },
      budget: {},
    }, { cwd: workDir })

    assert.equal(r1.ok, true)
    assert.equal(r1.model, 'minimaxai/minimax-m3.1-flash')
    assert.equal(r2.model, 'minimaxai/minimax-m3.1-flash')
    assert.equal(r3.model, 'nvidia/nemotron-3.5-lightning-30b-a3b')
    assert.deepEqual(sentModels, [
      'minimaxai/minimax-m3.1-flash',
      'minimaxai/minimax-m3.1-flash',
      'nvidia/nemotron-3.5-lightning-30b-a3b',
    ])
    assert.equal(executor._nimByModel.size, 1, 'cached one client instance per non-default model')
  } finally {
    globalThis.fetch = origFetch
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('E8 — automatic model failover switches to fallbackModels on timeout/error and posts swarm failover topic', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dispatcher-failover-'))
  const workDir = path.join(root, 'work')
  fs.mkdirSync(workDir, { recursive: true })
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const calls = []
  const swarmPosts = []
  const executor = new DispatcherExecutor({
    policy,
    workDir,
    callModel: async ({ model }) => {
      calls.push(model)
      if (model === 'model-timeout') {
        return { httpStatus: 0, id: null, message: {}, usage: null, elapsedMs: 50, error: 'timeout 50ms — NIM không trả lời' }
      }
      return {
        httpStatus: 200,
        id: 'cmpl-fallback',
        model,
        message: { content: 'recovered on fallback model' },
        finishReason: 'stop',
        usage: { total_tokens: 42 },
      }
    },
  })

  try {
    const res = await executor.execute({
      taskId: 't-failover',
      title: 'failover task',
      spec: {
        dispatcher: {
          model: 'model-timeout',
          fallbackModels: ['model-fallback-b'],
          callTimeoutMs: 50,
        },
        description: 'test automatic failover',
      },
      budget: {},
    }, {
      cwd: workDir,
      swarm: { post: (entry) => swarmPosts.push(entry) },
    })

    assert.equal(res.ok, true)
    assert.equal(res.model, 'model-fallback-b')
    assert.deepEqual(calls, ['model-timeout', 'model-fallback-b'])
    assert.equal(swarmPosts.length, 1)
    assert.equal(swarmPosts[0].topic, 'failover')
    assert.match(swarmPosts[0].body, /model-timeout.*model-fallback-b/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
