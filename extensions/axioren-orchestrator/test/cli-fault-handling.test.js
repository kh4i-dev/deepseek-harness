// Faults around running workers: stopping, run limit, hidden errors, bridge crashes, unsafe shims, and goals for another project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  createAdmissionPort, createBridgeEnginePorts, createBridgeRuntimePort, createBridgeStorePorts,
  createCommandPlane, createHandoffPorts, createRolePolicy,
} from '../src/command-plane/index.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { BridgeEngine } from '../src/engine.js'
import { OpenCodeAdapter } from '../src/executors/adapters/opencode.js'
import { ExecutorRegistry } from '../src/executors/registry.js'
import { isolationEvidence, resolveDshIsolation } from '../src/isolation.js'
import { NimClient } from '../src/nim-client.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { createBridgeHandler } from '../src/routes.js'
import { BridgeStore, foldEvents } from '../src/store.js'

const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-cli-fault-'))
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
const windowsOnly = { skip: process.platform !== 'win32' }

// FILE=<name> writes that file; HANG starts a grandchild that shares the pipes, then never exits.
// ONCE=<id> hangs on its first run only; STDERR exits 1 with a message; MODELERR reports an error but exits 0.
// LEAVE finishes its work but leaves a background process that shares the pipes.
// VITEST does the same with a Vitest file. REFUSED reports that the model refused and the next try is 10 minutes away; WAITS the same for 1 second, then works.
// PROMPT writes the prompt it was given.
// SELFTEST writes a test file whose assertion only holds once the prompt carries repair feedback.
const fakeCli = path.join(root, 'fake-cli.mjs')
fs.writeFileSync(fakeCli, `
import fs from 'node:fs'
import { spawn } from 'node:child_process'
const args = process.argv.slice(2)
if (args.includes('--version')) { console.log('1.0.0'); process.exit(0) }
const prompt = args.at(-1)
const once = /ONCE=(\\S+)/.exec(prompt)
const firstRun = once && !fs.existsSync(new URL('once-' + once[1], import.meta.url))
if (firstRun) fs.writeFileSync(new URL('once-' + once[1], import.meta.url), '')
if (prompt.includes('STDERR')) {
  console.error('\\u001b[31m401 Unauthorized\\u001b[0m: bad key sk-abcdefghijklmnop')
  process.exit(1)
}
if (prompt.includes('MODELERR')) {
  console.log(JSON.stringify({ type: 'error', error: { name: 'APIError', data: { message: 'model not found' } } }))
  process.exit(0)
}
const quota = /QUOTA=(\\S+)/.exec(prompt)?.[1]
if (quota) {
  const model = args[args.indexOf('--model') + 1]
  fs.appendFileSync(new URL('asked-' + quota, import.meta.url), model + '\\n')
  const refusals = {
    'opencode-go': { type: 'provider.go-limit', message: 'OpenCode Go weekly usage limit reached.', status: 429, retryAfterMs: 7_200_000 },
    opencode: { type: 'provider.go-active', message: 'OpenCode Go is active. Switch to an OpenCode Go model to keep going.', status: 429 },
  }
  const error = refusals[model.split('/')[0]]
  if (error && !(quota.includes('freeok') && model.endsWith('-free'))) {
    console.log(JSON.stringify({ type: 'error', timestamp: Date.now(), error }))
    process.exit(1)
  }
}
if (/REFUSED|WAITS/.test(prompt)) {
  const wait = prompt.includes('REFUSED') ? 600_000 : 1000
  const modelIndex = args.indexOf('--model')
  const chosenModel = modelIndex >= 0 ? args[modelIndex + 1] : ''
  if (wait > 1000 && prompt.includes('REFUSEDONCE') && chosenModel === 'vendor/second') {
    const file = /FILE=(\\S+)/.exec(prompt)?.[1] ?? 'g1.txt'
    fs.writeFileSync(file, 'OK')
    process.exit(0)
  }
  console.log(JSON.stringify({ type: 'retry', attempt: 2, nextRetryAt: Date.now() + wait, error: { type: 'provider.go-active', message: 'Go is active. Switch to a Go model.', status: 429 } }))
  if (wait > 1000) setInterval(() => {}, 1000)
}
if (prompt.includes('PROMPT')) {
  fs.writeFileSync('prompt.txt', prompt)
  process.exit(0)
}
if (prompt.includes('ENVCHECK')) {
  fs.writeFileSync('own.test.mjs', "import test from 'node:test'\\nimport assert from 'node:assert'\\ntest('task env', () => { assert.equal(process.env.DATABASE_URL, 'postgres://verify:verify@localhost:5432/verify'); assert.equal(process.env.AXIO_TEST_SECRET_KEY, undefined) })\\n")
  process.exit(0)
}
if (prompt.includes('SELFTEST')) {
  const value = /REPAIR FEEDBACK[\\s\\S]*broken on purpose/.test(prompt) ? 1 : 2
  fs.writeFileSync('own.test.mjs', "import test from 'node:test'\\nimport assert from 'node:assert'\\ntest('broken on purpose', () => { assert.equal(" + value + ", 1) })\\n")
  process.exit(0)
}
if (prompt.includes('VITEST')) {
  const value = /REPAIR FEEDBACK[\\s\\S]*broken on purpose/.test(prompt) ? 1 : 2
  fs.writeFileSync('own.test.ts', "import { expect, test } from 'vitest'\\ntest('broken on purpose', () => { expect(" + value + ").toBe(1) })\\n")
  process.exit(0)
}
if (prompt.includes('LEAVE')) {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit', detached: true })
  fs.writeFileSync(new URL('left.pid', import.meta.url), String(child.pid))
  fs.writeFileSync('left.txt', 'OK')
  process.exit(0)
}
if (!firstRun && !prompt.includes('REFUSEDONCE')) fs.writeFileSync('argv.json', JSON.stringify(args))
if (firstRun) {
  setInterval(() => {}, 1000)
} else if (prompt.includes('REFUSED')) {
  // Stays alive until it is stopped.
} else if (prompt.includes('HANG')) {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' })
  fs.writeFileSync('grandchild.pid', String(child.pid))
  setInterval(() => {}, 1000)
} else {
  fs.rmSync('argv.json')
  fs.writeFileSync(/FILE=(\\S+)/.exec(prompt)[1], 'OK')
}
`)

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim()
const isAlive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
async function until(fn, ms = 15_000) {
  const deadline = Date.now() + ms
  while (!fn() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20))
  return fn()
}
const readPid = (dir) => { try { return Number(fs.readFileSync(path.join(dir, 'grandchild.pid'), 'utf8')) || null } catch { return null } }

function makeRepo(name) {
  const dir = path.join(root, name)
  fs.mkdirSync(dir)
  git(dir, 'init', '-b', 'main')
  git(dir, 'config', 'user.name', 'AXIO Test')
  git(dir, 'config', 'user.email', 'axio-test@example.com')
  fs.writeFileSync(path.join(dir, 'README.md'), `${name}\n`)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-m', 'init')
  return dir
}

function makeHost(t, name, { workspaceMode = 'worktree', env = {}, callModel = null, repo = makeRepo(`${name}-a`), journal = null, allowedModels = undefined } = {}) {
  const home = path.join(root, `${name}-home`)
  const registry = new ExecutorRegistry()
  registry.register(new OpenCodeAdapter({ binary: fakeCli, allowedModels }))
  if (journal) {
    fs.mkdirSync(home)
    fs.writeFileSync(path.join(home, 'events.jsonl'), journal)
  }
  const store = new BridgeStore(home)
  store.load()
  const dshExecutor = { cliEntry: 'controlled', isAlive: () => false, kill: () => {}, children: new Map(), dispose: async () => {} }
  const engine = new BridgeEngine({
    store,
    dshExecutor,
    dispatcherExecutor: callModel && new DispatcherExecutor({ policy: resolvePolicyConfig({ dirs: { workRoot: path.join(home, 'work'), dshWork: repo }, scratchRoot: home }), workDir: repo, callModel }),
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    isolation: isolationEvidence(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(home, 'dsh'), AXIO_AGENTS_HOME: path.join(home, 'agents') }, scratchRoot: home, ensureDir: true })),
    scratchRoot: home,
    maxWorkers: 2,
    workspaceMode,
    retainWorktree: true,
    executorRegistry: registry,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop', ...env },
  })
  t.after(async () => { await engine.stop(); store.close() })
  const plane = createCommandPlane({
    ...createBridgeStorePorts(store),
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor, engine }),
    ...createHandoffPorts(store, (taskId) => engine.activeByoaHandles.has(taskId) || engine.activeLoopRuns.has(taskId)),
    policy: createRolePolicy({ roles: ['supervisor'] }),
  })
  const handler = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: name })
  const post = (pathname, body) => handler({ method: 'POST', pathname, query: new URLSearchParams(), body })
  let requests = 0
  const command = (type, payload) => plane.execute({
    command: type,
    payload: { requestId: `${name}-request-${++requests}`, ...payload },
    principal: { authenticated: true, role: 'supervisor', id: 'operator' },
  })
  const goal = (goalId, description, cwd) => post('/goal', { goalId, text: goalId, cwd, parts: [part(goalId, description)] })
  const startHanging = async (goalId) => {
    const res = await goal(goalId, 'HANG')
    const task = store.getTask(res.body.tasks[0].taskId)
    await until(() => task.workspace?.dir && readPid(task.workspace.dir))
    return { task, pids: [task.byoa.pid, readPid(task.workspace.dir)] }
  }
  const journalText = () => fs.readFileSync(path.join(home, 'events.jsonl'), 'utf8')
  const orchestration = async (query = {}) => (await handler({ method: 'GET', pathname: '/orchestration', query: new URLSearchParams(query), body: {} })).body
  return { repo, store, engine, post, orchestration, command, goal, startHanging, journalText }
}

const part = (name, description) => ({
  name,
  kind: 'single-file-write',
  complexity: 'focused',
  preferredAgent: 'opencode',
  spec: { description, writes: [{ path: `${name}.txt`, content: 'OK' }], verifyChecks: [{ type: 'contains', path: `${name}.txt`, text: 'OK' }] },
})

for (const [type, payload] of [
  ['worker.stop', (task) => ({ taskId: task.taskId, expectedFence: task.attempts })],
  ['task.cancel', (task) => ({ taskId: task.taskId })],
  ['runtime.emergencyStop', () => ({ confirm: true, reason: 'operator emergency' })],
]) {
  test(`${type} ends a running CLI agent and everything it started`, windowsOnly, async (t) => {
    const host = makeHost(t, type.replace('.', '-'))
    const { task, pids } = await host.startHanging('g1')
    assert.deepEqual(pids.map(isAlive), [true, true])

    const res = await host.command(type, payload(task))
    assert.equal(res.code, 'OK', JSON.stringify(res))
    assert.equal(await until(() => !pids.some(isAlive), 5000), true, 'a process survived the stop')
    assert.equal(task.status, 'blocked')
    assert.match(task.statusReason, /cancelled by operator/)
    assert.equal(task.attempts, 1)
  })
}

test('a worker whose model refuses it for a long time is stopped and says why', windowsOnly, async (t) => {
  const host = makeHost(t, 'model-refused')
  const res = await host.goal('g1', 'REFUSED', host.repo)
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true, 'the worker kept its slot')
  assert.equal(task.status, 'blocked')
  assert.match(task.statusReason, /HTTP 429: Go is active\. Switch to a Go model\./)
  assert.equal(task.attempts, 1)
  assert.equal(await until(() => !isAlive(task.byoa.pid), 5000), true, 'the CLI survived')
  assert.match(host.journalText(), /"type":"retry"/)
})

test('a short model refusal leaves the CLI to retry by itself', async (t) => {
  const host = makeHost(t, 'model-waits')
  const res = await host.goal('g1', 'WAITS FILE=g1.txt', host.repo)
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.match(host.journalText(), /"type":"retry"/)
})

test('a refused model falls back to the next allowed model without using another attempt', async (t) => {
  const host = makeHost(t, 'model-fallback', { allowedModels: null, env: { AXIO_OPENCODE_FALLBACK_MODELS: 'vendor/second' } })
  const base = part('g1', 'REFUSEDONCE FILE=g1.txt')
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [{ ...base, spec: { ...base.spec, model: 'vendor/first' } }] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 1)
  assert.equal(task.modelFallback.current, 'vendor/second')
  assert.match(host.journalText(), /"type":"axio\.task\.model\.fallback"/)
  assert.match(host.journalText(), /"to":"vendor\/second"/)
})

test('a paid fallback model is not used unless the operator opts in', async (t) => {
  const host = makeHost(t, 'model-fallback-paid', { allowedModels: null, env: { AXIO_OPENCODE_FALLBACK_MODELS: 'paid:vendor/paid' } })
  const base = part('g1', 'REFUSEDONCE FILE=g1.txt')
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [{ ...base, spec: { ...base.spec, model: 'vendor/first' } }] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'blocked')
  assert.match(task.statusReason, /refused by its model/)
  assert.doesNotMatch(host.journalText(), /"type":"axio\.task\.model\.fallback"/)
})

/** Run one goal whose fake CLI refuses models by quota group, and return the settled task. */
async function quotaGoal(host, goalId, quota, model) {
  const base = part(goalId, `QUOTA=${quota} FILE=${goalId}.txt`)
  const res = await host.post('/goal', { goalId, text: goalId, cwd: host.repo, parts: [{ ...base, spec: { ...base.spec, model } }] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  return task
}
const askedModels = (quota) => fs.readFileSync(path.join(root, `asked-${quota}`), 'utf8').trim().split('\n')

test('a used-up plan falls back without a retry event, and later goals skip the whole plan', async (t) => {
  const env = { AXIO_OPENCODE_FALLBACK_MODELS: 'paid:opencode-go/second,opencode/one-free', AXIO_MODEL_FALLBACK_ALLOW_PAID: '1' }
  const host = makeHost(t, 'quota-group', { env })
  const first = await quotaGoal(host, 'g1', 'group-freeok', 'opencode-go/first')
  assert.equal(first.status, 'done', first.statusReason)
  assert.equal(first.attempts, 1)
  assert.equal(first.modelFallback.current, 'opencode/one-free')
  assert.deepEqual(askedModels('group-freeok'), ['opencode-go/first', 'opencode/one-free'])

  const second = await quotaGoal(host, 'g2', 'group-freeok', 'opencode-go/third')
  assert.equal(second.status, 'done', second.statusReason)
  assert.deepEqual(askedModels('group-freeok'), ['opencode-go/first', 'opencode/one-free', 'opencode/one-free'])
  assert.match(host.journalText(), /cooling down after an earlier refusal/)

  // A restart rebuilds the same cooldowns from the journal.
  const events = host.journalText().trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(foldEvents(events).modelCooldowns, host.store.state.modelCooldowns)
})

test('when every allowed model is out of quota the task says so and a new goal still asks its own model', async (t) => {
  const host = makeHost(t, 'quota-none', { env: { AXIO_OPENCODE_FALLBACK_MODELS: 'opencode/one-free,opencode/two-free' } })
  const first = await quotaGoal(host, 'g1', 'none', 'opencode-go/first')
  assert.equal(first.status, 'blocked')
  assert.equal(first.attempts, 1)
  assert.match(first.statusReason, /refused by its model.*OpenCode Go is active/)
  assert.deepEqual(askedModels('none'), ['opencode-go/first', 'opencode/one-free'])

  const second = await quotaGoal(host, 'g2', 'none', 'opencode-go/first')
  assert.equal(second.status, 'blocked')
  assert.match(second.statusReason, /try again at \d{4}-.*weekly usage limit reached/)
  assert.deepEqual(askedModels('none'), ['opencode-go/first', 'opencode/one-free', 'opencode-go/first'])
})

test('a model outside the allowed list never runs, as the task model or as a fallback', async (t) => {
  const env = { AXIO_OPENCODE_FALLBACK_MODELS: 'openrouter/pay-per-use,opencode/one-free' }
  const host = makeHost(t, 'allowed-models', { env })
  const refused = await quotaGoal(host, 'g1', 'outside-freeok', 'openrouter/pay-per-use')
  assert.equal(refused.status, 'blocked')
  assert.match(refused.statusReason, /BYOA_MODEL_NOT_ALLOWED: openrouter\/pay-per-use .*AXIO_OPENCODE_ALLOWED_MODELS/)
  assert.equal(fs.existsSync(path.join(root, 'asked-outside-freeok')), false)

  const moved = await quotaGoal(host, 'g2', 'skip-freeok', 'opencode-go/first')
  assert.equal(moved.status, 'done', moved.statusReason)
  assert.deepEqual(askedModels('skip-freeok'), ['opencode-go/first', 'opencode/one-free'])
})

test('the orchestration view lists open cooldowns, but not in a replay', async (t) => {
  const host = makeHost(t, 'cooldown-view')
  assert.deepEqual((await host.orchestration()).modelCooldowns, [])
  await quotaGoal(host, 'g1', 'view-freeok', 'opencode-go/first')
  const [entry, ...rest] = (await host.orchestration()).modelCooldowns
  assert.deepEqual(rest, [])
  assert.deepEqual({ ...entry, until: null }, { agent: 'opencode', models: 'opencode-go/*', until: null, code: 'provider.go-limit' })
  assert.ok(Date.parse(entry.until) > Date.now())
  assert.deepEqual((await host.orchestration({ seq: '1' })).modelCooldowns, [])
})

const selfTestPart = (extra = {}) => ({
  name: 'own', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'opencode',
  spec: { description: 'SELFTEST', writes: [{ path: 'own.test.mjs', content: '', unpinned: true }], verifyChecks: [{ type: 'file-exists', path: 'own.test.mjs' }], ...extra },
})

test('a CLI worker whose own test fails is told why and repairs it once', async (t) => {
  const host = makeHost(t, 'selftest-repair')
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [selfTestPart()] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 2)
  assert.deepEqual(task.verify.results.map((r) => [r.type, r.ok]), [['file-exists', true], ['node-test', true]])
})

test('a CLI worker is told which files it may write', async (t) => {
  const host = makeHost(t, 'allowed-files')
  const writes = ['prompt.txt', 'other.txt'].map((file) => ({ path: file, content: '', unpinned: true }))
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [{ ...part('g1', 'PROMPT'), spec: { description: 'PROMPT', writes, verifyChecks: [{ type: 'file-exists', path: 'prompt.txt' }] } }] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  const prompt = fs.readFileSync(path.join(task.workspace.dir, 'prompt.txt'), 'utf8')
  assert.match(prompt, /Create or change only these files; [^\n]*: prompt\.txt, other\.txt\n/)
})

test('a task-declared env reaches its verification test without bridge secrets', async (t) => {
  process.env.AXIO_TEST_SECRET_KEY = 'hidden'
  t.after(() => { delete process.env.AXIO_TEST_SECRET_KEY })
  const host = makeHost(t, 'verify-env')
  const envPart = { name: 'own', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'opencode', spec: { description: 'ENVCHECK', env: { DATABASE_URL: 'postgres://verify:verify@localhost:5432/verify' }, writes: [{ path: 'own.test.mjs', content: '', unpinned: true }], verifyChecks: [{ type: 'file-exists', path: 'own.test.mjs' }] } }
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [envPart] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.deepEqual(task.verify.results.map((r) => [r.type, r.ok]), [['file-exists', true], ['node-test', true]])
})

test('a worker whose own test still fails is not reported as done', async (t) => {
  const host = makeHost(t, 'selftest-reject')
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [selfTestPart({ maxReviewerRepairs: 0 })] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'failed')
  assert.equal(task.verdict, 'rejected')
})

// Stands in for the Vitest of the project: fails when the file holds the wrong value.
function makeVitestRepo(name) {
  const repo = makeRepo(name)
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n')
  git(repo, 'add', '-A')
  git(repo, 'commit', '-m', 'ignore packages')
  fs.mkdirSync(path.join(repo, 'node_modules/vitest'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'node_modules/vitest/vitest.mjs'), "import fs from 'node:fs'\nif (fs.readFileSync(process.argv.at(-1), 'utf8').includes('expect(2)')) { console.log('Failed Tests 1\\nFAIL broken on purpose'); process.exit(1) }\n")
  return repo
}
const vitestPart = { name: 'own', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'opencode', spec: { description: 'VITEST', writes: [{ path: 'own.test.ts', content: '', unpinned: true }], verifyChecks: [{ type: 'file-exists', path: 'own.test.ts' }] } }

for (const [enabled, attempts, types] of [['1', 2, ['file-exists', 'vitest']], [undefined, 1, ['file-exists']]]) {
  test(`a worker's Vitest file ${enabled ? 'is run and repaired once with AXIO_VERIFY_VITEST=1' : 'is not run by default'}`, async (t) => {
    const name = `vitest-${enabled ? 'on' : 'off'}`
    const host = makeHost(t, name, { repo: makeVitestRepo(`${name}-a`), env: enabled ? { AXIO_VERIFY_VITEST: enabled } : {} })
    const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [vitestPart] })
    const task = host.store.getTask(res.body.tasks[0].taskId)
    assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
    assert.equal(task.status, 'done', task.statusReason)
    assert.equal(task.attempts, attempts)
    assert.deepEqual(task.verify.results.map((r) => r.type), types)
    assert.equal(task.verify.results.every((r) => r.ok && r.conclusive !== false), true, JSON.stringify(task.verify.results))
    assert.equal(fs.existsSync(path.join(host.repo, 'node_modules/vitest/vitest.mjs')), true)
  })
}

// Stands in for the project's compiler: reports an error in own.ts while it holds the wrong value.
function makeTypesRepo(name) {
  const repo = makeRepo(name)
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n')
  fs.writeFileSync(path.join(repo, 'tsconfig.json'), '{}\n')
  git(repo, 'add', '-A')
  git(repo, 'commit', '-m', 'types')
  fs.mkdirSync(path.join(repo, 'node_modules/typescript/bin'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'node_modules/typescript/bin/tsc'), "const fs = require('node:fs')\nif (fs.readFileSync('own.test.ts', 'utf8').includes('expect(2)')) { console.log('own.test.ts(1,1): error TS2322: broken on purpose'); process.exit(2) }\n")
  return repo
}
for (const [enabled, attempts, types] of [['1', 2, ['file-exists', 'types']], [undefined, 1, ['file-exists']]]) {
  test(`a worker's type errors ${enabled ? 'are repaired once with AXIO_VERIFY_TYPES=1' : 'are not checked by default'}`, async (t) => {
    const name = `types-${enabled ? 'on' : 'off'}`
    const host = makeHost(t, name, { repo: makeTypesRepo(`${name}-a`), env: enabled ? { AXIO_VERIFY_TYPES: enabled } : {} })
    const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [vitestPart] })
    const task = host.store.getTask(res.body.tasks[0].taskId)
    assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
    assert.equal(task.status, 'done', task.statusReason)
    assert.equal(task.attempts, attempts)
    assert.deepEqual(task.verify.results.map((r) => r.type), types)
  })
}

test('a worker whose type errors are requested by the task are repaired without environment flags', async (t) => {
  const name = 'types-task-on'
  const host = makeHost(t, name, { repo: makeTypesRepo(`${name}-a`) })
  const flagged = { ...vitestPart, spec: { ...vitestPart.spec, verify: { types: true } } }
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [flagged] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 2)
  assert.deepEqual(task.verify.results.map((r) => r.type), ['file-exists', 'types'])
})

test('a worker whose Vitest file is requested by the task is repaired without environment flags', async (t) => {
  const name = 'vitest-task-on'
  const host = makeHost(t, name, { repo: makeVitestRepo(`${name}-a`) })
  const flagged = { ...vitestPart, spec: { ...vitestPart.spec, verify: { vitest: true } } }
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [flagged] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 2)
  assert.deepEqual(task.verify.results.map((r) => r.type), ['file-exists', 'vitest'])
})

test('a task can opt out of an environment-enabled check', async (t) => {
  const name = 'types-task-off'
  const host = makeHost(t, name, { repo: makeTypesRepo(`${name}-a`), env: { AXIO_VERIFY_TYPES: '1' } })
  const flagged = { ...vitestPart, spec: { ...vitestPart.spec, verify: { types: false } } }
  const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [flagged] })
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => ['done', 'failed', 'blocked'].includes(task.status)), true)
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 1)
  assert.deepEqual(task.verify.results.map((r) => r.type), ['file-exists'])
})

const dispatcherPart = (name) => ({ ...part(name, 'write the file'), preferredAgent: 'axio-dispatcher' })
const writeTurn = (name) => ({
  httpStatus: 200, id: 'call', usage: { total_tokens: 5 }, elapsedMs: 1,
  message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: `${name}.txt`, content: 'OK' }) } }] },
})
const finalTurn = { httpStatus: 200, id: 'call', usage: { total_tokens: 5 }, elapsedMs: 1, message: { role: 'assistant', content: 'done' } }

for (const [type, payload] of [
  ['worker.stop', (task) => ({ taskId: task.taskId, expectedFence: task.attempts })],
  ['runtime.emergencyStop', () => ({ confirm: true, reason: 'operator emergency' })],
]) {
  for (const architect of [false, true]) {
    test(`${type} ends an axio-dispatcher loop whose model never answers${architect ? ' (architect call)' : ''}`, async (t) => {
      let calls = 0
      const host = makeHost(t, `loop-${type.replace('.', '-')}-${architect}`, { callModel: () => { calls += 1; return new Promise(() => {}) } })
      const loopPart = dispatcherPart('g1')
      if (architect) loopPart.spec.dispatcher = { architect: true, fallbackModels: ['other'] }
      const res = await host.post('/goal', { goalId: 'g1', text: 'g1', cwd: host.repo, parts: [loopPart] })
      const task = host.store.getTask(res.body.tasks[0].taskId)
      assert.equal(await until(() => calls === 1), true, task.statusReason)

      const out = await host.command(type, payload(task))
      assert.equal(out.code, 'OK', JSON.stringify(out))
      assert.equal(task.status, 'blocked')
      assert.match(task.statusReason, /cancelled by operator/)
      assert.equal(calls, 1, 'a stopped loop must not call another model')
      assert.equal(host.engine.activeLoopRuns.size, 0)
    })
  }
}

test('a loop that will not end keeps the emergency stop incomplete', async () => {
  const runtime = createBridgeRuntimePort({
    store: { getTask: () => null, state: { tasks: [] } },
    dshExecutor: { kill() {}, isAlive: () => false },
    engine: { activeLoopRuns: new Map([['t1', { attemptId: 1 }]]), stopLoopRun: () => new Promise(() => {}) },
    byoaStopTimeoutMs: 20,
  })
  assert.equal((await runtime.inspectWorker({ taskId: 't1' })).state, 'running')
  assert.equal((await runtime.drain()).pending, 1)
  assert.equal((await runtime.stop({ handleId: 'loop:t1:1', taskId: 't1' })).stopped, false)
  assert.equal((await runtime.releaseOwned()).failed.length, 1)
})

test('a restart keeps the unfinished files of a stopped task', async (t) => {
  const first = makeHost(t, 'stopped')
  const { task } = await first.startHanging('s1')
  const draft = path.join(task.workspace.dir, 'draft.txt')
  fs.writeFileSync(draft, 'half done')
  assert.equal((await first.command('worker.stop', { taskId: task.taskId, expectedFence: task.attempts })).code, 'OK')
  await until(() => task.status === 'blocked')
  const journal = fs.readFileSync(path.join(root, 'stopped-home', 'events.jsonl'))

  const second = makeHost(t, 'stopped-2', { repo: first.repo, journal })
  // A real restart uses the same home, so the cleanup at start looks at the same folders.
  second.engine.allocator.worktreesRoot = first.engine.allocator.worktreesRoot
  await second.engine.recoverOnBoot()
  assert.equal(second.store.getTask(task.taskId).status, 'blocked')
  assert.equal(fs.existsSync(draft), true)
})

test('a CLI that leaves a background process behind still finishes when it exits', async (t) => {
  const adapter = new OpenCodeAdapter({ binary: fakeCli, allowedModels: null, cancelGraceMs: 100 })
  const cwd = makeRepo('leave')
  const run = await adapter.start({ prompt: 'LEAVE', cwd, timeoutMs: 8000 })
  t.after(() => { try { process.kill(Number(fs.readFileSync(path.join(root, 'left.pid'), 'utf8'))) } catch { /* already gone */ } })
  const exit = await run.exitPromise
  assert.equal(exit.timedOut, undefined, exit.error)
  assert.equal(exit.ok, true)
})

test('a CLI that will not exit does not hold back later commands', async () => {
  const task = { taskId: 't1', goalId: 'g1', status: 'running', executor: 'opencode' }
  const ports = createBridgeEnginePorts({
    store: { eventsSince: () => [], eventSeq: 0 },
    engine: { dispatchTask() {}, activeByoaHandles: new Map([['t1', { runId: 'r1', handle: { pid: 1 } }]]), cancelTask: () => new Promise(() => {}) },
    byoaStopTimeoutMs: 20,
  })
  assert.equal((await ports.engine.cancel({ task })).accepted, false)
})

test('stopping an axio-core loop drops its waiting model call', async (t) => {
  const host = makeHost(t, 'core')
  const adapter = host.engine.axioCore
  const run = adapter.execute({ taskId: 't1', goalId: 'g1', spec: {} }, { cwd: host.repo, mode: 'direct', stubProvider: { complete: () => new Promise(() => {}) } })
  assert.equal(adapter.requestCancel('t1').requested, true)
  const out = await run
  assert.equal(out.ok, false)
  assert.equal(out.stoppedBy, 'cancelled')
  assert.equal(adapter.requestCancel('t1').requested, false)
})

test('a stop during the last axio-core call aborts the request and is not reported as done', async (t) => {
  const host = makeHost(t, 'core-late')
  const adapter = host.engine.axioCore
  let signal = null
  const run = await adapter.execute({ taskId: 't2', goalId: 'g1', spec: {} }, { cwd: host.repo, mode: 'direct', stubProvider: { complete: async (input) => {
    signal = input.signal
    // Reading the answer is the last thing the loop does, so only its result can carry this stop.
    return { text: 'ok', toolCalls: [], get usage() { adapter.requestCancel('t2'); return { totalTokens: 7 } } }
  } } })
  assert.equal(signal.aborted, true)
  assert.equal(run.ok, false)
  assert.equal(run.stoppedBy, 'cancelled')
  assert.equal(run.stats.tokensUsed, 7)
})

test('a model client never runs more requests at once than its limit', async (t) => {
  let running = 0
  let peak = 0
  t.mock.method(globalThis, 'fetch', async () => {
    running += 1
    peak = Math.max(peak, running)
    await new Promise((resolve) => setImmediate(resolve))
    running -= 1
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 })
  })
  const nim = new NimClient({ apiKey: 'test-only-dummy', maxConcurrent: 1 })
  // Each caller asks again at once, which used to slip in before the woken waiter was counted.
  const caller = async () => { for (let i = 0; i < 5; i += 1) await nim.chat({ messages: [] }) }
  await Promise.all([caller(), caller(), caller()])
  assert.equal(peak, 1)
  assert.equal(nim.inFlight, 0)
})

test('a model that failed for a while is used again after the cooldown', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  let status = 429
  let requests = 0
  t.mock.method(globalThis, 'fetch', async () => {
    requests += 1
    return new Response(JSON.stringify(status === 200 ? { choices: [{ message: { content: 'ok' } }] } : { detail: 'busy' }), { status })
  })
  const nim = new NimClient({ apiKey: 'test-only-dummy', circuitThreshold: 1, circuitCooldownMs: 5000 })
  await assert.rejects(nim.chat({ messages: [] }), /after 1 consecutive errors \(HTTP 429: busy\)/)
  await assert.rejects(nim.chat({ messages: [] }), /HTTP 429: busy/)
  assert.equal(requests, 1, 'an open circuit must not reach the network')

  t.mock.timers.tick(5000)
  status = 200
  assert.equal((await nim.chat({ messages: [] })).message.content, 'ok')
  assert.equal(nim.consecutiveErrors, 0)
})

test('a rejected request does not close a model for other tasks', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ detail: 'context too long' }), { status: 400 }))
  const nim = new NimClient({ apiKey: 'test-only-dummy' })
  for (let i = 0; i < 4; i += 1) await assert.rejects(nim.chat({ messages: [] }), /context too long/)
  assert.equal(nim.circuitOpen, false)
})

test('an aborted model request is neither retried nor counted against the provider', async (t) => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => {
    requests += 1
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  })
  const nim = new NimClient({ apiKey: 'test-only-dummy' })
  const controller = new AbortController()
  const call = nim.chat({ messages: [], signal: controller.signal })
  await until(() => requests === 1)
  controller.abort(new Error('cancelled by operator'))
  await assert.rejects(call, /cancelled by operator/)
  assert.equal(requests, 1)
  assert.equal(nim.consecutiveErrors, 0)
})

for (const [mode, status, expected] of [
  ['STDERR', 'blocked', /exit code=1: 401 Unauthorized: bad key \*\*\*$/],
  ['MODELERR', 'failed', /opencode reported error: model not found$/],
]) {
  test(`the task status says why the CLI agent failed (${mode})`, async (t) => {
    const host = makeHost(t, `why-${mode}`)
    const task = host.store.getTask((await host.goal('why', mode)).body.tasks[0].taskId)
    assert.equal(await until(() => ['blocked', 'failed', 'done'].includes(task.status)), true)
    assert.equal(task.status, status)
    assert.match(task.statusReason, expected)
  })
}

/** Run a CLI task until it hangs, then return the journal a killed bridge would leave behind. */
async function crashMidRun(t, name) {
  const host = makeHost(t, name)
  const res = await host.goal('crash', `ONCE=${name} FILE=crash.txt`)
  const task = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => fs.existsSync(path.join(root, `once-${name}`))), true)
  return { repo: host.repo, taskId: task.taskId, pid: task.byoa.pid, journal: host.journalText(), killAgent: () => host.command('task.cancel', { taskId: task.taskId }) }
}

test('a bridge restart runs the interrupted CLI task again', async (t) => {
  const crash = await crashMidRun(t, 'restart')
  await crash.killAgent()
  const host = makeHost(t, 'restart-2', crash)
  await host.engine.recoverOnBoot()
  const task = host.store.getTask(crash.taskId)
  assert.equal(await until(() => task.status === 'done'), true, task.statusReason)
  assert.equal(task.attempts, 2)
  const owners = host.store.eventsSince(0, 100000).filter((e) => e.type === 'axio.task.loop.owner')
  assert.deepEqual(owners.map((e) => e.payload.stoppedBy ?? 'open'), ['open', 'bridge-restart', 'open', 'final'])
})

test('a bridge restart never starts a second agent beside one that is still alive', async (t) => {
  const crash = await crashMidRun(t, 'orphan')
  const host = makeHost(t, 'orphan-2', crash)
  await host.engine.recoverOnBoot()
  const task = host.store.getTask(crash.taskId)
  assert.equal(isAlive(crash.pid), true)
  assert.equal(task.status, 'blocked')
  assert.match(task.statusReason, new RegExp(`pid ${crash.pid}`))
  assert.equal(task.attempts, 1)
  await crash.killAgent()
})

test('a bridge restart finishes verifying a CLI task without running the agent again', async (t) => {
  const first = makeHost(t, 'verify')
  const id = (await first.goal('v', 'FILE=v.txt')).body.tasks[0].taskId
  assert.equal(await until(() => first.store.getTask(id).status === 'done'), true)
  const lines = first.journalText().split('\n')
  const cut = lines.findIndex((line) => line.includes('"axio.task.verify.started"')) + 1
  assert.ok(cut > 0)
  const host = makeHost(t, 'verify-2', { repo: first.repo, journal: `${lines.slice(0, cut + 1).join('\n')}\n` })
  const task = host.store.getTask(id)
  assert.equal(task.status, 'verifying')
  await host.engine.recoverOnBoot()
  assert.equal(task.status, 'done', task.statusReason)
  assert.equal(task.attempts, 1)
})

test('task.resume restarts a recovered task that dispatch was paused for', async (t) => {
  const crash = await crashMidRun(t, 'resume')
  await crash.killAgent()
  const host = makeHost(t, 'resume-2', crash)
  await host.engine.pauseDispatch({ reason: 'test' })
  await host.engine.recoverOnBoot()
  const task = host.store.getTask(crash.taskId)
  assert.equal(task.status, 'recovering')
  await host.engine.resumeDispatch({ reason: 'test' })
  const stale = await host.command('task.resume', { taskId: task.taskId, expectedFence: 9 })
  assert.equal(stale.code, 'STALE_FENCE')
  const out = await host.command('task.resume', { taskId: task.taskId, expectedFence: task.attempts })
  assert.equal(out.code, 'OK', JSON.stringify(out))
  assert.equal(await until(() => task.status === 'done'), true, task.statusReason)
})

test('a bridge restart runs the interrupted axio-dispatcher task again', async (t) => {
  let calls = 0
  const first = makeHost(t, 'loop-crash', { callModel: () => { calls += 1; return new Promise(() => {}) } })
  const res = await first.post('/goal', { goalId: 'g1', text: 'g1', cwd: first.repo, parts: [dispatcherPart('g1')] })
  const { taskId } = res.body.tasks[0]
  assert.equal(await until(() => calls === 1), true)
  const journal = first.journalText()
  await first.command('worker.stop', { taskId, expectedFence: 1 })

  const turns = [writeTurn('g1'), finalTurn]
  const host = makeHost(t, 'loop-crash-2', { repo: first.repo, journal, callModel: async () => turns.shift() })
  await host.engine.recoverOnBoot()
  const task = host.store.getTask(taskId)
  assert.equal(await until(() => task.status === 'done'), true, task.statusReason)
  assert.equal(task.attempts, 2)
})

test('after a restart a slow task does not hold back the recovery of the others', async (t) => {
  let calls = 0
  const first = makeHost(t, 'parallel-crash', { callModel: () => { calls += 1; return new Promise(() => {}) } })
  const res = await first.post('/goal', { goalId: 'g1', text: 'g1', cwd: first.repo, parts: [dispatcherPart('slow'), dispatcherPart('quick')] })
  const [slowId, quickId] = res.body.tasks.map((task) => task.taskId)
  assert.equal(await until(() => calls === 2), true)
  const journal = first.journalText()
  for (const taskId of [slowId, quickId]) await first.command('worker.stop', { taskId, expectedFence: 1 })

  const turns = [writeTurn('quick'), finalTurn]
  const callModel = (request) => (JSON.stringify(request).includes('slow.txt') ? new Promise(() => {}) : Promise.resolve(turns.shift()))
  const host = makeHost(t, 'parallel-crash-2', { repo: first.repo, journal, callModel })
  void host.engine.track(host.engine.recoverOnBoot())
  const quick = host.store.getTask(quickId)
  assert.equal(await until(() => quick.status === 'done'), true, quick.statusReason)
  const slow = host.store.getTask(slowId)
  assert.deepEqual([slow.status, slow.attempts], ['running', 2])
  await host.command('worker.stop', { taskId: slowId, expectedFence: 2 })
})

test('worker.stop reports failure when the CLI agent does not exit', async () => {
  const run = { attemptId: 1, handle: { pid: 1 } }
  const runtime = createBridgeRuntimePort({
    store: { getTask: () => null, state: { tasks: [] } },
    dshExecutor: { kill() {}, isAlive: () => false },
    engine: { activeByoaHandles: new Map([['t1', run]]), cancelTask: () => new Promise(() => {}) },
    byoaStopTimeoutMs: 20,
  })
  assert.equal((await runtime.inspectWorker({ taskId: 't1' })).state, 'running')
  assert.equal((await runtime.drain()).pending, 1)
  assert.equal((await runtime.stop({ handleId: 'byoa:t1:1', taskId: 't1' })).stopped, false)
  assert.equal((await runtime.releaseOwned()).failed.length, 1)
})

test('a CLI run past its limit is killed, blocked once, and frees its slot', windowsOnly, async (t) => {
  const host = makeHost(t, 'limit', { env: { AXIO_BYOA_TIMEOUT_MS: '2500' } })
  const { task, pids } = await host.startHanging('slow')
  assert.equal(await until(() => task.status === 'blocked'), true, task.statusReason)
  assert.match(task.statusReason, /AXIO_BYOA_TIMEOUT_MS/)
  assert.equal(task.attempts, 1)
  assert.equal(task.loopOwner.stoppedBy, 'timeout')
  assert.equal(await until(() => !pids.some(isAlive), 5000), true)

  const next = host.store.getTask((await host.goal('next', 'FILE=next.txt')).body.tasks[0].taskId)
  assert.equal(await until(() => next.status === 'done'), true, next.statusReason)
})

test('an invalid run limit refuses to start', (t) => {
  for (const value of ['0', '-1', 'abc', '99999999999']) {
    assert.throws(() => new BridgeEngine({
      store: new BridgeStore(path.join(root, 'bad-limit')),
      dshExecutor: {},
      dirs: { workRoot: root, dshWork: root },
      env: { AXIO_BYOA_TIMEOUT_MS: value },
    }), /AXIO_BYOA_TIMEOUT_MS/)
  }
})

test('a goal for another project is refused while a task runs, then runs in its own repo', windowsOnly, async (t) => {
  const host = makeHost(t, 'busy')
  const other = makeRepo('busy-b')
  const { task } = await host.startHanging('first')

  for (const [pathname, body] of [
    ['/goal', { goalId: 'second', text: 'x', cwd: other, parts: [part('second', 'FILE=second.txt')] }],
    ['/projects/select', { path: other }],
    ['/projects/select', { path: host.repo, workspaceMode: 'shared' }],
  ]) {
    const res = await host.post(pathname, body)
    assert.equal(res.status, 409, pathname)
    assert.equal(res.body.code, 'PROJECT_BUSY')
  }
  assert.equal(host.store.getGoal('second'), null)
  assert.equal(host.engine.dirs.dshWork, host.repo)

  await host.command('task.cancel', { taskId: task.taskId })
  const res = await host.goal('second', 'FILE=second.txt', other)
  const second = host.store.getTask(res.body.tasks[0].taskId)
  assert.equal(await until(() => second.status === 'done'), true, second.statusReason)
  assert.equal(second.workspace.repoDir, other)

  // Merging after the user moved on must still land in the task's own repo.
  assert.equal((await host.post('/projects/select', { path: host.repo })).status, 200)
  const merged = await host.command('task.merge', { taskId: second.taskId })
  assert.equal(merged.code, 'OK', JSON.stringify(merged))
  assert.equal(fs.readFileSync(path.join(other, 'second.txt'), 'utf8'), 'OK')
  assert.equal(fs.existsSync(path.join(host.repo, 'second.txt')), false)
})

for (const workspaceMode of ['worktree', 'shared']) {
  test(`a queued task waits for its own project instead of starting in the open one (${workspaceMode})`, async (t) => {
    const host = makeHost(t, `queued-${workspaceMode}`, { workspaceMode })
    const other = makeRepo(`queued-${workspaceMode}-b`)
    await host.engine.pauseDispatch({ reason: 'test' })
    const res = await host.goal('queued', 'FILE=queued.txt', host.repo)
    const task = host.store.getTask(res.body.tasks[0].taskId)
    assert.equal((await host.post('/projects/select', { path: other })).status, 200)
    await host.engine.resumeDispatch({ reason: 'test' })
    host.engine.scheduleReady()
    assert.equal(task.status, 'accepted')
    assert.match(task.statusReason, /waiting for project/)
    await host.engine.dispatchTask(task)
    assert.equal(task.status, 'accepted')

    assert.equal((await host.post('/projects/select', { path: host.repo })).status, 200)
    host.engine.scheduleReady()
    assert.equal(await until(() => task.status === 'done'), true, task.statusReason)
    assert.equal(fs.existsSync(path.join(other, 'queued.txt')), false)
    assert.equal(fs.existsSync(path.join(task.workspace?.dir ?? host.repo, 'queued.txt')), true)
  })
}

test('prompt text never reaches cmd.exe through a batch shim', windowsOnly, async () => {
  const dir = path.join(root, 'shims')
  fs.mkdirSync(dir)
  fs.copyFileSync(fakeCli, path.join(dir, 'cli.mjs'))
  const prompt = 'FILE=ok.txt & echo INJECTED> injected.txt & rem "%PATH%" ^'
  const runWith = (name, body) => {
    const shim = path.join(dir, name)
    fs.writeFileSync(shim, body)
    return new OpenCodeAdapter({ binary: shim, allowedModels: null })
  }

  const simple = runWith('simple.cmd', '@echo off\r\nnode "%~dp0\\cli.mjs" %*\r\n')
  assert.equal((await simple.detect()).available, true)
  assert.equal((await simple.start({ cwd: dir, prompt }).exitPromise).ok, true)
  assert.equal(fs.existsSync(path.join(dir, 'ok.txt')), true)

  for (const [name, body] of [
    ['fixed-args.cmd', '@echo off\r\nnode "%~dp0\\cli.mjs" --extra %*\r\n'],
    ['indirect.cmd', '@echo off\r\nset TOOL=node\r\n%TOOL% "%~dp0\\cli.mjs" %*\r\n'],
  ]) {
    const unsafe = runWith(name, body)
    const probe = await unsafe.detect()
    assert.equal(probe.available, false)
    assert.match(probe.reason, /batch file/)
    assert.throws(() => unsafe.start({ cwd: dir, prompt }), { code: 'BYOA_UNSAFE_SHIM' })
  }
  assert.equal(fs.existsSync(path.join(dir, 'injected.txt')), false)
})
