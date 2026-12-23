import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { SwarmBoard } from '../src/swarm-board.js'
import { buildOrchestrationViewsWithReplay } from '../src/orchestration-views.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from '../src/command-plane/index.js'
import { createBridgeHandler } from '../src/routes.js'

async function settle(engine) {
  for (let i = 0; i < 200; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('P7: SwarmBoard appends axio.swarm.message and filters by goalId, sinceSeq, and recipient', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p7-board-'))
  const store = new BridgeStore(home)
  store.load()
  try {
    const swarm = new SwarmBoard({
      store,
      emitEvent: (type, opts) => store.append(type, opts),
    })
    const m1 = swarm.post({ goalId: 'g1', taskId: 't1', from: 'html', to: 'all', topic: 'contract', body: 'root=#axio-root' })
    const m2 = swarm.post({ goalId: 'g1', taskId: 't2', from: 'css', to: 'js', topic: 'contract', body: 'class=.axio-card' })
    swarm.post({ goalId: 'g2', taskId: 't3', from: 'other', to: 'all', body: 'ignore me' })

    const allG1 = swarm.read({ goalId: 'g1' })
    assert.equal(allG1.ok, true)
    assert.equal(allG1.messages.length, 2)
    assert.equal(allG1.messages[0].body, 'root=#axio-root')

    const forJsSince = swarm.read({ goalId: 'g1', sinceSeq: m1.seq, to: 'js' })
    assert.equal(forJsSince.messages.length, 1)
    assert.equal(forJsSince.messages[0].seq, m2.seq)
    assert.equal(forJsSince.messages[0].from, 'css')

    const forHtmlSince = swarm.read({ goalId: 'g1', sinceSeq: m1.seq, to: 'html' })
    assert.equal(forHtmlSince.messages.length, 0, 'message addressed to js is excluded from html recipient view')

    assert.throws(() => swarm.post({ goalId: 'g1', from: 'html', body: '   ' }), /nonempty body/)
  } finally {
    store.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('P7: Worker A shares DOM contract via swarm_post and dependent Worker B reads it via swarm_read + replay view', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p7-e2e-'))
  const workDir = path.join(root, 'work')
  const home = path.join(root, 'home')
  fs.mkdirSync(workDir, { recursive: true })
  fs.mkdirSync(home, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: workDir }, scratchRoot: root })

  const workerBObservedMessages = []
  const turnsByTask = new Map()
  const dispatcherExecutor = new DispatcherExecutor({
    policy,
    workDir,
    callModel: async (input) => {
      const msgs = input.messages ?? []
      const userPrompt = String(msgs.find((m) => m.role === 'user')?.content ?? '')
      const isHtml = userPrompt.includes('INDEX_PART')
      const key = isHtml ? 'html' : 'js'
      const turn = (turnsByTask.get(key) ?? 0) + 1
      turnsByTask.set(key, turn)

      if (isHtml) {
        if (turn === 1) {
          return {
            httpStatus: 200,
            id: 'h1',
            message: {
              content: null,
              tool_calls: [
                { id: 'tc-w1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'index.html', content: '<div id="axio-root"></div>' }) } },
                { id: 'tc-p1', type: 'function', function: { name: 'swarm_post', arguments: JSON.stringify({ to: 'js-logic', topic: 'contract', body: 'Use #axio-root in index.html' }) } },
              ],
            },
            usage: { total_tokens: 20 },
          }
        }
        return { httpStatus: 200, id: 'h2', message: { content: 'html done' }, usage: { total_tokens: 10 } }
      }

      if (turn === 1) {
        return {
          httpStatus: 200,
          id: 'j1',
          message: {
            content: null,
            tool_calls: [
              { id: 'tc-r1', type: 'function', function: { name: 'swarm_read', arguments: JSON.stringify({ sinceSeq: 0 }) } },
            ],
          },
          usage: { total_tokens: 15 },
        }
      }
      if (turn === 2) {
        const last = msgs[msgs.length - 1]
        const parsedTool = JSON.parse(last.content)
        workerBObservedMessages.push(...(parsedTool.messages ?? []))
        const contractBody = parsedTool.messages?.[0]?.body ?? ''
        const selector = contractBody.includes('#axio-root') ? '#axio-root' : '#missing'
        return {
          httpStatus: 200,
          id: 'j2',
          message: {
            content: null,
            tool_calls: [
              { id: 'tc-w2', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'app.js', content: `export const selector = '${selector}'` }) } },
            ],
          },
          usage: { total_tokens: 25 },
        }
      }
      return { httpStatus: 200, id: 'j3', message: { content: 'js done' }, usage: { total_tokens: 10 } }
    },
  })

  const dshExecutor = { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} }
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
    ownerId: 'p7-test',
  })
  const handle = createBridgeHandler({ store, engine, commandPlane: plane, instanceId: 'p7-test' })

  try {
    const accepted = engine.acceptGoal({
      goalId: 'p7-swarm-goal',
      text: 'coordinate html and js over swarm board',
      parts: [
        {
          name: 'html-shell',
          complexity: 'focused',
          spec: {
            dispatcher: true,
            description: 'INDEX_PART write index.html and post contract',
            writes: [{ path: 'index.html', content: '<div id="axio-root"></div>' }],
            verifyChecks: [{ type: 'contains', path: 'index.html', text: 'id="axio-root"' }],
          },
        },
        {
          name: 'js-logic',
          complexity: 'focused',
          dependsOn: ['html-shell'],
          spec: {
            dispatcher: true,
            description: 'JS_PART read swarm contract and write app.js',
            writes: [{ path: 'app.js', content: "export const selector = '#axio-root'" }],
            verifyChecks: [{ type: 'contains', path: 'app.js', text: '#axio-root' }],
          },
        },
      ],
    })
    await settle(engine)

    const goalStatus = store.getGoal('p7-swarm-goal')
    const taskDetails = accepted.tasks.map((t) => store.getTask(t.taskId)).map((t) => ({ name: t.name, status: t.status, reason: t.statusReason, blockers: t.review?.blockers, workerErr: t.dispatcher?.error }))
    assert.equal(goalStatus?.verdict, 'verified', `unexpected verdict: ${JSON.stringify(taskDetails)}`)
    assert.equal(workerBObservedMessages.length, 1)
    assert.equal(workerBObservedMessages[0].body, 'Use #axio-root in index.html')

    const postedHttp = await handle({
      method: 'POST',
      pathname: '/swarm/message',
      query: new URLSearchParams(),
      body: { goalId: 'p7-swarm-goal', from: 'operator', to: 'all', topic: 'status', body: 'looks good' },
    })
    assert.equal(postedHttp.status, 201)

    const fetchedHttp = await handle({
      method: 'GET',
      pathname: '/swarm/messages',
      query: new URLSearchParams({ goalId: 'p7-swarm-goal' }),
      body: {},
    })
    assert.equal(fetchedHttp.status, 200)
    assert.equal(fetchedHttp.body.messages.length, 2)

    const allEvents = store.eventsSince(0, 100000)
    const firstSwarmSeq = allEvents.find((e) => e.type === 'axio.swarm.message')?.seq
    assert.ok(firstSwarmSeq > 1)
    const { live, replay } = buildOrchestrationViewsWithReplay(allEvents, { uptoSeq: firstSwarmSeq - 1 })
    assert.equal(live.agents.exchanges.filter((x) => x.kind === 'swarm').length, 2)
    assert.equal(replay.views.agents.exchanges.filter((x) => x.kind === 'swarm').length, 0)
    assert.equal(accepted.tasks.length, 2)
  } finally {
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
