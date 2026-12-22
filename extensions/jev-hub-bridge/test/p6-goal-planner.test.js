import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { extractPlannerJson, planGoalWithModel, listWorkspaceFiles } from '../src/goal-planner.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from '../src/command-plane/index.js'
import { planRequestedGoal, createBridgeHandler, handleSseStream } from '../src/routes.js'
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

  const otherDir = path.join(root, 'other')
  fs.mkdirSync(otherDir, { recursive: true })
  try {
    const missingParts = await handle({ method: 'POST', pathname: '/goal', query: new URLSearchParams(), body: { text: 'no autoplan', cwd: otherDir } })
    assert.equal(missingParts.status, 400)
    assert.equal(path.resolve(engine.dirs.dshWork), path.resolve(workDir), 'rejected goal must not switch project')

    const badSeq = await handle({ method: 'GET', pathname: '/orchestration', query: new URLSearchParams({ seq: 'abc' }), body: {} })
    assert.equal(badSeq.status, 400)
    assert.equal(badSeq.body.code, 'INVALID_SEQ')
    const negativeSeq = await handle({ method: 'GET', pathname: '/orchestration', query: new URLSearchParams({ seq: '-1' }), body: {} })
    assert.equal(negativeSeq.status, 400)
    assert.equal(negativeSeq.body.code, 'INVALID_SEQ')

    for (const [method, pathname] of [['GET', '/tasks/%E0%A4%A/diff'], ['GET', '/tasks/%E0%A4%A/checkpoints'], ['POST', '/tasks/%E0%A4%A/discard'], ['POST', '/tasks/%E0%A4%A/verify']]) {
      const invalid = await handle({ method, pathname, query: new URLSearchParams(), body: {} })
      assert.equal(invalid.status, 400, pathname)
      assert.equal(invalid.body.code, 'INVALID_TASK_ID', pathname)
    }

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

    const duplicate = await handle({
      method: 'POST',
      pathname: '/goal',
      query: new URLSearchParams(),
      body: { text: 'dup', goalId: admitted.body.goalId, cwd: otherDir, parts: [{ name: 'p' }] },
    })
    assert.equal(duplicate.status, 409)
    assert.equal(duplicate.body.goalId, admitted.body.goalId)
    await settle(engine)
  } finally {
    globalThis.fetch = origFetch
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('P6: autoPlan goal stays in the project active before the slow planner ran', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-pin-'))
  const workDir = path.join(root, 'work')
  const otherDir = path.join(root, 'other')
  const home = path.join(root, 'home')
  fs.mkdirSync(workDir, { recursive: true })
  fs.mkdirSync(otherDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const dshExecutor = { cliEntry: 'controlled', spawn() { return { pid: 900002, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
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
    ownerId: 'p6-pin-test',
  })
  const handle = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: 'p6-pin-test' })

  const origFetch = globalThis.fetch
  let releasePlanner
  let startedPlanner
  const plannerStarted = new Promise((resolve) => { startedPlanner = resolve })
  globalThis.fetch = async () => {
    startedPlanner()
    await new Promise((resolve) => { releasePlanner = resolve })
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          id: 'plan-pin',
          model: 'nim-planner-1',
          choices: [{
            message: {
              content: JSON.stringify({
                parts: [{ name: 'page', spec: { description: 'write index.html', writes: [{ path: 'index.html', content: '<h1>hi</h1>' }] } }],
              }),
            },
            finish_reason: 'stop',
          }],
          usage: { total_tokens: 42 },
        })
      },
    }
  }

  try {
    const pending = handle({
      method: 'POST',
      pathname: '/goal',
      query: new URLSearchParams(),
      body: { text: 'slow plan', autoPlan: true, models: ['model-x'] },
    })
    await plannerStarted
    const switched = engine.setProject({ dir: otherDir })
    assert.equal(switched.ok, true)
    releasePlanner()
    const res = await pending
    assert.equal(res.status, 202)
    assert.equal(path.resolve(res.body.projectDir), path.resolve(workDir))
    assert.equal(path.resolve(store.state.goals[0].projectDir), path.resolve(workDir))
    await settle(engine)
  } finally {
    globalThis.fetch = origFetch
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('GET /tasks/:id/checkpoints maps UNSUPPORTED and NOT_IMPLEMENTED engine errors to 501', async () => {
  for (const code of ['UNSUPPORTED', 'NOT_IMPLEMENTED']) {
    const handle = createBridgeHandler({
      store: { getTask: (id) => ({ taskId: id }) },
      engine: { listTaskCheckpoints: async () => { throw Object.assign(new Error('nope'), { code }) } },
      commandPlane: null,
      instanceId: 'cp-501',
    })
    const res = await handle({ method: 'GET', pathname: '/tasks/t1/checkpoints', query: new URLSearchParams(), body: {} })
    assert.equal(res.status, 501)
    assert.equal(res.body.code, code)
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

test('P6: parts a model ran together in one object are all kept', () => {
  const part = (name, extra = '') => `"name":"${name}","dependsOn":[],"spec":{"description":"write }, { \\"name\\": ${name}","name":"inner","writes":[{"path":"${name}.txt"},{"path":"${name}.md"}]}${extra}`
  const merged = `{"parts":[{${part('a')},${part('b')} , ${part('c')}},{${part('d')}}]}`
  const names = (text) => extractPlannerJson(text)?.parts.map((p) => p.name)
  assert.deepEqual(JSON.parse(merged).parts.map((p) => p.name), ['c', 'd'], 'plain JSON.parse loses a and b')
  for (const text of [merged, `\`\`\`json\n${merged}\n\`\`\``, `It's 5" wide: ${merged}`]) assert.deepEqual(names(text), ['a', 'b', 'c', 'd'])
  assert.equal(extractPlannerJson(merged).parts[0].spec.writes.length, 2)

  const valid = { note: 'x', parts: [{ name: 'a', spec: { parts: [{ name: 'n' }] } }, { name: 'b', spec: {} }] }
  assert.deepEqual(extractPlannerJson(JSON.stringify(valid, null, 2)), valid)
  // A repeated key that does not begin a complete part is ambiguous: refuse the plan.
  assert.equal(extractPlannerJson('{"parts":[{"name":"a","kind":"x","spec":{},"kind":"y"}]}'), null)
})

const GLM = 'z-ai/glm-5.3-flash'
const FAST = 'qwen/qwen4-35b-a3b'
const plannerEngine = () => ({ dispatcher: { nim: { apiKey: 'test-only', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'base-model', timeoutMs: 1000, maxConcurrent: 1, circuitThreshold: 3 } } })

test('planner: the model the operator picked plans the goal', async () => {
  const used = []
  const planned = await planRequestedGoal(plannerEngine(), { text: 'x', plannerModel: GLM }, {
    plan: async ({ nim }) => { used.push(nim.model); return { ok: true, parts: [], plannerModel: nim.model } },
  })
  assert.deepEqual(used, [GLM])
  assert.equal(planned.plannerModel, GLM)
})

test('planner: a failed plan is retried once on the fast model inside the same time budget', async () => {
  const calls = []
  const planned = await planRequestedGoal(plannerEngine(), { text: 'x', plannerModel: GLM }, {
    budgetMs: 900,
    plan: async ({ nim, plannerTimeoutMs }) => {
      calls.push({ model: nim.model, plannerTimeoutMs })
      return nim.model === FAST ? { ok: true, parts: [], plannerModel: FAST } : { ok: false, code: 'PLAN_INVALID', error: 'timeout' }
    },
  })
  assert.equal(planned.plannerModel, FAST)
  assert.deepEqual(calls.map((c) => c.model), [GLM, FAST])
  assert.equal(calls[0].plannerTimeoutMs, 600)
  assert.ok(calls[1].plannerTimeoutMs <= 900)
})

test('planner: the chosen CLI plans, outside the project, when NIM cannot', async () => {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-cli-plan-'))
  const runs = []
  const reply = { current: { ok: true, error: null } }
  const opencode = {
    id: 'opencode',
    defaultModel: 'vendor/free',
    start(options) {
      runs.push(options)
      options.onEvent({ type: 'message', role: 'assistant', text: JSON.stringify({ parts: [{ name: 'a', spec: { description: 'a', writes: [{ path: 'a.js', content: '' }] } }] }) })
      return { exitPromise: Promise.resolve(reply.current) }
    },
  }
  const engine = { dispatcher: null, executors: { get: (id) => (id === 'opencode' ? opencode : undefined) }, dirs: { workRoot, dshWork: workRoot } }
  try {
    const goal = await planRequestedGoal(engine, { text: 'x', plannerModel: 'byoa:opencode' }, { budgetMs: 5_000 })
    assert.equal(goal.ok, true, goal.error)
    assert.equal(goal.plannerModel, 'vendor/free')
    assert.equal(goal.parts[0].preferredAgent, 'opencode')
    assert.equal(runs[0].model, 'vendor/free')
    assert.equal(runs[0].cwd, path.join(workRoot, 'axio-cli-planner'))
    assert.ok(runs[0].timeoutMs > 0 && runs[0].timeoutMs <= 5_000)

    const preview = await planRequestedGoal(engine, { text: 'x', plannerModel: GLM, plannerFallback: 'byoa:opencode', models: [GLM] })
    assert.equal(preview.ok, true, preview.error)
    assert.equal(preview.parts[0].preferredAgent, undefined, 'the preview leaves the worker to the user')

    reply.current = { ok: false, error: 'not logged in' }
    const failed = await planRequestedGoal(engine, { text: 'x', plannerModel: 'byoa:opencode' })
    assert.equal(failed.ok, false)
    assert.match(failed.error, /not configured.*opencode: not logged in/)
    assert.equal((await planRequestedGoal(engine, { text: 'x', plannerModel: 'byoa:missing' })).code, 'PLANNER_UNAVAILABLE')
    engine.adapterState = new Map([['opencode', { disabled: true }]])
    assert.equal((await planRequestedGoal(engine, { text: 'x', plannerModel: 'byoa:opencode' })).code, 'PLANNER_UNAVAILABLE')
    assert.equal(runs.length, 3)
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true })
  }
})

test('planner: when both models fail the error names each of them', async () => {
  const planned = await planRequestedGoal(plannerEngine(), { text: 'x', plannerModel: GLM }, {
    plan: async ({ nim }) => ({ ok: false, code: 'PLAN_INVALID', error: `bad-${nim.model === GLM ? 'first' : 'second'}` }),
  })
  assert.equal(planned.ok, false)
  assert.equal(planned.error, `${GLM}: bad-first; ${FAST}: bad-second`)
})

test('planner: an empty trailing part does not become a worker', async () => {
  const planned = await planGoalWithModel({
    text: 'x',
    callModel: async () => ({ message: { content: JSON.stringify({ parts: [{ name: 'a', spec: { description: 'a', writes: [{ path: 'a.js', content: '' }] } }, {}] }) } }),
  })
  assert.equal(planned.ok, true)
  assert.deepEqual(planned.parts.map((p) => p.name), ['a'])
})

test('planner: the default token budget covers a worker that reads the project, and a small model-chosen one is raised to it', async () => {
  const part = (name, writes, extra = {}) => ({ name, ...extra, spec: { description: name, writes: writes.map((path) => ({ path, content: '' })) } })
  const planned = await planGoalWithModel({
    text: 'x',
    callModel: async () => ({ message: { content: JSON.stringify({ parts: [part('one', ['a.js'], { tokenBudget: 24000 }), part('two', ['b.js', 'c.js'])] }) } }),
  })
  assert.deepEqual(planned.parts.map((p) => p.tokenBudget), [150_000, 200_000])
})

test('planner output cannot name a path outside the workspace or pick a CLI agent by itself', async () => {
  const planned = await planGoalWithModel({
    text: 'write docs',
    callModel: async () => ({ message: { content: JSON.stringify({ parts: [
      { name: 'escape', spec: { description: 'x', dispatcher: { model: 'byoa:claude:sonnet' }, writes: [{ path: '../escape.js', content: 'x' }, { path: 'C:/Windows/x.txt', content: 'x' }], verifyChecks: [{ type: 'file-exists', path: '../escape.js' }] } },
      { name: 'dots', spec: { description: 'y', writes: [{ path: 'docs/v1..2.md', content: 'y' }] } },
    ] }) } }),
  })
  assert.equal(planned.ok, true, planned.error)
  const [escape, dots] = planned.parts
  assert.equal(escape.spec.writes, undefined)
  assert.equal(escape.spec.verifyChecks, undefined)
  assert.equal(escape.preferredAgent, undefined)
  assert.equal(escape.spec.dispatcher.model, undefined)
  assert.deepEqual(dots.spec.writes.map((w) => w.path), ['docs/v1..2.md'])
})

test('planner: dependsOn matches exact names first, then one normalized name, and dedupes', async () => {
  const planned = await planGoalWithModel({
    text: 'build app',
    callModel: async () => ({
      message: {
        content: JSON.stringify({
          parts: [
            { name: 'ui-shell', spec: { description: 'shell', writes: [{ path: 'shell.js', content: 'a' }] } },
            { name: 'app-js', dependsOn: ['UI_Shell'], spec: { description: 'app', writes: [{ path: 'app.js', content: 'b' }] } },
            { name: 'tests', dependsOn: ['ui-shell', 'UI Shell', 'ui__shell'], spec: { description: 'tests', writes: [{ path: 'app.test.js', content: 'c' }] } },
            { name: 'Legacy API', spec: { description: 'legacy', writes: [{ path: 'legacy.js', content: 'd' }] } },
            { name: 'consumer', dependsOn: ['Legacy API'], spec: { description: 'consumer', writes: [{ path: 'consumer.js', content: 'e' }] } },
          ],
        }),
      },
    }),
  })
  assert.equal(planned.ok, true, planned.error)
  assert.deepEqual(planned.parts.map((p) => p.name), ['ui-shell', 'app-js', 'tests', 'Legacy API', 'consumer'])
  assert.equal(planned.parts[0].dependsOn, undefined)
  assert.deepEqual(planned.parts[1].dependsOn, ['ui-shell'])
  assert.deepEqual(planned.parts[2].dependsOn, ['ui-shell'])
  assert.equal(planned.parts[3].dependsOn, undefined)
  assert.deepEqual(planned.parts[4].dependsOn, ['Legacy API'])
})

test('planner: unknown, ambiguous, self, non-string and maxParts-cut dependencies are PLAN_INVALID naming them', async () => {
  const plan = (parts, maxParts = 6) => planGoalWithModel({
    text: 'build app',
    maxParts,
    callModel: async () => ({ message: { content: JSON.stringify({ parts }) } }),
  })
  const part = (name, extra = {}) => ({ name, spec: { description: name, writes: [{ path: `${name}.js`, content: 'x' }] }, ...extra })

  const unknown = await plan([part('ui-shell'), part('app', { dependsOn: ['ghost'] })])
  assert.equal(unknown.ok, false)
  assert.equal(unknown.code, 'PLAN_INVALID')
  assert.equal(unknown.dependencyError, true)
  assert.match(unknown.error, /app/)
  assert.match(unknown.error, /"ghost"/)
  assert.match(unknown.error, /ui-shell/)
  const unknownAgain = await plan([part('ui-shell'), part('app', { dependsOn: ['ghost'] })])
  assert.equal(unknownAgain.error, unknown.error, 'dependency errors are deterministic')

  const ambiguous = await plan([part('ui-shell'), part('ui_shell'), part('app', { dependsOn: ['UI Shell'] })])
  assert.equal(ambiguous.ok, false)
  assert.equal(ambiguous.code, 'PLAN_INVALID')
  assert.equal(ambiguous.dependencyError, true)
  assert.match(ambiguous.error, /app/)
  assert.match(ambiguous.error, /"UI Shell"/)
  assert.match(ambiguous.error, /ui-shell/)
  assert.match(ambiguous.error, /ui_shell/)

  const self = await plan([part('solo', { dependsOn: ['SoLo'] })])
  assert.equal(self.ok, false)
  assert.equal(self.code, 'PLAN_INVALID')
  assert.equal(self.dependencyError, true)
  assert.match(self.error, /solo/)
  assert.match(self.error, /cycle/i)

  const nonString = await plan([part('ui-shell'), part('app', { dependsOn: [42] })])
  assert.equal(nonString.ok, false)
  assert.equal(nonString.code, 'PLAN_INVALID')
  assert.equal(nonString.dependencyError, true)
  assert.match(nonString.error, /app/)
  assert.match(nonString.error, /42/)
  assert.match(nonString.error, /ui-shell/)

  const cut = await plan([part('first'), part('second', { dependsOn: ['third'] }), part('third')], 2)
  assert.equal(cut.ok, false)
  assert.equal(cut.code, 'PLAN_INVALID')
  assert.equal(cut.dependencyError, true)
  assert.match(cut.error, /second/)
  assert.match(cut.error, /"third"/)
  assert.match(cut.error, /maxParts/)
  assert.match(cut.error, /first/)
})

test('planner: a dependency rejection is retried once with the error and succeeds on the same model', async () => {
  const calls = []
  let clock = 1000
  const rejection = 'plan task "app" depends on unknown task "ghost". Valid task names: ui-shell, app'
  const planned = await planRequestedGoal(plannerEngine(), { text: 'build app' }, {
    budgetMs: 900,
    now: () => clock,
    plan: async (args) => {
      calls.push({ model: args.nim.model, plannerTimeoutMs: args.plannerTimeoutMs, repairReason: args.repairReason })
      clock += 100
      if (calls.length === 1) return { ok: false, code: 'PLAN_INVALID', error: rejection, dependencyError: true }
      return { ok: true, parts: [{ name: 'ui-shell' }], plannerModel: args.nim.model }
    },
  })
  assert.equal(planned.ok, true, planned.error)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].model, calls[1].model)
  assert.equal(calls[0].repairReason, undefined)
  assert.equal(calls[1].repairReason, rejection)
  assert.equal(calls[0].plannerTimeoutMs, 900)
  assert.equal(calls[1].plannerTimeoutMs, 800)
})

test('planner: a dependency rejection on a chosen model retries that model once and never falls back a third call', async () => {
  const calls = []
  let clock = 2000
  const planned = await planRequestedGoal(plannerEngine(), { text: 'build app', plannerModel: GLM }, {
    budgetMs: 900,
    now: () => clock,
    plan: async (args) => {
      calls.push({ model: args.nim.model, plannerTimeoutMs: args.plannerTimeoutMs, repairReason: args.repairReason })
      clock += 100
      if (calls.length === 1) return { ok: false, code: 'PLAN_INVALID', error: 'dependency rejected once', dependencyError: true }
      if (calls.length === 2) return { ok: true, parts: [{ name: 'ui-shell' }], plannerModel: args.nim.model }
      throw new Error('third planner call is forbidden')
    },
  })
  assert.equal(planned.ok, true, planned.error)
  assert.equal(calls.length, 2)
  assert.deepEqual(calls.map((c) => c.model), [GLM, GLM])
  assert.equal(calls[0].repairReason, undefined)
  assert.equal(calls[1].repairReason, 'dependency rejected once')
  assert.equal(calls[0].plannerTimeoutMs, 600)
  assert.equal(calls[1].plannerTimeoutMs, 800)

  const failing = []
  let clock2 = 3000
  const failed = await planRequestedGoal(plannerEngine(), { text: 'build app', plannerModel: GLM }, {
    budgetMs: 900,
    now: () => clock2,
    plan: async (args) => {
      failing.push({ model: args.nim.model, plannerTimeoutMs: args.plannerTimeoutMs, repairReason: args.repairReason })
      clock2 += 100
      if (failing.length === 1) return { ok: false, code: 'PLAN_INVALID', error: 'dependency rejected once', dependencyError: true }
      return { ok: false, code: 'PLAN_INVALID', error: `still invalid: ${args.repairReason}`, dependencyError: true }
    },
  })
  assert.equal(failed.ok, false)
  assert.equal(failed.code, 'PLAN_INVALID')
  assert.equal(failing.length, 2)
  assert.deepEqual(failing.map((c) => c.model), [GLM, GLM])
  assert.equal(failing[1].repairReason, 'dependency rejected once')
  assert.match(failed.error, /still invalid: dependency rejected once/)
})

test('planner: exhausted time budget skips the dependency retry', async () => {
  const retryCalls = []
  let retryClock = 4500
  const retried = await planRequestedGoal(plannerEngine(), { text: 'build app' }, {
    budgetMs: 900,
    now: () => retryClock,
    plan: async (args) => {
      retryCalls.push({ plannerTimeoutMs: args.plannerTimeoutMs, repairReason: args.repairReason })
      retryClock += 100
      if (retryCalls.length === 1) return { ok: false, code: 'PLAN_INVALID', error: 'dependency rejected', dependencyError: true }
      return { ok: true, parts: [{ name: 'ui' }], plannerModel: args.nim.model }
    },
  })
  assert.equal(retried.ok, true)
  assert.equal(retryCalls.length, 2)

  const calls = []
  let clock = 4000
  const planned = await planRequestedGoal(plannerEngine(), { text: 'build app' }, {
    budgetMs: 900,
    now: () => clock,
    plan: async (args) => {
      calls.push({ plannerTimeoutMs: args.plannerTimeoutMs, repairReason: args.repairReason })
      clock += args.plannerTimeoutMs
      return { ok: false, code: 'PLAN_INVALID', error: 'dependency rejected', dependencyError: true }
    },
  })
  assert.equal(planned.ok, false)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].repairReason, undefined)
  assert.match(planned.error, /dependency rejected/)
})

test('planner: dependency retry passes the rejection reason to the model and accepts its corrected plan', async () => {
  let modelCalls = 0
  const prompts = []
  const badPlan = [
    { name: 'ui', spec: { description: 'ui', writes: [{ path: 'ui.js', content: 'x' }] } },
    { name: 'logic', dependsOn: ['U_I'], spec: { description: 'logic', writes: [{ path: 'logic.js', content: 'y' }] } },
  ]
  const goodPlan = [
    { name: 'ui', spec: { description: 'ui', writes: [{ path: 'ui.js', content: 'x' }] } },
    { name: 'logic', dependsOn: ['ui'], spec: { description: 'logic', writes: [{ path: 'logic.js', content: 'y' }] } },
  ]
  const planned = await planRequestedGoal(plannerEngine(), { text: 'build two files' }, {
    budgetMs: 5000,
    plan: async (args) => planGoalWithModel({
      ...args,
      callModel: async (input) => {
        modelCalls += 1
        prompts.push(input.messages.map((m) => m.content).join('\n'))
        return {
          model: 'planner-m',
          usage: { total_tokens: 10 },
          message: { content: JSON.stringify({ parts: modelCalls === 1 ? badPlan : goodPlan }) },
        }
      },
    }),
  })
  assert.equal(planned.ok, true, planned.error)
  assert.equal(modelCalls, 2)
  assert.deepEqual(planned.parts[1].dependsOn, ['ui'])
  assert.match(prompts[0], /dependsOn entries must copy the exact/i)
  assert.match(prompts[1], /U_I/)
  assert.match(prompts[1], /Valid task names: ui, logic/)
})

test('P6: /plan and /goal autoPlan retry dependency rejections once and leave project/tasks untouched when still invalid', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p6-dep-http-'))
  const workDir = path.join(root, 'work')
  const otherDir = path.join(root, 'other')
  const thirdDir = path.join(root, 'third')
  const home = path.join(root, 'home')
  fs.mkdirSync(workDir, { recursive: true })
  fs.mkdirSync(otherDir, { recursive: true })
  fs.mkdirSync(thirdDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })
  const dshExecutor = { cliEntry: 'controlled', spawn() { return { pid: 900003, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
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
    ownerId: 'p6-dep-http-test',
  })
  const handle = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: 'p6-dep-http-test' })
  const origFetch = globalThis.fetch
  let fetchCalls = 0
  let goodFromCall = 2
  const badParts = [
    { name: 'ui', spec: { description: 'ui', writes: [{ path: 'ui.js', content: 'x' }] } },
    { name: 'logic', dependsOn: ['Ghost'], spec: { description: 'logic', writes: [{ path: 'logic.js', content: 'y' }] } },
  ]
  const goodParts = [
    { name: 'ui', spec: { description: 'ui', writes: [{ path: 'ui.js', content: 'x' }] } },
    { name: 'logic', dependsOn: ['ui'], spec: { description: 'logic', writes: [{ path: 'logic.js', content: 'y' }] } },
  ]
  globalThis.fetch = async () => {
    fetchCalls += 1
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          id: `plan-${fetchCalls}`,
          model: 'nim-planner-1',
          choices: [{ message: { content: JSON.stringify({ parts: fetchCalls >= goodFromCall ? goodParts : badParts }) }, finish_reason: 'stop' }],
          usage: { total_tokens: 11 },
        })
      },
    }
  }
  try {
    const preview = await handle({ method: 'POST', pathname: '/plan', query: new URLSearchParams(), body: { text: 'build app', cwd: otherDir } })
    assert.equal(preview.status, 200, JSON.stringify(preview.body))
    assert.equal(fetchCalls, 2)
    assert.deepEqual(preview.body.plan.parts[1].dependsOn, ['ui'])
    assert.equal(path.resolve(engine.dirs.dshWork), path.resolve(otherDir))

    fetchCalls = 0
    goodFromCall = 99
    const rejected = await handle({ method: 'POST', pathname: '/goal', query: new URLSearchParams(), body: { text: 'build app', autoPlan: true, cwd: thirdDir, models: ['model-x'] } })
    assert.equal(rejected.status, 422)
    assert.equal(rejected.body.code, 'PLAN_INVALID')
    assert.equal(fetchCalls, 2)
    assert.equal(store.state.goals.length, 0)
    assert.equal(store.state.tasks.length, 0)
    assert.equal(path.resolve(engine.dirs.dshWork), path.resolve(otherDir), 'rejected autoPlan must not switch the open project')

    fetchCalls = 0
    goodFromCall = 2
    const admitted = await handle({ method: 'POST', pathname: '/goal', query: new URLSearchParams(), body: { text: 'build app', autoPlan: true, cwd: thirdDir, models: ['model-x'] } })
    assert.equal(admitted.status, 202, JSON.stringify(admitted.body))
    assert.equal(fetchCalls, 2)
    assert.equal(path.resolve(engine.dirs.dshWork), path.resolve(thirdDir))
    assert.equal(admitted.body.tasks.length, 2)
    await settle(engine)
  } finally {
    globalThis.fetch = origFetch
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
