import test from 'node:test'
import assert from 'node:assert/strict'
import { OpenCodeAdapter } from '../src/executors/adapters/opencode.js'
import { ExecutorRegistry } from '../src/executors/registry.js'
import { planRequestedGoal } from '../src/routes.js'
import { DEFAULT_JEV_MODEL, DEFAULT_JEV_URL, jevRouterConfig, routePlannedModelsWithJev } from '../src/jev-router.js'

const plan = () => ({
  ok: true,
  plannerModel: 'z-ai/glm-5.3-flash',
  parts: [
    { name: 'docs', complexity: 'focused', tokenBudget: 1000, preferredAgent: 'opencode', spec: { description: 'Fix a README line', writes: [{ path: 'README.md', content: '', unpinned: true }], dispatcher: {} } },
    { name: 'api', complexity: 'multi-step', tokenBudget: 1000, preferredAgent: 'opencode', spec: { description: 'Add the ticket decision API and tests', writes: [{ path: 'server/app.mjs', content: '', unpinned: true }], dispatcher: {} } },
  ],
})
const models = ['byoa:opencode:opencode-go/glm-5.3-flash', 'byoa:opencode:opencode-go/deepseek-v4.1-flash']
const env = { AXIO_JEV_ROUTER: '1', AXIO_JEV_API_KEY: 'test-key' }

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

test('Jev router is off without explicit enable and key', () => {
  assert.equal(DEFAULT_JEV_URL, 'https://opencode.ai/inference/systemone/v1/systemone')
  assert.equal(DEFAULT_JEV_MODEL, 'jev-1.13-free')
  assert.equal(jevRouterConfig({}).enabled, false)
  assert.equal(jevRouterConfig({ AXIO_JEV_ROUTER: '1' }).enabled, false)
  assert.equal(jevRouterConfig({ AXIO_JEV_ROUTER: '1', OPENCODE_GO_KEY: 'k' }).enabled, true)
  assert.deepEqual(
    { ...jevRouterConfig({ AXIO_JEV_ROUTER: '1', AXIO_JEV_API_KEY: 'k' }), key: '***' },
    { enabled: true, url: DEFAULT_JEV_URL, model: DEFAULT_JEV_MODEL, key: '***', timeoutMs: 8000 },
  )
  assert.equal(jevRouterConfig({ AXIO_JEV_ROUTER: '1', AXIO_JEV_API_KEY: 'k', AXIO_JEV_TIMEOUT_MS: '0' }).enabled, false)
  assert.equal(jevRouterConfig({ AXIO_JEV_ROUTER: '1', AXIO_JEV_API_KEY: 'k', AXIO_JEV_URL: 'file:///x' }).enabled, false)
})

test('Jev chooses a model per part from the pool over the System One endpoint', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    return response({
      answers: {
        p0: { type: 'choice', choice: 'm1', probabilities: { m0: 0.2, m1: 0.8 }, confidence: 0.6 },
        p1: { type: 'choice', choice: 'm0', probabilities: { m0: 0.9, m1: 0.1 }, confidence: 0.8 },
      },
      usage: { opencode: { billing_source: 'go-plus', list_cost: 0 } },
    })
  }
  const logs = []
  const routed = await routePlannedModelsWithJev(plan(), { goalText: 'fix docs and add API', pool: models, env, log: (line) => logs.push(line), fetchImpl })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, DEFAULT_JEV_URL)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key')
  assert.equal(calls[0].body.model, DEFAULT_JEV_MODEL)
  assert.deepEqual(Object.keys(calls[0].body.questions), ['p0', 'p1'])
  assert.deepEqual(calls[0].body.questions.p0.criteria, { m0: models[0], m1: models[1] })
  assert.equal(calls[0].body.state.parts[1].name, 'api')
  assert.equal(routed.parts[0].spec.model, 'opencode-go/deepseek-v4.1-flash')
  assert.equal(routed.parts[0].preferredAgent, 'opencode')
  assert.equal(routed.parts[1].spec.model, 'opencode-go/glm-5.3-flash')
  assert.match(logs.at(-1), /jev-1\.13-free chose models for 2\/2/)
})

test('Jev picks a native dispatcher model when the part has no CLI agent', async () => {
  const nativePlan = () => ({ ok: true, parts: [{ name: 'p', spec: { dispatcher: {} } }] })
  const routed = await routePlannedModelsWithJev(nativePlan(), {
    pool: ['model-a', 'model-b'],
    env,
    fetchImpl: async () => response({ answers: { p0: { choice: 'm0' } } }),
  })
  assert.equal(routed.parts[0].spec.dispatcher.model, 'model-a')
  assert.deepEqual(routed.parts[0].spec.dispatcher.fallbackModels, ['model-b'])
})

test('Jev is offered, and may only assign, models that the part can run', async () => {
  const registry = new ExecutorRegistry()
  registry.register(new OpenCodeAdapter({ allowedModels: ['opencode-go/*'] }))
  const engine = { env, executors: registry, dispatcher: { nim: null }, dirs: {}, log: () => {} }
  const pool = ['z-ai/glm-5.3-flash', ...models, 'byoa:opencode:openrouter/pay-per-use']
  const parts = () => [...plan().parts, { name: 'native', spec: { dispatcher: { model: pool[0] } } }]
  let questions
  let state
  const route = (choices) => planRequestedGoal(engine, { text: 'goal', models: pool }, {
    plan: async () => ({ ok: true, parts: parts() }),
    fetchImpl: async (url, init) => {
      ;({ questions, state } = JSON.parse(init.body))
      return response({ answers: Object.fromEntries(choices.map((choice, index) => [`p${index}`, { choice }])) })
    },
  })

  const wrong = await route(['m0', 'm3', 'm3'])
  assert.deepEqual(wrong.parts, parts(), 'a NIM or disallowed model leaves the planner assignment')
  assert.deepEqual(state.pool, [pool[0], ...models])
  assert.deepEqual(questions.p0.criteria, { m1: models[0], m2: models[1] })
  assert.deepEqual(questions.p2.criteria, { m0: pool[0], m1: models[0], m2: models[1] })

  const right = await route(['m2', 'z-ai/glm-5.3-flash', 'm0'])
  assert.equal(right.parts[0].spec.model, 'opencode-go/deepseek-v4.1-flash')
  assert.equal(right.parts[1].spec.model, undefined)
  assert.equal(right.parts[2].spec.dispatcher.model, pool[0])
})

test('Jev is not asked when no part has a choice', async () => {
  let called = 0
  const original = plan()
  const routed = await routePlannedModelsWithJev(original, { pool: ['z-ai/glm-5.3-flash', models[0]], env, fetchImpl: async () => { called += 1; return response({}) } })
  assert.equal(called, 0)
  assert.equal(routed, original)
})

test('Jev errors, 429, empty answers and missing key keep the planner assignment', async () => {
  for (const [label, opts] of [
    ['http 429', { fetchImpl: async () => response({ error: { message: 'rate limited' } }, 429) }],
    ['network error', { fetchImpl: async () => { throw new Error('socket closed') } }],
    ['bad json', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json') } }) }],
    ['no answers', { fetchImpl: async () => response({ ok: true }) }],
    ['unknown choice', { fetchImpl: async () => response({ answers: { p0: { choice: 'm9' }, p1: { choice: 'other' } } }) }],
  ]) {
    const original = plan()
    const logs = []
    const routed = await routePlannedModelsWithJev(original, { goalText: 'goal', pool: models, env, log: (line) => logs.push(line), fetchImpl: opts.fetchImpl })
    assert.equal(routed, original, label)
    assert.equal(routed.parts[0].spec.model, undefined, label)
    assert.match(logs.at(-1), /deterministic model assignment/, label)
  }
  assert.equal(jevRouterConfig({}).enabled, false)
  const original = plan()
  assert.equal(await routePlannedModelsWithJev(original, { pool: models, env: {} }), original)
})

test('a partial Jev answer updates only the parts it answered', async () => {
  const routed = await routePlannedModelsWithJev(plan(), {
    pool: models,
    env,
    fetchImpl: async () => response({ answers: { p0: { choice: 'm1' }, p1: { choice: 'nope' } } }),
  })
  assert.equal(routed.parts[0].spec.model, 'opencode-go/deepseek-v4.1-flash')
  assert.equal(routed.parts[1].spec.model, undefined)
})

test('POST /plan uses the Jev-routed parts and falls back when Jev is unavailable', async () => {
  const engine = { env, dispatcher: { nim: null }, dirs: {}, log: () => {} }
  const body = { text: 'fix docs and add API', models, plannerModel: 'z-ai/glm-5.3-flash' }
  const routed = await planRequestedGoal(engine, body, {
    plan: async () => plan(),
    fetchImpl: async () => response({ answers: { p0: { choice: 'm1' }, p1: { choice: 'm0' } } }),
  })
  assert.equal(routed.ok, true)
  assert.equal(routed.parts[0].spec.model, 'opencode-go/deepseek-v4.1-flash')
  assert.equal(routed.parts[1].spec.model, 'opencode-go/glm-5.3-flash')

  const fellBack = await planRequestedGoal(engine, body, {
    plan: async () => plan(),
    fetchImpl: async () => response({ error: 'rate limited' }, 429),
  })
  assert.equal(fellBack.ok, true)
  assert.equal(fellBack.parts[0].spec.model, undefined)
  assert.equal(fellBack.parts[1].spec.model, undefined)
})

test('the Jev router is skipped when the pool has one model', async () => {
  let called = 0
  const original = plan()
  const routed = await routePlannedModelsWithJev(original, {
    pool: [models[0]],
    env,
    fetchImpl: async () => { called += 1; return response({}) },
  })
  assert.equal(called, 0)
  assert.equal(routed, original)
})
