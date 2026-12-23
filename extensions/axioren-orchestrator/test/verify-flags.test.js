import test from 'node:test'
import assert from 'node:assert/strict'
import { validateGoal } from '../src/admission.js'
import { taskVerifyEnabled } from '../src/verify-flags.js'

test('a task can choose each opt-in verification step over the environment flag', () => {
  const env = { AXIO_VERIFY_TYPES: '1', AXIO_VERIFY_VITEST: '0' }
  assert.equal(taskVerifyEnabled({ spec: {} }, 'types', env), true)
  assert.equal(taskVerifyEnabled({ spec: {} }, 'vitest', env), false)
  assert.equal(taskVerifyEnabled({ spec: { verify: { types: false } } }, 'types', env), false)
  assert.equal(taskVerifyEnabled({ spec: { verify: { vitest: true } } }, 'vitest', env), true)
  assert.equal(taskVerifyEnabled({ spec: {} }, 'types', {}), false)
  assert.equal(taskVerifyEnabled({ spec: {} }, 'vitest', {}), false)
})

const goal = (verify) => ({
  text: 'task',
  parts: [{ name: 'p', spec: { verify } }],
})

test('admission accepts boolean spec.verify flags for known checks only', () => {
  assert.doesNotThrow(() => validateGoal(goal({ types: true, vitest: false })))
  assert.doesNotThrow(() => validateGoal(goal(undefined)))
  for (const bad of [null, [], 'yes', { types: 'yes' }, { vitest: 1 }, { lint: true }]) {
    assert.throws(() => validateGoal(goal(bad)), { code: 'invalid-goal', status: 422 }, JSON.stringify(bad))
  }
})
