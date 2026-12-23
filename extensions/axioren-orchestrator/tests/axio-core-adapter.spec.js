/**
 * Pha 2 axio-core — adapter 1 chiều axioren-orchestrator → axio-core + parity & fail-closed.
 * 6 kịch bản bắt buộc:
 *  1. direct fast-path: không worktree/lease thừa; biên timeoutMs fail-closed TRƯỚC spawn + TRƯỚC grant.
 *  2. orchestrated happy path + R5 heartbeat: lease ngắn vẫn giữ running, done với skippedLlmCalls=3.
 *  3. crash/restart replay idempotent: bước đã PASS không chạy lại (side-effect counter = 1).
 *  4. fail-closed circuit breaker: vượt maxPlanWakes ⇒ blocked, worktree quarantine giữ nguyên, 0 timer leak.
 *  5. UI/projection parity (B1/B2): apps.executors có id 'axio-core' (string), board.summary đếm đúng.
 *  6. rollback: task không phải 'axio-core' đi đúng luồng cũ, không đụng axioCore.
 */
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { createAxioCoreAdapter, AXIO_CORE_EXECUTOR_ID } from '../src/dispatcher/axio-core-adapter.js'
import { buildOrchestrationProjection } from '../src/projection.js'
import { buildAppsView, buildBoardView } from '../src/orchestration-views.js'

const cleanup = []
afterAll(() => { for (const d of cleanup.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }) })

const tc = (id, name, args) => ({ id, function: { name, arguments: JSON.stringify(args) } })

function stubProvider(script) {
  let i = 0
  const calls = []
  return {
    model: 'stub-model',
    calls,
    async complete() {
      const s = script[Math.min(i, script.length - 1)]
      i += 1
      calls.push(s)
      return {
        text: s.text ?? '',
        assistantMessage: { role: 'assistant', content: s.text ?? null, tool_calls: s.toolCalls ?? [] },
        toolCalls: s.toolCalls ?? [],
        usage: s.usage ?? { total_tokens: 100, costUsd: 0.001 },
      }
    },
  }
}

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function seed(homeName, { executor = AXIO_CORE_EXECUTOR_ID, spec = {}, engineEnv = {} } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  cleanup.push(home)
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  fs.writeFileSync(path.join(repo, 'app.js'), 'module.exports = 1\n')
  git(repo, ['add', '.'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed'])
  const store = new BridgeStore(path.join(home, 'bridge'))
  store.load()
  store.acquireWriter()
  const goalId = 'g1'
  const taskId = 't-axio'
  if (!store.state.goals.some((g) => g.goalId === goalId)) store.append('axio.goal.accepted', { goalId, payload: { text: 'pha2' } })
  if (!store.state.tasks.some((t) => t.taskId === taskId)) {
    store.append('axio.task.planned', {
      goalId, taskId,
      payload: { taskId, name: taskId, executor, idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted', spec: { description: taskId, ...spec }, verifyChecks: [] },
    })
  }
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose() {}, cliEntry: 'dsh.mjs' },
    dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    workspaceMode: 'worktree',
    env: { AXIO_TASK_LEASE_TTL_MS: '600', ...engineEnv },
    log: () => {},
    maxWorkers: 1,
  })
  return { home, repo, store, engine, taskId, goalId }
}

/** Đưa task vào trạng thái đang chạy với lease thuộc instance hiện hành (giống dispatchTask). */
function runningTask(engine, store, taskId) {
  const task = store.getTask(taskId)
  task.status = 'accepted'
  engine.setTask(task, 'running', 'test')
  task.attempts = 1
  task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: Date.now(), expiresAt: Date.now() + engine.taskLeaseTtlMs, heartbeatAt: new Date().toISOString() }
  store.upsertTask(task)
  return task
}

const SLEEP_STEP = (ms) => `node -e "setTimeout(()=>{},${ms})"`
const APPEND = (ch) => `node -e "require('fs').appendFileSync('c.txt','${ch}')"`

describe('Pha 2 axio-core adapter — 6 kịch bản', () => {
  it('1. direct fast-path: không worktree/lease thừa; timeoutMs sai fail-closed TRƯỚC spawn và TRƯỚC grant', { timeout: 30_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-direct-')
    try {
      let spawns = 0
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'exec', { cmd: 'node -e "1"', timeoutMs: 1.5 })] }, // biên xấu
        { toolCalls: [tc('c2', 'exec', { cmd: 'node -e "console.log(1)"', timeoutMs: 999_999 })] }, // vượt cap
        { toolCalls: [tc('c3', 'exec', { cmd: 'node -e "console.log(42)"' })] }, // hợp lệ
        { text: 'xong' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = store.getTask(taskId)
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-direct-'))
      cleanup.push(work)
      const origGrant = engine.ev.bind(engine)
      let grantEvents = 0
      engine.ev = (type, args) => { if (type === 'axio.core.grant') grantEvents += 1; return origGrant(type, args) }
      const run = await engine.axioCore.execute(task, {
        runId: 'run-direct-1', cwd: work, mode: 'direct',
        stubProvider: provider,
        spawnImpl: (...a) => { spawns += 1; return spawn(...a) },
      })
      expect(run.ok).toBe(true)
      expect(run.mode).toBe('direct')
      // 2 lệnh lỗi bị từ chối TRƯỚC spawn: chỉ 1 spawn thật (lệnh hợp lệ)
      expect(spawns).toBe(1)
      // grant chỉ được consume cho lệnh hợp lệ (1 lần), không phải cho 2 lệnh fail-closed
      expect(grantEvents).toBe(1)
      const events = store.eventsSince(0)
      // journal event tool.exec chỉ mang {turn, ok}; full result (errorCode/maxTimeoutMs/_meta) nằm trong messages
      const journalTool = events.filter((e) => e.type === 'axio.core.tool.exec')
      expect(journalTool.map((e) => e.payload.ok)).toEqual([false, false, true])
      const toolMsgs = (run.messages ?? []).filter((m) => m.role === 'tool')
      expect(toolMsgs.length).toBe(3)
      const r0 = JSON.parse(toolMsgs[0].content)
      expect(r0.errorCode).toBe('invalid-timeout')
      expect(r0.maxTimeoutMs).toBe(300_000)
      const r1 = JSON.parse(toolMsgs[1].content)
      expect(r1.errorCode).toBe('timeout-over-cap')
      expect(r1.maxTimeoutMs).toBe(300_000)
      const r2 = JSON.parse(toolMsgs[2].content)
      expect(r2.ok).toBe(true)
      expect(r2._meta.timeoutMs).toBe(30_000) // mặc định khi model không chỉ định
      // direct: không alloc worktree, không heartbeat timer
      expect(events.some((e) => e.type === 'axio.task.workspace.allocated')).toBe(false)
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('2. orchestrated happy path + R5 heartbeat: lease 600ms, plan 4 bước sleep 400ms vẫn giữ running và done với skippedLlmCalls=3', { timeout: 60_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-orch-', { spec: { runPlanId: 'p-orch', axioMode: 'orchestrated' } })
    try {
      const plan = {
        planId: 'p-orch',
        steps: ['s1', 's2', 's3', 's4'].map((id) => ({ id, cmd: SLEEP_STEP(400), check: { type: 'exit0' } })),
      }
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', plan)] },
        { text: 'hoàn tất 4 bước' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      engine.verifyTask = async (t) => { engine.setTask(t, 'done', 'axio-core done (test)') } // cô lập verify pipeline
      const task = runningTask(engine, store, taskId)
      const origExpiresAt = task.lease.expiresAt
      const workDir = engine.ensureTaskWorkspace(task) // worktree thật
      expect(fs.existsSync(workDir)).toBe(true)
      const timersBefore = engine.timers.length
      await engine.dispatchAxioCore(task)
      const events = store.eventsSince(0)
      // heartbeat R5: lease 600ms, chạy ~1.6s ⇒ phải có heartbeat gia hạn beyond lease gốc
      const heartbeats = events.filter((e) => e.type === 'axio.task.lease.heartbeat')
      expect(heartbeats.length).toBeGreaterThanOrEqual(1)
      expect(heartbeats[heartbeats.length - 1].payload.lease.expiresAt).toBeGreaterThan(origExpiresAt)
      expect(task.lease.expiresAt).toBeGreaterThan(origExpiresAt)
      // journal đủ event axio.core.*
      expect(events.filter((e) => e.type === 'axio.core.plan.step.pass').length).toBe(4)
      expect(events.some((e) => e.type === 'axio.core.plan.pass')).toBe(true)
      expect(events.some((e) => e.type === 'axio.core.loop.llm.turn')).toBe(true)
      expect(events.some((e) => e.type === 'axio.dispatcher.run' && e.payload?.executor === AXIO_CORE_EXECUTOR_ID)).toBe(true)
      // kết quả
      expect(task.status).toBe('done')
      expect(task.dispatcher?.axioCore?.skippedLlmCalls).toBe(3)
      expect(task.dispatcher?.axioCore?.llmCalls).toBe(2)
      // 0 timer leak
      expect(engine.timers.length).toBe(timersBefore)
      // worktree vẫn còn (done, chưa merge)
      expect(fs.existsSync(task.workspace.dir)).toBe(true)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('3. crash/restart replay idempotent: journal có s1,s2 pass ⇒ chạy lại không chạy trùng side-effect', { timeout: 60_000 }, async () => {
    const { store, engine, taskId, goalId } = seed('axio-p2-replay-', { spec: { runPlanId: 'p-replay' } })
    try {
      // Giả lập crash sau bước 2: journal đã ghi pass s1, s2 (đúng format adapter phát)
      engine.ev('axio.core.plan.step.pass', { goalId, taskId, payload: { runId: 'run-old', mode: 'orchestrated', planId: 'p-replay', stepId: 's1' } })
      engine.ev('axio.core.plan.step.pass', { goalId, taskId, payload: { runId: 'run-old', mode: 'orchestrated', planId: 'p-replay', stepId: 's2' } })
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { planId: 'p-replay', steps: [
          { id: 's1', cmd: APPEND('a'), check: { type: 'exit0' } },
          { id: 's2', cmd: APPEND('b'), check: { type: 'exit0' } },
          { id: 's3', cmd: APPEND('c'), check: { type: 'exit0' } },
          { id: 's4', cmd: 'node -e "0"', check: { type: 'exit0' } },
        ] })] },
        { text: 'xong sau replay' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = runningTask(engine, store, taskId)
      const workDir = engine.ensureTaskWorkspace(task)
      fs.writeFileSync(path.join(workDir, 'c.txt'), '') // crash trước đó chưa ghi gì (s1/s2 "đã pass" theo journal)
      const run = await engine.axioCore.execute(task, { runId: 'run-replay-2', cwd: workDir, mode: 'orchestrated', stubProvider: provider })
      expect(run.ok).toBe(true)
      // s1, s2 bị skip theo journal ⇒ chỉ s3 chạy ghi 'c'; nếu chạy lại sẽ là 'abc'
      expect(fs.readFileSync(path.join(workDir, 'c.txt'), 'utf8')).toBe('c')
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('4. fail-closed circuit breaker: vượt maxPlanWakes ⇒ blocked + worktree quarantine giữ nguyên + 0 timer leak', { timeout: 60_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-block-', { spec: { runPlanId: 'p-fail', maxPlanWakes: 1 } })
    try {
      // Model nộp plan lỗi mãi (mỗi turn một plan fail) — circuit breaker phải chặn ở wakes=2 > maxPlanWakes=1
      const badPlan = () => ({ planId: 'p-fail', steps: [{ id: 's1', cmd: 'node -e "process.exit(1)"', check: { type: 'exit0' } }] })
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', badPlan())] },
        { toolCalls: [tc('c2', 'run_plan', badPlan())] },
        { text: 'không tới đây' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = runningTask(engine, store, taskId)
      const workDir = engine.ensureTaskWorkspace(task)
      const timersBefore = engine.timers.length
      await engine.dispatchAxioCore(task)
      expect(task.status).toBe('blocked')
      expect(task.statusReason).toContain('max-plan-wakes-exceeded')
      // worktree giữ nguyên để điều tra (quarantine → finishTask ghi retained cho task blocked), không bị release
      expect(task.workspaceQuarantined).toBe(true)
      expect(['quarantined', 'retained']).toContain(task.workspace.status)
      expect(fs.existsSync(workDir)).toBe(true)
      // 0 timer leak
      expect(engine.timers.length).toBe(timersBefore)
      const events = store.eventsSince(0)
      expect(events.some((e) => e.type === 'axio.core.plan.step.fail')).toBe(true)
      expect(events.some((e) => e.type === 'axio.task.workspace.quarantined')).toBe(true)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('5. UI/projection parity (B1/B2): journal axio-core ⇒ apps.executors id string + board.summary đếm đúng', { timeout: 30_000 }, async () => {
    const G = 'axio-goal-p2'
    let seq = 0
    const ev = (type, taskId, payload = {}) => ({ seq: ++seq, at: new Date().toISOString(), type, goalId: G, taskId, payload })
    const events = [
      ev('axio.goal.accepted', null, { text: 'pha2 parity' }),
      ev('axio.task.planned', 'tA', { taskId: 'tA', name: 'a', executor: 'axio-core', idempotencyKey: `axio:${G}:a`, status: 'accepted', spec: { description: 'a' }, verifyChecks: [] }),
      ev('axio.task.planned', 'tB', { taskId: 'tB', name: 'b', executor: 'axio-core', idempotencyKey: `axio:${G}:b`, status: 'accepted', spec: { description: 'b' }, verifyChecks: [] }),
      ev('axio.task.running', 'tA', { from: 'accepted', reason: 'dispatch' }),
      ev('axio.task.dispatched', 'tA', { executor: 'axio-core', attempt: 1, mode: 'orchestrated' }),
      ev('axio.core.loop.llm.turn', 'tA', { runId: 'r1', turn: 1, usage: { totalTokens: 100 } }),
      ev('axio.core.plan.step.pass', 'tA', { runId: 'r1', planId: 'p', stepId: 's1' }),
      ev('axio.dispatcher.run', 'tA', { executor: 'axio-core', runId: 'r1', stoppedBy: 'done' }),
      ev('axio.task.done', 'tA', { from: 'verifying', reason: 'ok' }),
      ev('axio.task.running', 'tB', { from: 'accepted', reason: 'dispatch' }),
      ev('axio.task.blocked', 'tB', { from: 'running', reason: 'max-plan-wakes-exceeded' }),
    ]
    const projection = buildOrchestrationProjection(events)
    const apps = buildAppsView(projection, events)
    const board = buildBoardView(projection, events)
    const axioApp = apps.executors.find((a) => a.id === 'axio-core')
    expect(axioApp).toBeTruthy()
    expect(typeof axioApp.id).toBe('string') // B1: id luôn là string, không object ⇒ không React #31
    expect(axioApp.ownershipCount).toBe(2)
    expect(board.summary.done).toBe(1)
    expect(board.summary.blocked).toBe(1)
    const tA = board.goals[0].tasks.find((t) => t.taskId === 'tA')
    expect(tA.executor.id).toBe('axio-core')
    expect(typeof tA.executor.id).toBe('string')
  })

  it('6. rollback/backward-compat: task executor KHÔNG phải axio-core đi đúng luồng cũ, không đụng axioCore', { timeout: 30_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-rollback-', { executor: 'axio-dispatcher' })
    try {
      let dispatcherCalled = false
      let axioCalled = false
      engine.dispatchDispatcher = async () => { dispatcherCalled = true }
      const origExecute = engine.axioCore.execute.bind(engine.axioCore)
      engine.axioCore.execute = async (...a) => { axioCalled = true; return origExecute(...a) }
      const task = store.getTask(taskId)
      task.budget = { tokenBudget: 10_000_000, usedTokens: 0, tokensUnknown: false }
      store.upsertTask(task)
      await engine.dispatchTask(task)
      expect(dispatcherCalled).toBe(true)
      expect(axioCalled).toBe(false)
      expect(task.executor).toBe('axio-dispatcher')
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('7. pre-hit memo qua adapter: lượt 2 với spec.memoKey, runId KHÁC ⇒ 0 LLM, planHits>=1, plan ghi kho chung', { timeout: 60_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-memo-', { spec: { runPlanId: 'p-memo', memoKey: 'k-bridge', axioMode: 'orchestrated' } })
    try {
      const plan = {
        planId: 'p-memo',
        steps: ['s1', 's2', 's3'].map((id) => ({ id, cmd: APPEND(id === 's1' ? 'a' : id === 's2' ? 'b' : 'c'), check: { type: 'exit0' } })),
      }
      const provider1 = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { ...plan, memoKey: 'k-bridge' })] },
        { text: 'xong lượt 1' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider: provider1, env: {} })
      const task = runningTask(engine, store, taskId)
      const workDir = engine.ensureTaskWorkspace(task)
      fs.writeFileSync(path.join(workDir, 'c.txt'), '')
      // Lượt 1: model gọi run_plan kèm memoKey PASS ⇒ auto-save SavedPlan kho chung workDir/.axio/plans/
      const run1 = await engine.axioCore.execute(task, { runId: 'run-memo-1', cwd: workDir, mode: 'orchestrated', stubProvider: provider1, spawnImpl: spawn })
      expect(run1.ok).toBe(true)
      expect(fs.existsSync(path.join(workDir, '.axio', 'plans', 'k-bridge.json'))).toBe(true)
      expect(JSON.parse(fs.readFileSync(path.join(workDir, '.axio', 'plans', 'k-bridge.json'), 'utf8')).steps.length).toBe(3)
      // Lượt 2: runId HOÀN TOÀN KHÁC, cùng spec.memoKey ⇒ pre-hit TRƯỚC vòng LLM (provider không bị gọi)
      const provider2 = stubProvider([{ text: 'KHÔNG ĐƯỢC GỌI' }])
      const run2 = await engine.axioCore.execute(task, { runId: 'run-memo-2', cwd: workDir, mode: 'orchestrated', stubProvider: provider2, spawnImpl: spawn })
      expect(run2.ok).toBe(true)
      expect(run2.stats.llmCalls).toBe(0)
      expect(run2.stats.planHits).toBeGreaterThanOrEqual(1)
      expect(run2.output).toContain('memo-hit')
      expect(fs.readFileSync(path.join(workDir, 'c.txt'), 'utf8')).toBe('abc') // steps re-verified thật
      const events = store.eventsSince(0)
      expect(events.some((e) => e.type === 'axio.core.plan.memo.hit')).toBe(true)
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('8. orchestrated text suông fail-closed: verifiedActions==0 ⇒ nhắc 1 lần rồi blocked no-verified-execution', { timeout: 30_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p2-textsuong-', { spec: { axioMode: 'orchestrated' } })
    try {
      const provider = stubProvider([
        { text: 'Tôi đã phân tích xong, mọi thứ ổn.' },
        { text: 'Đúng, chắc chắn hoàn thành rồi.' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = runningTask(engine, store, taskId)
      const workDir = engine.ensureTaskWorkspace(task)
      const run = await engine.axioCore.execute(task, { runId: 'run-text-1', cwd: workDir, mode: 'orchestrated', stubProvider: provider, spawnImpl: spawn })
      expect(run.ok).toBe(false)
      expect(run.stoppedBy).toBe('no-verified-execution')
      expect(provider.calls.length).toBe(2, 'đúng 1 lượt nhắc rồi blocked')
      const events = store.eventsSince(0)
      expect(events.some((e) => e.type === 'axio.core.plan.step.pass')).toBe(false)
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('9. Pha 3a default executor: acceptGoal KHÔNG chỉ định executor ⇒ axio-core, dispatch E2E giữ R5 heartbeat + parity B1/B2', { timeout: 60_000 }, async () => {
    const { store, engine, goalId } = seed('axio-p3a-default-')
    try {
      // Chặn dispatch nền (scheduleReady) để kiểm soát: acceptGoal chỉ ROUTE, dispatch thủ công.
      engine.pauseDispatch({ reason: 'test: default-executor routing only' })
      engine.axioCore = createAxioCoreAdapter({ engine, provider: { model: 'placeholder' }, env: {} })
      const accepted = engine.acceptGoal({
        goalId: 'axio-goal-p3a',
        text: 'default executor smoke',
        parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
      })
      const routed = accepted.tasks[0]
      expect(routed.executor).toBe('axio-core') // string — B1: 0 React #31
      expect(typeof routed.executor).toBe('string')
      // Dispatch E2E thật trên task vừa route (provider stub: run_plan + sleep cho heartbeat R5)
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { planId: 'p-def', memoKey: 'k-p3a', steps: [
          { id: 's1', cmd: APPEND('x'), check: { type: 'exit0' } },
          { id: 's2', cmd: SLEEP_STEP(700), check: { type: 'exit0' } },
        ] })] },
        { text: 'hoàn tất' },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      engine.verifyTask = async (t) => { engine.setTask(t, 'done', 'axio-core done (test)') }
      const task = store.getTask(routed.taskId)
      task.status = 'accepted'
      engine.setTask(task, 'running', 'test')
      task.attempts = 1
      task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: Date.now(), expiresAt: Date.now() + engine.taskLeaseTtlMs, heartbeatAt: new Date().toISOString() }
      store.upsertTask(task)
      const origExpiresAt = task.lease.expiresAt
      engine.ensureTaskWorkspace(task)
      await engine.dispatchAxioCore(task)
      const events = store.eventsSince(0)
      expect(events.some((e) => e.type === 'axio.task.lease.heartbeat')).toBe(true) // R5 giữ nguyên
      expect(events.some((e) => e.type === 'axio.core.plan.step.pass')).toBe(true)
      expect(events.some((e) => e.type === 'axio.dispatcher.run' && e.payload?.executor === 'axio-core')).toBe(true)
      expect(task.status).toBe('done')
      expect(task.lease.expiresAt).toBeGreaterThan(origExpiresAt)
      // Projection parity: apps executor id string; journal 'axio.task.accepted' ghi executor default
      // (Lưu ý: task từ acceptGoal không có axio.task.planned ⇒ không có trong board.replay — gap
      // replay pre-existing của acceptGoal, ngoài phạm vi Pha 3a.)
      const projection = buildOrchestrationProjection(store.eventsSince(0))
      const apps = buildAppsView(projection, store.eventsSince(0))
      const axioApp = apps.executors.find((a) => a.id === 'axio-core')
      expect(typeof axioApp?.id).toBe('string')
      expect(events.some((e) => e.type === 'axio.task.accepted' && e.payload?.executor === 'axio-core')).toBe(true)
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('10. Pha 3a rollback: AXIO_DEFAULT_EXECUTOR=dsh-agent-loop ⇒ route về luồng cũ', { timeout: 30_000 }, async () => {
    const { engine } = seed('axio-p3a-rollback-env-', { engineEnv: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' } })
    // The route rollback check needs a spawnable DSH stub: availability now gates routing.
    engine.isolation = { ok: true }
    try {
      engine.pauseDispatch({ reason: 'test: rollback routing only' })
      const accepted = engine.acceptGoal({
        goalId: 'axio-goal-p3a-rollback',
        text: 'rollback smoke',
        parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
      })
      expect(accepted.tasks[0].executor).toBe('dsh-agent-loop')
    } finally {
      await engine.stop?.()
      engine.store?.close?.()
    }
  })

  it('11. Pha 3a fail-closed: AXIO_DEFAULT_EXECUTOR giá trị lạ ⇒ admission throw rõ lý do', { timeout: 30_000 }, async () => {
    const { engine } = seed('axio-p3a-badenv-', { engineEnv: { AXIO_DEFAULT_EXECUTOR: 'mystery-x' } })
    try {
      expect(() => engine.acceptGoal({
        goalId: 'axio-goal-p3a-bad',
        text: 'bad env',
        parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
      })).toThrow(/default executor invalid/)
    } finally {
      await engine.stop?.()
      engine.store?.close?.()
    }
  })

  it('12. Pha 3a provider timeout fail-closed: orchestrated ⇒ task blocked provider-timeout, 0 timer, worktree quarantine', { timeout: 30_000 }, async () => {
    const { store, engine, taskId } = seed('axio-p3a-ptime-', { spec: { axioMode: 'orchestrated' } })
    try {
      const provider = stubProvider([])
      provider.complete = async () => {
        const e = new Error('provider request timeout sau 150ms')
        e.code = 'provider-timeout'
        e.requestTimeoutMs = 150
        e.elapsedMs = 152
        throw e
      }
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = runningTask(engine, store, taskId)
      const workDir = engine.ensureTaskWorkspace(task)
      const timersBefore = engine.timers.length
      await engine.dispatchAxioCore(task)
      expect(task.status).toBe('blocked')
      expect(task.statusReason).toContain('provider-timeout')
      expect(task.dispatcher?.axioCore).toBeNull() // run.stats null khi executor-error path
      expect(task.workspaceQuarantined).toBe(true) // worktree giữ nguyên điều tra
      expect(fs.existsSync(workDir)).toBe(true)
      expect(engine.timers.length).toBe(timersBefore) // 0 timer leak
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })
})
