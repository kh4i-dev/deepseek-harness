// contract.test.js — hợp đồng task/routing: routing 8 tiêu chí, idempotency,
// state machine, verdict hợp nhất. node --test (0 dependency ngoài node core).

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EXECUTORS, ROUTE_RULES, STATUSES, canTransition, routeGoal, writeIdOf, goalVerdict, classifyFailure,
} from '../src/contract.js'

test('route: multi-step + cần verify độc lập → axio-dispatcher', () => {
  const goal = {
    goalId: 'axio-goal-t1',
    text: 'soạn tài liệu nghiệm thu',
    parts: [
      { name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: {} },
    ],
  }
  const { tasks, routeDecisions } = routeGoal(goal, { dshAvailable: true, dispatcherAvailable: true })
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].executor, 'axio-dispatcher')
  assert.equal(routeDecisions[0].ruleId, 'R1-multi-step-dispatcher')
  assert.equal(routeDecisions[0].chosen, 'axio-dispatcher')
})

test('route: focused/trivial → dsh-agent-loop', () => {
  const { tasks } = routeGoal({
    goalId: 'axio-goal-t2',
    text: 'ghi ghi chú',
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
  }, { dshAvailable: true, dispatcherAvailable: true, executorRegistry: { has: (id) => id === 'axio-core', get: (id) => (id === 'axio-core' ? { id, available: true } : null) } })
  assert.equal(tasks[0].executor, 'axio-core')
  const { tasks: rolled } = routeGoal({
    goalId: 'axio-goal-t2b',
    text: 'ghi ghi chú (rollback env)',
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
  }, { dshAvailable: true, dispatcherAvailable: true, defaultExecutor: 'dsh-agent-loop' })
  assert.equal(rolled[0].executor, 'dsh-agent-loop')
})

test('route: executor chọn nhưng hạ tầng không sống ⇒ KHÔNG fallback mù, task blocked', () => {
  const { tasks, routeDecisions } = routeGoal({
    goalId: 'axio-goal-t3',
    text: 'x',
    parts: [{ name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: {} }],
  }, { dshAvailable: true, dispatcherAvailable: false })
  assert.equal(tasks[0].executor, null)
  assert.equal(tasks[0].status, 'blocked')
  assert.match(routeDecisions[0].reason, /no real model available|unavailable/)
})

test('route decision ghi đủ 8 tiêu chí + historical ghi rõ "chưa đủ mẫu"', () => {
  const { routeDecisions } = routeGoal({
    goalId: 'axio-goal-t4',
    text: 'x',
    parts: [
      { name: 'a', complexity: 'multi-step', needsIndependentVerify: true, spec: {} },
      { name: 'b', complexity: 'focused', spec: {} },
    ],
  }, { dshAvailable: true, dispatcherAvailable: true })
  for (const d of routeDecisions) {
    const keys = Object.keys(d.criteria)
    assert.equal(keys.length, 8, `8 tiêu chí, nhận ${keys.join(',')}`)
    assert.match(d.criteria['c4_historicalSuccess'], /chua-du-mau/)
    assert.ok(d.reason.length > 0)
  }
})

test('idempotencyKey và writeId theo đúng format', () => {
  const { tasks } = routeGoal({
    goalId: 'axio-goal-t5',
    text: 'x',
    parts: [{ name: 'note', complexity: 'focused', spec: {} }],
  }, { hubAvailable: true, dshAvailable: true })
  const task = tasks[0]
  assert.equal(task.idempotencyKey, 'axio:axio-goal-t5:note')
  assert.equal(writeIdOf(task, 0), 'axio:axio-goal-t5:note:w1')
})

test('state machine: chỉ cho phép transition khai trong bảng', () => {
  assert.equal(canTransition('accepted', 'running'), true)
  assert.equal(canTransition('running', 'interrupted'), true)
  assert.equal(canTransition('interrupted', 'recovering'), true)
  assert.equal(canTransition('recovering', 'verifying'), true)
  assert.equal(canTransition('verifying', 'done'), true)
  assert.equal(canTransition('done', 'running'), false, 'terminal không quay lại')
  assert.equal(canTransition('accepted', 'done'), false, 'không nhảy cóc bỏ verifying')
  assert.equal(canTransition('blocked', 'running'), false, 'blocked không tự retry')
})

test('goalVerdict hợp nhất từ trạng thái task', () => {
  const done = { status: 'done' }
  const blocked = { status: 'blocked' }
  const failed = { status: 'failed' }
  const running = { status: 'running' }
  assert.equal(goalVerdict([done, done]), 'verified')
  assert.equal(goalVerdict([done, blocked]), 'blocked')
  assert.equal(goalVerdict([done, failed]), 'rejected')
  assert.equal(goalVerdict([done, running]), null)
  assert.equal(goalVerdict([]), null)
})

test('phân loại lỗi: crash/timeout/unknown theo dấu hiệu (ADAPTIVE_ROUTING §4)', () => {
  assert.equal(classifyFailure({ noProcess: true }), 'infrastructure/crash')
  assert.equal(classifyFailure({ exitCode: 1 }), 'infrastructure/crash')
  assert.equal(classifyFailure({ timeout: true }), 'timeout')
  assert.equal(classifyFailure({ shaMismatch: true }), 'unknown')
})

test('executor catalog có đủ 8 executor với toolSupport phân biệt', () => {
  assert.ok(EXECUTORS['axio-dispatcher'].toolSupport.includes('dag'))
  assert.ok(EXECUTORS['dsh-agent-loop'].toolSupport.includes('single-file'))
  assert.ok(EXECUTORS['axio-core'].toolSupport.includes('plan-replay'), 'axio-core (Pha 2) trong catalog')
  for (const id of ['claude-code', 'codex', 'opencode', 'gemini-cli', 'antigravity']) {
    assert.ok(EXECUTORS[id]?.toolSupport.includes('byoa'), `${id} in EXECUTORS`)
  }
  assert.equal(Object.keys(EXECUTORS).length, 8)
  assert.equal(ROUTE_RULES.length, 4)
  assert.equal(STATUSES.length, 10)
  assert.ok(STATUSES.includes('merge_conflict'))
  assert.equal(canTransition('done', 'merge_conflict'), true)
  assert.equal(canTransition('merge_conflict', 'done'), true)
  assert.equal(canTransition('merge_conflict', 'failed'), true)
})
