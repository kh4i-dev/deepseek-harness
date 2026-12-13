import test from 'node:test'
import assert from 'node:assert/strict'
import { decideRoute, resolveDefaultExecutor, routeGoal, verificationBlock } from '../src/routing/router.js'

/** ExecutorRegistry stub — cùng khuôn engine thật (available theo adapter). */
function registryWith(availableIds) {
  const reg = new Map(availableIds.map((id) => [id, { id, available: true }]))
  return { has: (id) => reg.has(id), get: (id) => reg.get(id) ?? null }
}

test('R0 chooses axio-dispatcher with bridge-node verification source', () => {
  const decision = decideRoute(
    { name: 'd1', complexity: 'focused', spec: { dispatcher: true, writes: ['out.txt'] } },
    { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true },
  )
  assert.equal(decision.ruleId, 'R0-dispatcher-tool-loop')
  assert.equal(decision.chosen, 'axio-dispatcher')
  assert.equal(decision.criteria.c8_availability, 'dispatcher-ok')
  assert.equal(decision.verification.verifySource, 'bridge-node')
  assert.equal(verificationBlock({}, 'axio-dispatcher').verifySource, 'bridge-node')
})

test('toolNeeds mismatch blocks when allowFallback is false', () => {
  // Rollback env defaultExecutor='dsh-agent-loop' (không có 'tool-loop') — mismatch phải chặn.
  const decision = decideRoute(
    { name: 't-missing-tool', complexity: 'focused', toolNeeds: ['tool-loop'], spec: {} },
    { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true, defaultExecutor: 'dsh-agent-loop' },
  )
  assert.equal(decision.chosen, null)
  assert.match(decision.reason, /toolSupport/)
})

test('controlled fallback activates only when allowFallback is true', () => {
  const part = { name: 't-fb', complexity: 'focused', toolNeeds: ['fs-write'], allowFallback: true, spec: {} }
  const decision = decideRoute(part, {
    hubAvailable: false,
    dshAvailable: false,
    dispatcherAvailable: true,
  })
  assert.equal(decision.chosen, 'axio-dispatcher')
  assert.match(decision.reason, /fallback có kiểm soát/)

  const blocked = decideRoute(
    { ...part, allowFallback: false },
    { hubAvailable: false, dshAvailable: false, dispatcherAvailable: true },
  )
  assert.equal(blocked.chosen, null)
})

test('disabledAdapters blocks chosen executor when no fallback is allowed', () => {
  const decision = decideRoute(
    { name: 't-dis', complexity: 'focused', spec: {} },
    { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true, executorRegistry: registryWith(['axio-core']), disabledAdapters: ['axio-core'] },
  )
  assert.equal(decision.chosen, null)
  assert.match(decision.reason, /operator disable/)
  assert.equal(decision.criteria.c8_availability, 'axio-core:operator-disabled')
})

test('historicalStats applies only after >= 5 samples', () => {
  const few = decideRoute(
    { name: 't-hist-few', complexity: 'focused', spec: {} },
    { executorRegistry: registryWith(['axio-core']), historicalStats: { 'axio-core': { samples: 4, passRate: 0.5 } } },
  )
  assert.equal(few.criteria.c4_historicalSuccess, 'chua-du-mau')

  const enough = decideRoute(
    { name: 't-hist-ok', complexity: 'focused', spec: {} },
    { executorRegistry: registryWith(['axio-core']), historicalStats: { 'axio-core': { samples: 8, passRate: 0.875 } } },
  )
  assert.equal(enough.criteria.c4_historicalSuccess, 'passRate=0.88(n=8)')
})

test('R2 mặc định axio-core; rollback env.defaultExecutor dsh-agent-loop; giá trị lạ fail-closed', () => {
  const part = { name: 't-def', complexity: 'focused', spec: {} }
  const envAxio = { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true, executorRegistry: registryWith(['axio-core']) }
  assert.equal(decideRoute(part, envAxio).chosen, 'axio-core')
  assert.equal(decideRoute(part, { ...envAxio, defaultExecutor: 'dsh-agent-loop' }).chosen, 'dsh-agent-loop')
  assert.equal(resolveDefaultExecutor(), 'axio-core')
  assert.equal(resolveDefaultExecutor({ defaultExecutor: 'dsh-agent-loop' }), 'dsh-agent-loop')
  assert.throws(() => resolveDefaultExecutor({ defaultExecutor: 'unknown-x' }), /không hợp lệ/)
  assert.throws(() => decideRoute(part, { ...envAxio, defaultExecutor: 'unknown-x' }), /không hợp lệ/)
})

test('routeGoal splits 2 independent subtasks to axio-core (default) and axio-dispatcher deterministically', () => {
  const goal = {
    goalId: 'g-route-2',
    text: 'two independent subtasks',
    parts: [
      { name: 'cli-sub', kind: 'cli', complexity: 'focused', spec: { writes: ['a.txt'] } },
      { name: 'disp-sub', kind: 'model', complexity: 'focused', spec: { dispatcher: true, writes: ['b.txt'] } },
    ],
  }
  const env = { hubAvailable: false, dshAvailable: true, dispatcherAvailable: true, executorRegistry: registryWith(['axio-core']) }
  const first = routeGoal(goal, env)
  const second = routeGoal(goal, env)
  assert.equal(first.tasks[0].executor, 'axio-core')
  assert.equal(first.tasks[1].executor, 'axio-dispatcher')
  assert.deepEqual(
    first.routeDecisions.map(({ ruleId, chosen, criteria, verification }) => ({ ruleId, chosen, criteria, verification })),
    second.routeDecisions.map(({ ruleId, chosen, criteria, verification }) => ({ ruleId, chosen, criteria, verification })),
  )
})
