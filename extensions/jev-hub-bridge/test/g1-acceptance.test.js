// g1-acceptance.test.js — Hai acceptance G1 (REVIEW-12) dưới dạng test chạy được:
//   G1-A09 — AXIOREN core load goal/journal/projection KHÔNG cần DSH/OpenCode
//            hay executor nào: journal events là nguồn, store/projection/engine
//            dựng được và đọc được với executor null.
//   G1-A10 — một adapter/executor khác thay thế được qua capability registry seam
//            (cùng surface execute/requestCancel/describeCapabilities) mà KHÔNG
//            sửa orchestration core: engine gọi execute qua duck-typing, trace
//            attribution lấy tên owner do executor tự khai (loopOwnerName).
// 0 network, 0 process spawn — chỉ journal + state machine.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { buildOrchestrationProjection } from '../src/projection.js'
import { buildOrchestrationViews } from '../src/orchestration-views.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { AGENT_CAPABILITIES, declareCapabilities } from '../src/dispatcher/agent-execution-adapter.js'

function tmpHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g1-accept-'))
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  return home
}

test('G1-A09 — core load goal/journal/projection mà không cần DSH/OpenCode hay executor nào', async () => {
  const home = tmpHome()
  // 1. Journal viết tay từ canonical events (một writer — store.append).
  const store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g-core', payload: { text: 'core standalone probe' } })
  store.append('axio.task.planned', { goalId: 'g-core', taskId: 't-core', payload: { taskId: 't-core', name: 'note', kind: 'single-file-write', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g-core:note', title: 'note', spec: { description: 'd', writes: [{ path: 'axio-task-b.md', content: 'x' }] } } })
  store.append('axio.task.running', { goalId: 'g-core', taskId: 't-core', payload: { from: 'accepted', reason: 'dispatch' } })
  store.append('axio.task.loop.owner', { goalId: 'g-core', taskId: 't-core', payload: { runId: 'axio-run-core-1', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true, openedAt: new Date().toISOString() } })
  store.append('axio.task.loop.owner', { goalId: 'g-core', taskId: 't-core', payload: { runId: 'axio-run-core-1', attemptId: 1, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: false, closedAt: new Date().toISOString(), stoppedBy: 'final', exitCode: 0 } })
  store.append('axio.task.done', { goalId: 'g-core', taskId: 't-core', payload: { from: 'verifying', reason: 'verify plan PASS + reviewer APPROVED' } })
  store.append('axio.verdict.issued', { goalId: 'g-core', payload: { verdict: 'verified' } })
  const writerSeq = store.eventSeq
  store.close()

  // 2. Restart mô phỏng: store MỚI load lại từ journal — không executor, không DSH.
  const store2 = new BridgeStore(home)
  store2.load()
  assert.equal(store2.eventSeq, writerSeq, 'journal head đọc lại đúng')
  const goal = store2.state.goals.find((g) => g.goalId === 'g-core')
  const task = store2.state.tasks.find((t) => t.taskId === 't-core')
  assert.equal(goal?.verdict, 'verified', 'goal verdict dựng lại từ events')
  assert.equal(task?.status, 'done')
  assert.equal(task?.loopOwner?.open, false, 'loop-owner trace sống qua rebuild (fold)')
  assert.equal(task?.loopOwner?.stoppedBy, 'final')

  // 3. Projection + views dựng THUẦN từ events — không chạm executor nào.
  const events = readEventsFile(store2.eventsPath)
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const viewTask = projection.tasks.find((t) => t.taskId === 't-core')
  assert.equal(viewTask?.status, 'done')
  const views = buildOrchestrationViews(projection, events)
  assert.ok(views.board, 'board view dựng được không cần executor')
  assert.ok(views.apps, 'apps view dựng được không cần executor')

  // 4. Engine dựng được với executor null — admission/idempotency chạy, router
  // chặn trung thực khi không có loop owner khả dụng (không fallback mù).
  const dirs = { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: home }
  const engine = new BridgeEngine({ store: store2, hubExecutor: {}, dshExecutor: null, dirs, isolation: null, scratchRoot: home, env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' } })
  assert.equal(engine.dispatchGate.open, true)
  const accepted = engine.acceptGoal({ goalId: 'g-core-2', text: 'probe', parts: [{ name: 'n2', kind: 'analysis-dag', complexity: 'focused', spec: { description: 'no executors' } }] })
  assert.equal(accepted.tasks[0].executor, null, 'router không chọn executor nào khi không có availability')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(accepted.tasks[0].status, 'blocked')

  // 5. Bằng chứng tĩnh: ba module core không import package DSH/OpenCode nào.
  for (const file of ['src/store.js', 'src/projection.js', 'src/engine.js']) {
    const src = fs.readFileSync(path.join(process.cwd(), file), 'utf8')
    assert.ok(!src.includes('@deepseek-ai'), `${file} không phụ thuộc package DSH`)
    assert.ok(!/from ['"]dsh/.test(src), `${file} không import module dsh`)
  }
})

/** G1-A10: adapter thay thế — cùng surface với DispatcherExecutor, khác implementation. */
class AlternateLoopExecutor {
  constructor({ workDir }) { this.workDir = workDir }
  get available() { return true }
  get modelIdentity() { return { provider: 'alt-provider', model: 'alt-model-1' } }
  get budgetCapability() { return { hardCap: false, usageSignal: true, reason: 'alternate adapter measures usage per call' } }
  get loopOwnerName() { return 'alt-executor/AlternateLoopExecutor' }
  describeCapabilities() {
    return declareCapabilities({
      nativeToolCalling: { supported: true, reason: 'alt loop emits tool calls' },
      streaming: { supported: false, reason: 'alt loop is request/response' },
      usageSignals: { supported: true, reason: 'alt loop reports usage' },
      permissionInterception: { supported: true, reason: 'policy gate before execute' },
      cancellation: { supported: false, reason: 'alt loop has no cancel signal' },
      sessionPersistence: { supported: false, reason: 'alt loop keeps no session' },
      modelProviderSelection: { supported: true, reason: 'alt loop selects its model' },
      structuredExecutionEvents: { supported: true, reason: 'receipts through engine.ev()' },
    })
  }
  async execute(task, { runId = null } = {}) {
    const loopId = runId ?? 'axio-run-alt-unset'
    const write = task.spec?.writes?.[0]
    if (write) fs.writeFileSync(path.join(this.workDir, write.path), write.content, 'utf8')
    const receipt = { runId: loopId, attemptId: task.attempts, executorId: 'alt-executor', modelRequestId: 'm-alt-1', seq: 0, name: 'alt_write', adapter: 'alt', m3: true, m5: 'allow', m4: true, m6ok: true, code: null }
    return { ok: true, runId: loopId, model: 'alt-model-1', stoppedBy: 'final', usedTokens: 7, turns: 1, toolCalls: 1, receipts: [receipt], finalText: 'alt done', error: null }
  }
  async requestCancel(taskId) { return { requested: false, reason: `no active run for task ${String(taskId)}` } }
  async dispose() {}
}

test('G1-A10 — adapter khác thay thế qua seam, orchestration core không sửa: chạy trọn pipeline', async () => {
  const home = tmpHome()
  const dirs = { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: home }
  const store = new BridgeStore(home)
  store.load()
  const alt = new AlternateLoopExecutor({ workDir: dirs.dshWork })
  const engine = new BridgeEngine({
    store, hubExecutor: {}, dshExecutor: { cliEntry: 'stub', isAlive: () => false },
    dispatcherExecutor: alt, dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home }, scratchRoot: home,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  const accepted = engine.acceptGoal({
    goalId: 'g-alt', text: 'alt adapter probe',
    parts: [{ name: 'loop', kind: 'analysis-dag', complexity: 'focused', spec: { description: 'alt probe', dispatcher: true, writes: [{ path: 'alt.md', content: 'alt artifact' }], verifyChecks: [{ type: 'contains', path: 'alt.md', text: 'alt artifact' }] } }],
  })
  const task = accepted.tasks[0]
  assert.equal(task.executor, 'axio-dispatcher', 'router chọn executor slot ổn định')
  for (let i = 0; i < 100 && engine.operations.size > 0; i += 1) await Promise.allSettled([...engine.operations])

  assert.equal(task.status, 'done', `task status: ${task.status} ${task.statusReason ?? ''}`)
  assert.equal(task.verdict, 'verified', 'alternate adapter chạy trọn verify/review pipeline')
  assert.equal(fs.readFileSync(path.join(dirs.dshWork, 'alt.md'), 'utf8'), 'alt artifact')
  assert.equal(task.dispatcher?.provider, 'alt-provider')
  assert.equal(task.dispatcher?.usedTokens, 7)
  const events = store.eventsSince(0, 10000)
  const owner = events.filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId).at(-1)
  assert.equal(owner?.payload?.owner, 'alt-executor/AlternateLoopExecutor', 'trace attribution lấy tên owner do executor khai')
  const run = events.find((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  assert.equal(run?.payload?.receipts?.[0]?.executorId, 'alt-executor')
  assert.equal(run?.payload?.model, 'alt-model-1')
  // Capability metadata của adapter thay thế hợp lệ theo cùng danh mục đóng.
  const declared = alt.describeCapabilities()
  assert.equal(declared.length, AGENT_CAPABILITIES.length)
})
