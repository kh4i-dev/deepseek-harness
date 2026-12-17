import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { planGoalWithModel, listWorkspaceFiles } from '../src/goal-planner.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from '../src/command-plane/index.js'
import { createBridgeHandler, handleSseStream } from '../src/routes.js'
import { NimClient } from '../src/nim-client.js'

async function settle(engine) {
  for (let i = 0; i < 200; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('P6: planGoalWithModel parses JSON/fences, normalizes checks/models, and enforces fail-closed', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-plan-'))
  try {
    fs.writeFileSync(path.join(workDir, 'README.md'), '# App\n', 'utf8')
    const listed = listWorkspaceFiles(workDir)
    assert.deepEqual(listed, ['README.md'])

    const noModel = await planGoalWithModel({ text: 'build web app', workDir })
    assert.equal(noModel.ok, false)
    assert.equal(noModel.code, 'PLANNER_UNAVAILABLE')

    const planned = await planGoalWithModel({
      text: 'build web app',
      workDir,
      availableModels: ['model-a', 'model-b'],
      callModel: async () => ({
        model: 'planner-m1',
        usage: { total_tokens: 120 },
        message: {
          content: '```json\n' + JSON.stringify({
            parts: [
              {
                name: 'ui',
                complexity: 'focused',
                spec: {
                  description: 'Write index.html',
                  writes: [{ path: './index.html', content: '<!DOCTYPE html>' }, { path: '../escape.txt', content: 'bad' }],
                },
              },
              {
                name: 'logic',
                dependsOn: ['ui'],
                spec: {
                  description: 'Write app.js',
                  dispatcher: { model: 'unknown-model' },
                  writes: [{ path: 'app.js', content: 'export const x = 1' }],
                },
              },
            ],
          }) + '\n```',
        },
      }),
    })

    assert.equal(planned.ok, true)
    assert.equal(planned.plannerModel, 'planner-m1')
    assert.equal(planned.usedTokens, 120)
    assert.equal(planned.parts.length, 2)
    assert.deepEqual(planned.parts[0].spec.writes, [{ path: 'index.html', content: '<!DOCTYPE html>', unpinned: true }])
    assert.deepEqual(planned.parts[0].spec.verifyChecks, [{ type: 'file-exists', path: 'index.html' }])
    assert.equal(planned.parts[0].spec.dispatcher.model, 'model-a')
    assert.equal(planned.parts[1].spec.dispatcher.model, 'model-b')
    assert.deepEqual(planned.parts[1].dependsOn, ['ui'])

    const badJson = await planGoalWithModel({
      text: 'build web app',
      callModel: async () => ({ message: { content: 'not json at all' } }),
    })
    assert.equal(badJson.ok, false)
    assert.equal(badJson.code, 'PLAN_INVALID')

    const cyclePlan = await planGoalWithModel({
      text: 'build web app',
      callModel: async () => ({
        message: {
          content: JSON.stringify({
            parts: [
              { name: 'a', dependsOn: ['b'], spec: { writes: [{ path: 'a.js', content: 'a' }] } },
              { name: 'b', dependsOn: ['a'], spec: { writes: [{ path: 'b.js', content: 'b' }] } },
            ],
          }),
        },
      }),
    })
    assert.equal(cyclePlan.ok, false)
    assert.equal(cyclePlan.code, 'PLAN_INVALID')
    assert.match(cyclePlan.error, /cycle/i)

    const thinkingPlan = await planGoalWithModel({
      text: 'build web app',
      availableModels: ['model-a'],
      callModel: async () => ({
        finishReason: 'stop',
        message: {
          content: '<think>Consider {broken brace and schema first.</think>\n' + JSON.stringify({
            parts: [
              {
                name: 'ui-shell',
                spec: {
                  description: 'Write HTML with CSS { color: red } anchor',
                  writes: [{ path: 'index.html', content: '<div id="app"></div>' }],
                },
              },
              {
                name: 'app-js',
                dependsOn: ['ui-shell'],
                spec: {
                  description: 'Export fn() { return {} }',
                  writes: [{ path: 'app.js', content: 'export const app = {}' }],
                },
              },
            ],
          }),
        },
      }),
    })
    assert.equal(thinkingPlan.ok, true)
    assert.equal(thinkingPlan.parts.length, 2)
    assert.equal(thinkingPlan.parts[0].name, 'ui-shell')

    const checksOnlyPlan = await planGoalWithModel({
      text: 'build index html',
      availableModels: ['model-a'],
      callModel: async () => ({
        finishReason: 'stop',
        message: {
          content: JSON.stringify({
            parts: [
              {
                name: 'html-shell',
                spec: {
                  description: 'Write index.html',
                  verifyChecks: [{ type: 'file-exists', path: 'index.html' }],
                },
              },
            ],
          }),
        },
      }),
    })
    assert.equal(checksOnlyPlan.ok, true)
    assert.deepEqual(checksOnlyPlan.parts[0].spec.writes, [{ path: 'index.html', content: '', unpinned: true }])
    assert.deepEqual(checksOnlyPlan.parts[0].spec.verifyChecks, [{ type: 'file-exists', path: 'index.html' }])

    const poolPlan = await planGoalWithModel({
      text: 'build multi-model goal',
      availableModels: ['model-a', 'model-b', 'model-c'],
      callModel: async () => ({
        finishReason: 'stop',
        message: {
          content: JSON.stringify({
            parts: [
              { name: 'part-1', spec: { writes: [{ path: 'a.js', content: 'export const a = 1' }] } },
              { name: 'part-2', spec: { writes: [{ path: 'b.js', content: 'export const b = 2' }] } },
            ],
          }),
        },
      }),
    })
    assert.equal(poolPlan.ok, true)
    assert.deepEqual(poolPlan.parts[0].spec.dispatcher.fallbackModels, ['model-b', 'model-c'])
    assert.deepEqual(poolPlan.parts[1].spec.dispatcher.fallbackModels, ['model-a', 'model-c'])
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('P6: POST /plan and POST /goal with autoPlan=true plan and admit validated tasks via HTTP routes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-http-'))
  const workDir = path.join(root, 'work')
  const home = path.join(root, 'home')
  fs.mkdirSync(workDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const dshExecutor = { cliEntry: 'controlled', spawn() { return { pid: 900001, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
  const nim = new NimClient({ apiKey: 'test-only', model: 'nim-planner-1' })
  const dispatcherExecutor = new DispatcherExecutor({ policy, workDir, nim, callModel: async () => ({ httpStatus: 200, message: { content: 'ok' }, usage: { total_tokens: 5 } }) })
  const engine = new BridgeEngine({
    store,
    dshExecutor,
    dispatcherExecutor,
    dirs: { workRoot: root, dshWork: workDir },
    isolation: { ok: true, scratchRoot: root, dshHome: home, agentsHome: home },
    scratchRoot: root,
  })
  const plane = createCommandPlane({
    ...createBridgeStorePorts(store),
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor }),
    ...createHandoffPorts(store, () => false),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'p6-http-test',
  })
  const handle = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: 'p6-http-test' })

  const origFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async text() {
      return JSON.stringify({
        id: 'plan-1',
        model: 'nim-planner-1',
        choices: [{
          message: {
            content: JSON.stringify({
              parts: [
                { name: 'page', spec: { description: 'write index.html', writes: [{ path: 'index.html', content: '<h1>hi</h1>' }] } },
              ],
            }),
          },
          finish_reason: 'stop',
        }],
        usage: { total_tokens: 42 },
      })
    },
  })

  try {
    const missingParts = await handle({ method: 'POST', pathname: '/goal', query: new URLSearchParams(), body: { text: 'no autoplan' } })
    assert.equal(missingParts.status, 400)

    const preview = await handle({ method: 'POST', pathname: '/plan', query: new URLSearchParams(), body: { text: 'create landing page', models: ['model-x'] } })
    assert.equal(preview.status, 200)
    assert.equal(preview.body.ok, true)
    assert.equal(preview.body.plan.parts[0].spec.dispatcher.model, 'model-x')

    const admitted = await handle({
      method: 'POST',
      pathname: '/goal',
      query: new URLSearchParams(),
      body: { text: 'create landing page', autoPlan: true, models: ['model-x'] },
    })
    assert.equal(admitted.status, 202)
    assert.equal(admitted.body.plannedBy, 'ai-auto-planner')
    assert.equal(admitted.body.tasks.length, 1)
    assert.equal(admitted.body.tasks[0].executor, 'axio-dispatcher')
    await settle(engine)
  } finally {
    globalThis.fetch = origFetch
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('P6: mergeTask auto-checkpoints dirty worktree changes before merging into main even with autoCheckpoint=false', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-automerge-'))
  const repoDir = path.join(root, 'repo')
  const worktreesRoot = path.join(root, 'worktrees')
  const home = path.join(root, 'home')
  fs.mkdirSync(repoDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })

  execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@axioren.local'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Axioren Test'], { cwd: repoDir, stdio: 'ignore' })
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Base\n', 'utf8')
  execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir, stdio: 'ignore' })

  const store = new BridgeStore(home)
  store.load()
  const dirs = { workRoot: root, dshWork: repoDir }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
  const dispatcherExecutor = new DispatcherExecutor({
    policy,
    workDir: repoDir,
    callModel: async (input) => {
      const msgs = input.messages ?? []
      const last = msgs[msgs.length - 1]
      if (last?.role !== 'tool') {
        return {
          httpStatus: 200,
          id: 'c1',
          message: { content: null, tool_calls: [{ id: 'tc1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'widget.js', content: 'export const widget = 1\n' }) } }] },
          usage: { total_tokens: 10 },
        }
      }
      return { httpStatus: 200, id: 'c2', message: { content: 'done' }, usage: { total_tokens: 5 } }
    },
  })
  const engine = new BridgeEngine({
    store,
    dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
    dispatcherExecutor,
    dirs,
    worktreesRoot,
    workspaceMode: 'worktree',
    retainWorktree: true,
    autoCheckpoint: false,
    isolation: { ok: true, scratchRoot: root, dshHome: home, agentsHome: home },
    scratchRoot: root,
  })

  try {
    const accepted = engine.acceptGoal({
      goalId: 'p6-automerge-goal',
      text: 'write widget',
      parts: [{
        name: 'widget',
        complexity: 'focused',
        spec: {
          dispatcher: true,
          writes: [{ path: 'widget.js', content: 'export const widget = 1\n' }],
          verifyChecks: [{ type: 'file-exists', path: 'widget.js' }],
        },
      }],
    })
    await settle(engine)
    const task = store.getTask(accepted.tasks[0].taskId)
    assert.equal(task.status, 'done')
    assert.equal(task.verdict, 'verified')

    const merged = engine.mergeTask(task.taskId, { targetBranch: 'main' })
    assert.equal(merged.ok, true)
    assert.equal(fs.existsSync(path.join(repoDir, 'widget.js')), true)
    assert.equal(fs.readFileSync(path.join(repoDir, 'widget.js'), 'utf8').replace(/\r\n/g, '\n'), 'export const widget = 1\n')
  } finally {
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('P6: GET /models dynamically uses DSH host catalog without hardcoded NIM fallback', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-models-http-'))
  const workDir = path.join(root, 'work')
  const home = path.join(root, 'home')
  fs.mkdirSync(workDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const dshExecutor = { cliEntry: 'controlled', spawn() { return { pid: 900002, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
  // baseUrl trỏ tới cổng discard: nguồn NIM live offline TẤT ĐỊNH trong test —
  // nếu để baseUrl thật, máy có mạng sẽ fetch được catalog NIM thật (endpoint
  // /models trả 200 kể cả key giả) và glm-5.3-flash xuất hiện trong models dù
  // không phải hardcode (flake đo được trên CI có mạng, 17/12/2026).
  const nim = new NimClient({ apiKey: 'test-only', model: 'custom/planner-x', baseUrl: 'http://127.0.0.1:9/v1' })
  const dispatcherExecutor = new DispatcherExecutor({ policy, workDir, nim, callModel: async () => ({ httpStatus: 200, message: { content: 'ok' }, usage: { total_tokens: 1 } }) })
  const engine = new BridgeEngine({ store, dshExecutor, dispatcherExecutor, dirs: { workRoot: root, dshWork: workDir }, isolation: { ok: false } })
  const commandPlane = createCommandPlane({
    ...createBridgeStorePorts(store),
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor }),
    ...createHandoffPorts(store, () => false),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'test-models-inst',
  })
  const handler = createBridgeHandler({
    store,
    engine,
    commandPlane,
    instanceId: 'test-models-inst',
    listHostLlmCatalog: async () => ({
      groups: [
        { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek V3.2', description: 'General' }] },
        { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-5.2', name: 'GPT 5.2' }] },
      ],
      failures: [],
    }),
  })
  try {
    const res = await handler({ method: 'GET', pathname: '/models', query: new URLSearchParams(), body: {} })
    assert.equal(res.status, 200)
    assert.equal(res.body.ok, true)
    assert.equal(res.body.nimConfigured, true)
    assert.equal(res.body.defaultModel, 'custom/planner-x')
    assert.ok(Array.isArray(res.body.groups) && res.body.groups.some((g) => g.id === 'deepseek'))
    assert.ok(res.body.models.some((m) => m.id === 'deepseek-chat'))
    assert.ok(res.body.models.some((m) => m.id === 'gpt-5.2'))
    assert.ok(res.body.models.some((m) => m.id === 'custom/planner-x'))
    assert.equal(res.body.models.some((m) => m.id === 'z-ai/glm-5.3-flash'), false, 'no hardcoded NIM models when host catalog is used')
    assert.equal(res.body.runtime.workspaceMode, 'shared')
  } finally {
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('UI v3: handleSseStream emits initial catch-up frame, live journal frames, and unsubscribes on close', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-sse-'))
  const store = new BridgeStore(root)
  store.load()
  store.append('axio.goal.accepted', { goalId: 'g-sse', payload: { text: 'test' } })
  const chunks = []
  let closeCb = null
  const req = { headers: {}, on: (ev, fn) => { if (ev === 'close') closeCb = fn } }
  const res = {
    writableEnded: false,
    destroyed: false,
    headers: null,
    writeHead: (_code, hdrs) => { res.headers = hdrs },
    write: (chunk) => { chunks.push(chunk) },
    on: () => {},
  }
  const listenersBefore = store.listeners.size
  handleSseStream({ req, res, query: new URLSearchParams('since=0'), store })
  assert.equal(res.headers['content-type'], 'text/event-stream; charset=utf-8')
  assert.match(chunks[0], /^id: 1\nevent: init\ndata: /)
  store.append('axio.task.done', { goalId: 'g-sse', taskId: 't-1', payload: { ok: true } })
  assert.match(chunks[1], /^id: 2\nevent: journal\ndata: /)
  assert.equal(store.listeners.size, listenersBefore + 1)
  closeCb?.()
  assert.equal(store.listeners.size, listenersBefore)
  store.close()
  fs.rmSync(root, { recursive: true, force: true })
})
