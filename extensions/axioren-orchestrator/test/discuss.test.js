// Discuss mode: bounded OpenCode + Claude Code discussion through the command plane.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeEngine } from '../src/engine.js'
import { BridgeStore } from '../src/store.js'
import { ExecutorRegistry } from '../src/executors/registry.js'
import {
  createBridgeEnginePorts, createBridgeStorePorts, createCommandPlane, createRolePolicy,
} from '../src/command-plane/index.js'
import { createBridgeHandler } from '../src/routes.js'

const until = async (fn, ms = 10_000) => {
  const deadline = Date.now() + ms
  while (!fn() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
  return fn()
}

class FakeAdapter {
  constructor(id, { block = false } = {}) {
    this.id = id
    this.supportsModel = true
    this.defaultModel = `${id}/model`
    this.block = block
    this.calls = []
    this.cancelled = 0
    this.exit = null
  }

  async detect() { return { available: true, version: 'test' } }

  start(options) {
    this.calls.push(options)
    let resolveExit
    const exitPromise = new Promise((resolve) => { resolveExit = resolve })
    this.exit = resolveExit
    const handle = {
      pid: 4000 + this.calls.length,
      cancel: async () => {
        this.cancelled += 1
        resolveExit({ ok: false, cancelled: true, code: null })
        return exitPromise
      },
      exitPromise,
    }
    if (!this.block) {
      queueMicrotask(() => {
        const text = options.prompt.includes('Return ONLY a JSON object')
          ? JSON.stringify({ decision: 'Use SQLite', options: [{ option: 'Postgres', reason: 'more operational work' }], risks: ['file locking'], openQuestions: ['migration plan?'] })
          : `reply from ${this.id}`
        options.onEvent?.({ type: 'message', role: 'assistant', text })
        options.onEvent?.({ type: 'usage', inputTokens: 10, outputTokens: 5, totalTokens: 15 })
        resolveExit({ ok: true, code: 0, error: null })
      })
    }
    return handle
  }
}

function makeHost(t, { block = false } = {}) {
  const home = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-discuss-test-'))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  const store = new BridgeStore(home)
  store.load()
  const opencode = new FakeAdapter('opencode', { block })
  const claude = new FakeAdapter('claude-code', { block })
  const registry = new ExecutorRegistry()
  registry.register(opencode)
  registry.register(claude)
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose: async () => {} },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    isolation: { ok: true, scratchRoot: home, dshHome: path.join(home, 'dsh'), agentsHome: path.join(home, 'agents') },
    scratchRoot: home,
    env: {},
    workspaceMode: 'shared',
    executorRegistry: registry,
    log: () => {},
  })
  t.after(async () => {
    await engine.stop()
    store.close()
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  })
  const plane = createCommandPlane({
    ...createBridgeStorePorts(store),
    ...createBridgeEnginePorts({ engine, store }),
    admission: { state: async () => ({ open: true }) },
    runtime: null,
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'test-command-plane',
  })
  const execute = (command, payload) => plane.execute({ command, payload, principal: { authenticated: true, role: 'supervisor', id: 'operator' } })
  const handler = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: 'test' })
  return { home, repo, store, engine, plane, execute, handler, opencode, claude }
}

test('Discuss runs two rounds of OpenCode + Claude Code, writes minutes, and needs approval', async (t) => {
  const host = makeHost(t)
  const started = await host.execute('discuss.start', { requestId: 'req-discuss-1', topic: 'Choose the storage engine', rounds: 2 })
  assert.equal(started.code, 'OK', JSON.stringify(started))
  const discussId = started.data.discussion.discussId
  assert.equal(await until(() => host.engine.discuss.get(discussId)?.status === 'closed'), true, JSON.stringify(host.engine.discuss.get(discussId)))
  const discussion = host.engine.discuss.get(discussId)
  assert.deepEqual(discussion.turns.map((turn) => turn.participant), ['opencode', 'claude-code', 'opencode', 'claude-code'])
  assert.equal(discussion.minutes.decision, 'Use SQLite')
  assert.deepEqual(discussion.minutes.risks, ['file locking'])
  assert.equal(discussion.approvedAt, null)
  assert.equal(discussion.tokensUsed, 75)
  assert.equal(host.opencode.calls.length, 2)
  assert.equal(host.claude.calls.length, 3, 'two turns plus the synthesizer call')
  for (const call of [...host.opencode.calls, ...host.claude.calls]) {
    assert.equal(call.mode, 'discuss')
    assert.match(call.prompt, /Do not use any tools/)
    assert.equal(path.resolve(call.cwd).startsWith(path.resolve(host.repo) + path.sep), false)
    assert.equal(fs.existsSync(call.cwd), false, 'temporary discussion directory is removed')
  }
  assert.deepEqual(host.opencode.calls.map((call) => call.model), ['opencode/model', 'opencode/model'], 'the CLI never picks a model itself')
  const policy = JSON.parse(host.opencode.calls[0].trustedEnv.OPENCODE_CONFIG_CONTENT)
  assert.equal(policy.policies.some((rule) => rule.action === 'tool.use' && rule.effect === 'allow'), false)
  assert.ok(policy.policies.some((rule) => rule.action === 'tool.use' && rule.effect === 'deny'))

  const list = await host.handler({ method: 'GET', pathname: '/discussions', query: new URLSearchParams(), body: {} })
  assert.equal(list.status, 200)
  assert.equal(list.body.discussions.some((entry) => entry.discussId === discussId), true)

  const approved = await host.execute('discuss.approve', { requestId: 'req-discuss-approve', discussId })
  assert.equal(approved.code, 'OK', JSON.stringify(approved))
  assert.ok(approved.data.discussion.approvedAt)
  assert.equal(host.store.state.goals.length, 0, 'approval never creates a goal automatically')
  const again = await host.execute('discuss.approve', { requestId: 'req-discuss-approve-2', discussId })
  assert.equal(again.code, 'CONFLICT')
  const types = host.store.eventsSince(0).map((event) => event.type)
  for (const type of ['axio.discuss.started', 'axio.discuss.turn.leased', 'axio.discuss.turn.appended', 'axio.discuss.closed', 'axio.discuss.approved']) {
    assert.ok(types.includes(type), type)
  }
})

test('discuss.turn.append is fenced: two writers for one turn accept one and reject one', async (t) => {
  const host = makeHost(t, { block: true })
  const started = await host.execute('discuss.start', { requestId: 'req-fence-start', topic: 'Blocked topic' })
  assert.equal(started.code, 'OK', JSON.stringify(started))
  const discussId = started.data.discussion.discussId
  assert.equal(await until(() => Boolean(host.engine.discuss.get(discussId)?.activeTurn)), true)
  const active = host.engine.discuss.get(discussId).activeTurn
  const [first, second] = await Promise.all([
    host.execute('discuss.turn.append', { requestId: 'req-append-1', discussId, turnId: active.turnId, participant: active.participant, fence: active.fence, text: 'first' }),
    host.execute('discuss.turn.append', { requestId: 'req-append-2', discussId, turnId: active.turnId, participant: active.participant, fence: active.fence, text: 'second' }),
  ])
  assert.deepEqual([first.code, second.code].sort(), ['OK', 'STALE_FENCE'])
  assert.equal(host.engine.discuss.get(discussId).turns.length, 1)
  const stopped = await host.execute('discuss.stop', { requestId: 'req-fence-stop', discussId, reason: 'enough' })
  assert.equal(stopped.code, 'OK', JSON.stringify(stopped))
  assert.equal(host.engine.discuss.get(discussId).status, 'stopped')
  assert.ok(host.opencode.cancelled >= 1)
})

test('a discussion caught mid-turn at restart is marked interrupted, not left running', async (t) => {
  const host = makeHost(t, { block: true })
  const started = await host.execute('discuss.start', { requestId: 'req-recover-start', topic: 'Restart topic' })
  const discussId = started.data.discussion.discussId
  assert.equal(await until(() => Boolean(host.engine.discuss.get(discussId)?.activeTurn)), true)
  const restarted = new BridgeEngine({
    store: host.store,
    dshExecutor: { isAlive: () => false, dispose: async () => {} },
    dirs: { workRoot: path.join(host.home, 'work'), dshWork: host.repo },
    isolation: { ok: true, scratchRoot: host.home, dshHome: path.join(host.home, 'dsh'), agentsHome: path.join(host.home, 'agents') },
    scratchRoot: host.home,
    env: {},
    workspaceMode: 'shared',
    executorRegistry: (() => { const r = new ExecutorRegistry(); r.register(new FakeAdapter('opencode', { block: true })); r.register(new FakeAdapter('claude-code', { block: true })); return r })(),
    log: () => {},
  })
  await host.engine.discuss.shutdown()
  await restarted.recoverOnBoot()
  const discussion = restarted.discuss.get(discussId)
  assert.equal(discussion.status, 'interrupted')
  assert.match(discussion.error, /restart/i)
  assert.ok(discussion.rejections.some((entry) => /interrupted by bridge restart/.test(entry.reason)))
  await restarted.stop()
})
