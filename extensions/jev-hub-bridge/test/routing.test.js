import test from 'node:test'
import assert from 'node:assert/strict'
import { decideRoute, routeGoal, verificationBlock } from '../src/routing/router.js'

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
  const decision = decideRoute(
    { name: 't-missing-tool', complexity: 'focused', toolNeeds: ['tool-loop'], spec: {} },
    { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true },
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
    { hubAvailable: true, dshAvailable: true, dispatcherAvailable: true, disabledAdapters: ['dsh-agent-loop'] },
  )
  assert.equal(decision.chosen, null)
  assert.match(decision.reason, /operator disable/)
  assert.equal(decision.criteria.c8_availability, 'dsh-agent-loop:operator-disabled')
})

test('historicalStats applies only after >= 5 samples', () => {
  const few = decideRoute(
    { name: 't-hist-few', complexity: 'focused', spec: {} },
    { dshAvailable: true, historicalStats: { 'dsh-agent-loop': { samples: 4, passRate: 0.5 } } },
  )
  assert.equal(few.criteria.c4_historicalSuccess, 'chua-du-mau')

  const enough = decideRoute(
    { name: 't-hist-ok', complexity: 'focused', spec: {} },
    { dshAvailable: true, historicalStats: { 'dsh-agent-loop': { samples: 8, passRate: 0.875 } } },
  )
  assert.equal(enough.criteria.c4_historicalSuccess, 'passRate=0.88(n=8)')
})

test('routeGoal splits 2 independent subtasks to dsh-agent-loop and axio-dispatcher deterministically', () => {
  const goal = {
    goalId: 'g-route-2',
    text: 'two independent subtasks',
    parts: [
      { name: 'cli-sub', kind: 'cli', complexity: 'focused', spec: { writes: ['a.txt'] } },
      { name: 'disp-sub', kind: 'model', complexity: 'focused', spec: { dispatcher: true, writes: ['b.txt'] } },
    ],
  }
  const env = { hubAvailable: false, dshAvailable: true, dispatcherAvailable: true }
  const first = routeGoal(goal, env)
  const second = routeGoal(goal, env)
  assert.equal(first.tasks[0].executor, 'dsh-agent-loop')
  assert.equal(first.tasks[1].executor, 'axio-dispatcher')
  assert.deepEqual(
    first.routeDecisions.map(({ ruleId, chosen, criteria, verification }) => ({ ruleId, chosen, criteria, verification })),
    second.routeDecisions.map(({ ruleId, chosen, criteria, verification }) => ({ ruleId, chosen, criteria, verification })),
  )
})
