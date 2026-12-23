// Per-task CLI and model selection: pool reference -> plan -> admission -> CLI argv -> projection.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validateGoal } from '../src/admission.js'
import { assignPart, defaultTargetApp, isValidModelId, partsForDispatch, readAssignment } from '../src/client/state/plan-assignment.ts'
import { BridgeEngine } from '../src/engine.js'
import { AntigravityAdapter } from '../src/executors/adapters/antigravity.js'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'
import { CodexAdapter } from '../src/executors/adapters/codex.js'
import { GeminiCliAdapter } from '../src/executors/adapters/gemini-cli.js'
import { DEFAULT_OPENCODE_MODEL, OpenCodeAdapter } from '../src/executors/adapters/opencode.js'
import { allowedModelsFor, fallbackModelsFor, isValidCliModel, matchesAllowedModel, parseByoaRef } from '../src/executors/cli-model.js'
import { ExecutorRegistry } from '../src/executors/registry.js'
import { planGoalWithModel } from '../src/goal-planner.js'
import { isolationEvidence, resolveDshIsolation } from '../src/isolation.js'
import { buildOrchestrationProjection } from '../src/projection.js'
import { createBridgeHandler } from '../src/routes.js'
import { BridgeStore, readEventsFile } from '../src/store.js'

const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-cli-model-'))
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

function script(name, source) {
  const file = path.join(root, name)
  fs.writeFileSync(file, source, 'utf8')
  return file
}

test('each CLI receives its model flag only when a model is chosen', () => {
  const prompt = 'do it'
  const model = 'vendor/model-1'
  const cases = [
    [ClaudeCodeAdapter, ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits'], ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--model', model]],
    [CodexAdapter, ['exec', '--json', '--sandbox', 'workspace-write', prompt], ['exec', '--json', '--sandbox', 'workspace-write', '--model', model, prompt]],
    [OpenCodeAdapter, ['run', '--standalone', '--format', 'json', prompt], ['run', '--standalone', '--format', 'json', '--model', model, prompt]],
    [GeminiCliAdapter, ['-p', prompt, '--output-format', 'stream-json', '--approval-mode', 'auto_edit'], ['-p', prompt, '--output-format', 'stream-json', '--approval-mode', 'auto_edit', '--model', model]],
  ]
  for (const [Adapter, plain, withModel] of cases) {
    const adapter = new Adapter()
    assert.equal(adapter.supportsModel, true)
    assert.deepEqual(adapter.buildArgs({ prompt }), plain)
    assert.deepEqual(adapter.buildArgs({ prompt, model }), withModel)
  }
})

test('OpenCode is the default worker, with a free model unless the machine says otherwise', () => {
  const agent = (available, state) => [{ id: 'opencode', displayName: 'OpenCode', available, state, detail: null }]
  assert.equal(defaultTargetApp(agent(true, 'HEALTHY')), 'opencode')
  assert.equal(defaultTargetApp(agent(false, 'UNKNOWN')), 'opencode', 'the probe has not answered yet')
  assert.equal(defaultTargetApp(agent(false, 'OFFLINE')), 'native')
  assert.equal(defaultTargetApp([]), 'native')

  const saved = process.env.AXIO_OPENCODE_MODEL
  try {
    delete process.env.AXIO_OPENCODE_MODEL
    assert.equal(new OpenCodeAdapter().defaultModel, DEFAULT_OPENCODE_MODEL)
    process.env.AXIO_OPENCODE_MODEL = 'vendor/other'
    assert.equal(new OpenCodeAdapter().defaultModel, 'vendor/other')
    process.env.AXIO_OPENCODE_MODEL = ''
    assert.equal(new OpenCodeAdapter().defaultModel, null)
  } finally {
    if (saved === undefined) delete process.env.AXIO_OPENCODE_MODEL
    else process.env.AXIO_OPENCODE_MODEL = saved
  }
  assert.equal(new AntigravityAdapter({ defaultModel: 'x/y' }).defaultModel, null)
})

test('a model the CLI cannot honor is refused before spawning', () => {
  assert.throws(() => new AntigravityAdapter().start({ cwd: root, prompt: 'x', model: 'm' }), { code: 'BYOA_MODEL_UNSUPPORTED' })
  for (const model of ['--yolo', 'a b', 'a&calc', '', 7]) {
    assert.throws(() => new ClaudeCodeAdapter().start({ cwd: root, prompt: 'x', model }), { code: 'BYOA_MODEL_INVALID' })
  }
})

test('client and host agree on which model ids are valid', () => {
  const ids = ['opus', 'claude-opus-5-5[1m]', 'opencode-go/deepseek-v4.1-flash', 'openai/gpt-5#high', '-m', 'a b', 'a|b', 'a"b', '%PATH%', '', 'x'.repeat(201)]
  for (const id of ids) assert.equal(isValidModelId(id), isValidCliModel(id), id)
  assert.equal(isValidCliModel('claude-opus-5-5[1m]'), true)
  assert.equal(isValidCliModel('%PATH%'), false)
})

test('goal admission rejects a malformed spec.model', () => {
  const goal = (model) => ({ text: 't', parts: [{ name: 'a', spec: { model } }] })
  assert.throws(() => validateGoal(goal('--flag')), { status: 422 })
  for (const model of ['opus', null, undefined]) validateGoal(goal(model))
})

test('byoa pool references carry an optional model', () => {
  assert.deepEqual(parseByoaRef('byoa:codex'), { agent: 'codex', model: null })
  assert.deepEqual(parseByoaRef('byoa:opencode:openrouter/x:free'), { agent: 'opencode', model: 'openrouter/x:free' })
  assert.equal(parseByoaRef('byoa:'), null)
  assert.equal(parseByoaRef('z-ai/glm'), null)
})

test('the planner takes a CLI model from the pool and never from model output', async () => {
  const plan = async (ref) => {
    const res = await planGoalWithModel({
      text: 'write a note',
      workDir: root,
      availableModels: [ref],
      callModel: async () => ({
        model: 'planner',
        message: { content: JSON.stringify({ parts: [{ name: 'a', title: 'A', complexity: 'focused', spec: { description: 'write a.txt', model: 'invented', env: { DATABASE_URL: 'postgres://planner' }, dispatcher: { model: ref }, writes: [{ path: 'a.txt', content: 'a' }] } }] }) },
      }),
    })
    assert.equal(res.ok, true, JSON.stringify(res))
    return res.parts[0]
  }
  const chosen = await plan('byoa:opencode:vendor/m')
  assert.equal(chosen.spec.preferredAgent, 'opencode')
  assert.equal(chosen.spec.model, 'vendor/m')
  assert.equal(chosen.spec.env, undefined, 'planner output never sets task environment')
  assert.equal(chosen.spec.dispatcher.model, undefined)
  assert.equal((await plan('byoa:opencode')).spec.model, undefined)
})

test('OpenCode may only run Go and free models until the operator says otherwise', () => {
  const allows = (env, model) => matchesAllowedModel(allowedModelsFor('opencode', env), model)
  for (const env of [{}, { AXIO_OPENCODE_ALLOWED_MODELS: '' }, { AXIO_OPENCODE_ALLOWED_MODELS: ' , ' }]) {
    for (const model of [DEFAULT_OPENCODE_MODEL, ...fallbackModelsFor('opencode', {}), 'opencode-go/deepseek-v4.1-flash']) assert.equal(allows(env, model), true, model)
    for (const model of ['opencode/paid', 'openrouter/x-free', 'opencode-go', 'x/opencode-go/a', 'opencode/a-free#x', null]) assert.equal(allows(env, model), false, String(model))
  }
  const custom = { AXIO_OPENCODE_ALLOWED_MODELS: 'vendor/a.b, other/*' }
  assert.equal(allows(custom, 'vendor/a.b'), true)
  assert.equal(allows(custom, 'vendor/aXb'), false)
  assert.equal(allows(custom, 'other/x/y'), true)
  assert.equal(allows(custom, 'opencode-go/a'), false)
  assert.equal(allowedModelsFor('opencode', { AXIO_OPENCODE_ALLOWED_MODELS: '*' }), null)
  assert.equal(allowedModelsFor('claude-code', {}), null)
  assert.throws(() => new OpenCodeAdapter({ allowedModels: ['opencode-go/*'] }).start({ cwd: root, prompt: 'x' }), { code: 'BYOA_MODEL_NOT_ALLOWED' })
})

test('fallback models come from operator config, with paid entries only on opt-in', () => {
  const env = { AXIO_OPENCODE_FALLBACK_MODELS: 'opencode/free-a, paid:vendor/paid' }
  assert.deepEqual(fallbackModelsFor('opencode', env), ['opencode/free-a'])
  assert.deepEqual(fallbackModelsFor('opencode', { ...env, AXIO_MODEL_FALLBACK_ALLOW_PAID: '1' }, ['vendor/paid']), ['vendor/paid'])
  assert.deepEqual(fallbackModelsFor('opencode', { ...env, AXIO_MODEL_FALLBACK_ALLOW_PAID: '1' }, ['not/allowed']), [])
  assert.deepEqual(fallbackModelsFor('opencode', {}), ['opencode/hy4-flash-free', 'opencode/mimo-v2.6-flash-free'])
  assert.deepEqual(fallbackModelsFor('claude-code', {}), [])
})

test('plan parts keep their own worker and model at dispatch', () => {
  const planned = { name: 'a', spec: { description: 'd', dispatcher: { model: 'nim/a', fallbackModels: ['nim/b'], maxTurns: 8 } } }
  assert.deepEqual(readAssignment(planned, null), { agent: null, model: 'nim/a' })
  assert.deepEqual(readAssignment(planned, 'codex'), { agent: 'codex', model: null })

  const cli = assignPart(planned, { agent: 'claude-code', model: 'opus' })
  const native = assignPart(cli, { agent: null, model: 'nim/b' })
  assert.deepEqual(native.spec, { description: 'd', dispatcher: { maxTurns: 8, model: 'nim/b' } })

  const [own, explicitNative, inherited] = partsForDispatch([cli, native, planned], 'codex')
  assert.equal(own.preferredAgent, 'claude-code')
  assert.equal(own.spec.model, 'opus')
  assert.equal(own.spec.dispatcher.model, undefined)
  assert.equal('preferredAgent' in explicitNative, false)
  assert.equal(explicitNative.spec.dispatcher.model, 'nim/b')
  assert.equal(inherited.preferredAgent, 'codex')
  assert.equal(inherited.spec.model, undefined)
})

test('GET /cli-models lists, caches and reports CLI failures', async () => {
  const counter = path.join(root, 'list-count.txt')
  const good = script('list-models.mjs', `
import fs from 'node:fs'
if (process.argv[2] !== 'models') process.exit(9)
fs.appendFileSync(${JSON.stringify(counter)}, 'x')
console.log('vendor/a\\nnot a model line\\nvendor/b\\nvendor/a\\nelsewhere/c')
`)
  const handlerFor = (binary) => {
    const registry = new ExecutorRegistry()
    registry.register(new OpenCodeAdapter({ binary, allowedModels: ['vendor/*'] }))
    const handle = createBridgeHandler({ store: {}, engine: { executors: registry }, commandPlane: null, instanceId: 't' })
    return (agent) => handle({ method: 'GET', pathname: '/cli-models', query: new URLSearchParams({ agent }), body: {} })
  }
  const list = handlerFor(good)
  for (let i = 0; i < 2; i += 1) {
    const res = await list('opencode')
    assert.equal(res.status, 200)
    assert.deepEqual(res.body.models, ['vendor/a', 'vendor/b'])
  }
  assert.equal(fs.readFileSync(counter, 'utf8'), 'x')
  assert.equal((await list('nope')).status, 404)
  const failed = await handlerFor(script('broken.mjs', 'process.exit(3)'))('opencode')
  assert.equal(failed.status, 502)
  assert.equal(failed.body.code, 'CLI_MODELS_FAILED')
})

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
}

async function until(fn) {
  const deadline = Date.now() + 15_000
  while (!fn() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20))
  return fn()
}

test('two tasks of one goal run on different CLIs and models; a running one cannot be discarded', async () => {
  const repo = path.join(root, 'repo')
  fs.mkdirSync(repo)
  git(repo, 'init', '-b', 'main')
  git(repo, 'config', 'user.name', 'AXIO Test')
  git(repo, 'config', 'user.email', 'axio-test@example.com')
  fs.writeFileSync(path.join(repo, 'README.md'), 'base\n')
  git(repo, 'add', '-A')
  git(repo, 'commit', '-m', 'init')

  const gate = path.join(root, 'open-gate')
  const fake = (id) => script(`fake-${id}.mjs`, `
import fs from 'node:fs'
while (!fs.existsSync(${JSON.stringify(gate)})) await new Promise((r) => setTimeout(r, 20))
const leaked = Object.keys(process.env).filter((name) => name.startsWith('AXIO_'))
if (leaked.length > 0) throw new Error('bridge settings reached the CLI: ' + leaked)
const args = process.argv.slice(2)
if (!args.some((arg) => arg.includes('Work only inside the current directory'))) throw new Error('no scope in the prompt')
fs.writeFileSync('${id}.txt', '${id}:' + args[args.indexOf('--model') + 1])
`)
  const registry = new ExecutorRegistry()
  registry.register(new ClaudeCodeAdapter({ binary: fake('claude-code') }))
  registry.register(new OpenCodeAdapter({ binary: fake('opencode'), defaultModel: 'vendor/m', allowedModels: ['vendor/*'] }))
  const home = path.join(root, 'home')
  const store = new BridgeStore(home)
  store.load()
  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: { cliEntry: 'controlled', isAlive: () => false, dispose: async () => {} },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo, hubWork: path.join(home, 'hub') },
    isolation: isolationEvidence(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(home, 'dsh'), AXIO_AGENTS_HOME: path.join(home, 'agents') }, scratchRoot: home, ensureDir: true })),
    scratchRoot: home,
    maxWorkers: 2,
    workspaceMode: 'worktree',
    retainWorktree: true,
    executorRegistry: registry,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  const part = (agent, model) => ({
    name: agent,
    kind: 'single-file-write',
    complexity: 'focused',
    preferredAgent: agent,
    // The OpenCode task names no model, so it runs on the adapter's default.
    spec: { description: agent, ...(agent === 'opencode' ? {} : { model }), writes: [{ path: `${agent}.txt`, content: `${agent}:${model}` }], verifyChecks: [{ type: 'contains', path: `${agent}.txt`, text: `${agent}:${model}` }] },
  })
  const savedHome = process.env.AXIO_HOME
  process.env.AXIO_HOME = home
  const { tasks } = engine.acceptGoal({ goalId: 'mixed', text: 'mixed', parts: [part('claude-code', 'opus'), part('opencode', 'vendor/m')] })
  try {
    assert.equal(await until(() => tasks.every((t) => t.status === 'running')), true)
    assert.throws(() => engine.discardTask(tasks[0].taskId), { code: 'TASK_ACTIVE' })
    const { status } = tasks[0]
    tasks[0].status = 'accepted'
    assert.throws(() => engine.discardTask(tasks[0].taskId), { code: 'TASK_ACTIVE' }, 'a task that waits to run again keeps its worktree')
    tasks[0].status = status
    assert.equal(fs.existsSync(tasks[0].workspace.dir), true)
  } finally {
    fs.writeFileSync(gate, '')
    if (savedHome === undefined) delete process.env.AXIO_HOME
    else process.env.AXIO_HOME = savedHome
  }
  assert.equal(await until(() => tasks.every((t) => t.status === 'done')), true, tasks.map((t) => `${t.status}: ${t.statusReason}`).join('; '))

  const projected = buildOrchestrationProjection(readEventsFile(store.eventsPath)).tasks
  assert.deepEqual(projected.map((t) => [t.executor.id, t.cli?.model]), [['claude-code', 'opus'], ['opencode', 'vendor/m']])

  await Promise.allSettled([...engine.operations])
  assert.equal(engine.discardTask(tasks[0].taskId).discarded, true)
  assert.equal(fs.existsSync(tasks[0].workspace.dir), false)
})
