import assert from 'node:assert/strict'
import test from 'node:test'
import { OpenCodeAdapter } from '../src/executors/adapters/opencode.js'
import { cooldownFor, isCoolingDown, isQuotaRefusal } from '../src/executors/model-quota.js'
import { foldEvents } from '../src/store.js'

const now = Date.parse('2026-12-23T00:00:00Z')
const after = (ms) => new Date(now + ms).toISOString()
const cool = (model, code, retryAt) => {
  const { key, until } = cooldownFor({ agentId: 'opencode', model, code, retryAt, now })
  return { [key]: { until } }
}

test('only quota refusals count, not sign-in, network or request errors', () => {
  for (const code of ['provider.go-limit', 'provider.go-active', 'provider.free-limit', 'provider.rate-limit']) assert.equal(isQuotaRefusal(code), true, code)
  for (const code of ['provider.auth', 'provider.transport', 'provider.invalid-request', 'NON_ZERO_EXIT', undefined]) assert.equal(isQuotaRefusal(code), false, String(code))
})

test('a refusal cools down as many models as share the quota', () => {
  const cases = [
    ['opencode-go/a', 'provider.go-limit', { 'opencode-go/b': true, 'opencode/a-free': false }],
    ['opencode/a-free', 'provider.go-active', { 'opencode/b-free': true, 'opencode/paid': false, 'opencode-go/a': false }],
    ['opencode/a-free', 'provider.free-limit', { 'opencode/a-free': true, 'opencode/b-free': false }],
    ['bare-model', 'provider.quota', { 'bare-model': true, 'other-model': false }],
  ]
  for (const [model, code, expected] of cases) {
    const cooldowns = cool(model, code)
    for (const [other, cooling] of Object.entries(expected)) assert.equal(isCoolingDown(cooldowns, 'opencode', other, now), cooling, `${code}: ${other}`)
    assert.equal(isCoolingDown(cooldowns, 'codex', model, now), false, 'another CLI has its own account')
  }
})

test('a cooldown follows the provider wait, has a default and is capped', () => {
  const until = (code, retryAt) => Object.values(cool('opencode-go/a', code, retryAt))[0].until
  assert.equal(until('provider.go-limit', now + 3_600_000), after(3_600_000))
  assert.equal(until('provider.go-limit', now + 5 * 86_400_000), after(6 * 3_600_000))
  assert.equal(until('provider.go-limit', null), after(30 * 60_000))
  assert.equal(until('provider.rate-limit', null), after(60_000))
  assert.equal(isCoolingDown(cool('opencode-go/a', 'provider.go-limit'), 'opencode', 'opencode-go/a', now + 31 * 60_000), false)
})

test('the journal keeps open cooldowns and drops expired ones', () => {
  const event = (seq, at, key, until) => ({ seq, at: after(at), type: 'axio.model.cooldown', goalId: 'g', taskId: 't', payload: { key, until: after(until), code: 'provider.go-limit' } })
  const state = foldEvents([event(1, 0, 'opencode:a', 1000), event(2, 0, 'opencode:b', 9000), event(3, 5000, 'opencode:c', 9000)])
  assert.deepEqual(Object.keys(state.modelCooldowns), ['opencode:b', 'opencode:c'])
})

test('an OpenCode error keeps its provider code and the wait it asked for', () => {
  const event = new OpenCodeAdapter().parseLine(JSON.stringify({ type: 'error', error: { type: 'provider.go-limit', message: 'limit', retryAfterMs: 60_000 } }))
  assert.equal(event.code, 'provider.go-limit')
  assert.ok(Math.abs(event.retryAt - Date.now() - 60_000) < 5000)
})
