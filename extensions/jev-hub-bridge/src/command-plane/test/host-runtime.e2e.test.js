/** The three formerly blocked acceptance cases, over a host that owns an engine.
 *
 * Each case runs the shipped plane, store, engine and host ports; the executor is
 * a real loopback HTTP fixture, so no model is called and no fake ACK is possible.
 * The cases are:
 *   1. two owners contend for one task and the second writer is refused;
 *   2. a superseded fencing token can neither write nor change state;
 *   3. a lost-heartbeat worker blocks handoff until it is proven stopped.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../../store.js'
import { BridgeEngine } from '../../engine.js'
import { HubExecutor } from '../../hub-executor.js'
import { createCommandPlane } from '../plane.js'
import { createBridgeStorePorts } from '../bridge-store.js'
import { createBridgeEnginePorts } from '../bridge-engine.js'
import { createHostPorts } from '../host-ports.js'
import { createRolePolicy } from '../authorize.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-host' })

/** Poll until fn() is true or the timeout expires, then report the final value. */
async function waitUntil(fn, { timeoutMs = 4000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((resolve) => setTimeout(resolve, step))
  }
  return fn()
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function startHub(projectRoot) {
  const server = http.createServer(async (req, res) => {
    await readBody(req)
    const json = (status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
    if (req.method === 'GET' && req.url === '/v1/health') return json(200, { ok: true, project_root: projectRoot })
    if (req.method === 'PUT' && req.url === '/v1/config') return json(200, { ok: true })
    if (req.method === 'POST' && req.url === '/v1/orchestrator/run') return json(202, { ok: true, data: { taskId: `hub-${Date.now()}`, runId: `run-${Date.now()}`, state: 'accepted' } })
    return json(404, { error: 'not found' })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, url: `http://127.0.0.1:${server.address().port}` }
}

function seedStore(home, taskIds = ['t1']) {
  let store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'host runtime goal' } })
  for (const taskId of taskIds) {
    store.append('axio.task.planned', {
      goalId: 'g1',
      taskId,
      payload: { taskId, name: `name-${taskId}`, executor: 'hub-orchestrator', idempotencyKey: `axio:g1:${taskId}`, status: 'accepted', spec: { description: `demo ${taskId}`, pool: ['axio-mock/planner'] } },
    })
  }
  store.close()
  store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  return store
}

/** Build a host that owns a real engine plus runtime-owned worker handles. */
async function buildHost({ owner1 = 'plane-a', owner2 = 'plane-b' } = {}, taskIds = ['t1']) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-host-runtime-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true })
  const store = seedStore(home, taskIds)
  const hub = await startHub(dirs.hubWork)
  const hubExecutor = new HubExecutor({ hubUrl: hub.url })
  const engine = new BridgeEngine({ store, hubExecutor, dshExecutor: null, dirs, maxWorkers: 2, log: () => {} })
  const storePorts = createBridgeStorePorts(store)
  const enginePorts = createBridgeEnginePorts({ engine, store, hubExecutor })

  const handles = new Map()
  const desktops = new Map()
  let killable = true
  const terminate = async (entry) => {
    if (!killable) return { exited: false, reason: 'worker ignored the stop signal' }
    entry.alive = false
    entry.exitCode = 0
    entry.exitedAt = new Date().toISOString()
    return { exited: true, exitCode: 0, exitedAt: entry.exitedAt, signal: 'SIGTERM' }
  }
  const awaitIdle = async () => ({ timedOut: false, waitedMs: 0 })
  const hostPorts = createHostPorts({ engine, store, handles, desktops, terminate, awaitIdle })

  const planes = {}
  for (const ownerId of [owner1, owner2]) {
    planes[ownerId] = createCommandPlane({
      registry: storePorts.registry,
      leases: storePorts.leases,
      receipts: storePorts.receipts,
      adapters: enginePorts.adapters,
      engine: enginePorts.engine,
      admission: hostPorts.admission,
      runtime: hostPorts.runtime,
      sessions: hostPorts.sessions,
      checkpoints: hostPorts.checkpoints,
      policy: createRolePolicy({ roles: ['supervisor'] }),
      ownerId,
    })
  }
  return {
    home, dirs, store, engine, hub, handles, hostPorts, planes,
    setKillable: (value) => { killable = value },
    cleanup: () => { hub.server.close(); store.close() },
  }
}

test('AC1 — two owners contend for one task and the second writer is refused', async () => {
  const host = await buildHost()
  try {
    const first = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'ac1-owner-a-01', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(first.code, 'OK', first.reason ?? '')
    assert.equal(first.data.lease.fence, 1)
    assert.equal(first.data.dispatch.status, 'running')
    // The second plane holds no lease and must not be able to start a writer.
    const second = await host.planes['plane-b'].execute({ command: 'task.assign', payload: { requestId: 'ac1-owner-b-01', taskId: 't1' }, principal: SUPERVISOR })
    assert.notEqual(second.code, 'OK')
    assert.equal(second.code, 'LEASE_HELD')
    assert.equal(second.fence, 1)
    // Exactly one dispatch event exists: the refused owner produced no side effect.
    const dispatched = host.store.eventsSince(0, 10000).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't1')
    assert.equal(dispatched.length, 1)
    assert.equal(host.store.getTask('t1').attempts, 1)
  } finally { host.cleanup() }
})

test('AC2 — a superseded fencing token can neither write nor change state', async () => {
  const host = await buildHost()
  try {
    const assigned = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'ac2-assign-01', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(assigned.code, 'OK', assigned.reason ?? '')
    const staleFence = assigned.data.lease.fence
    // Prove the previous worker stopped and its side effects reconciled, so a
    // handoff is legitimate; the journal is the only source of that proof.
    host.handles.set('worker:t1', { handleId: 'worker:t1', taskId: 't1', kind: 'worker', owned: true, alive: false, exitCode: 0, exitedAt: new Date().toISOString() })
    host.store.append('axio.task.reconciled', { goalId: 'g1', taskId: 't1', payload: { state: 'reconciled', reconciledFrom: new Date().toISOString() } })
    const reassigned = await host.planes['plane-a'].execute({ command: 'task.reassign', payload: { requestId: 'ac2-reassign-01', taskId: 't1', expectedFence: staleFence }, principal: SUPERVISOR })
    assert.equal(reassigned.code, 'OK', reassigned.reason ?? '')
    assert.equal(reassigned.data.lease.fence, staleFence + 1)
    const beforeEvents = host.store.eventsSince(0, 10000).length
    const beforeStatus = host.store.getTask('t1').status
    // The stale token must be refused by every write command.
    for (const [index, command] of [['ac2-stale-stop-%d', 'worker.stop'], ['ac2-stale-resume-%d', 'task.resume']].entries()) {
      const payload = command[1] === 'worker.stop'
        ? { requestId: command[0].replace('%d', index), taskId: 't1', handleId: 'worker:t1', expectedFence: staleFence }
        : { requestId: command[0].replace('%d', index), taskId: 't1', expectedFence: staleFence }
      const refused = await host.planes['plane-a'].execute({ command: command[1], payload, principal: SUPERVISOR })
      assert.equal(refused.code, 'STALE_FENCE', `${command[1]} accepted a superseded fence`)
    }
    assert.equal(host.store.getTask('t1').status, beforeStatus, 'a superseded fence must not change task state')
    // A stale fence changes nothing: only the command receipts of the refusals
    // may be appended, and never an engine event.
    const appended = host.store.eventsSince(0, 10000).slice(beforeEvents)
    const engineEvents = appended.filter((event) => !event.type.startsWith('axio.command.'))
    assert.deepEqual(engineEvents, [], 'a stale fence must not produce engine events')
  } finally { host.cleanup() }
})

test('AC3 — a lost-heartbeat worker blocks handoff until it is proven stopped', async () => {
  const host = await buildHost()
  try {
    const assigned = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'ac3-assign-01', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(assigned.code, 'OK', assigned.reason ?? '')
    const fence = assigned.data.lease.fence
    // A worker that is still alive can never be handed off.
    host.handles.set('worker:t1', { handleId: 'worker:t1', taskId: 't1', kind: 'worker', owned: true, alive: true })
    const blocked = await host.planes['plane-a'].execute({ command: 'task.reassign', payload: { requestId: 'ac3-reassign-blocked', taskId: 't1', expectedFence: fence }, principal: SUPERVISOR })
    assert.equal(blocked.code, 'HANDOFF_UNSAFE')
    assert.equal(host.handles.get('worker:t1').alive, true, 'the live worker must be untouched')
    assert.equal(host.store.getTask('t1').attempts, 1, 'a refused handoff must not start a second attempt')
    // A worker that ignores its stop signal still cannot be handed off.
    host.setKillable(false)
    const stopRefused = await host.planes['plane-a'].execute({ command: 'worker.stop', payload: { requestId: 'ac3-stop-refused', taskId: 't1', handleId: 'worker:t1', expectedFence: fence }, principal: SUPERVISOR })
    assert.equal(stopRefused.code, 'BLOCKED')
    host.setKillable(true)
    // Only after observed exit evidence does the handoff succeed.
    const stopped = await host.planes['plane-a'].execute({ command: 'worker.stop', payload: { requestId: 'ac3-stop-ok', taskId: 't1', handleId: 'worker:t1', expectedFence: fence }, principal: SUPERVISOR })
    assert.equal(stopped.code, 'OK', stopped.reason ?? '')
    assert.equal(stopped.data.evidence.handleId, 'worker:t1')
    assert.equal(host.handles.get('worker:t1').alive, false)
    // The journal must now carry a reconcile so the checkpoint port can prove it.
    host.store.append('axio.task.reconciled', { goalId: 'g1', taskId: 't1', payload: { state: 'reconciled', reconciledFrom: new Date().toISOString() } })
    const handedOff = await host.planes['plane-a'].execute({ command: 'task.reassign', payload: { requestId: 'ac3-reassign-ok', taskId: 't1', expectedFence: fence }, principal: SUPERVISOR })
    assert.equal(handedOff.code, 'OK', handedOff.reason ?? '')
    assert.equal(handedOff.data.lease.fence, fence + 1)
    assert.ok(handedOff.data.handoff?.worker, 'the handoff must carry the exit evidence')
  } finally { host.cleanup() }
})

test('AC4 — a supervised stop is terminal: the engine never retries the stopped worker', async () => {
  const host = await buildHost()
  try {
    const assigned = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'ac4-assign-01', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(assigned.code, 'OK', assigned.reason ?? '')
    const fence = assigned.data.lease.fence
    host.handles.set('worker:t1', { handleId: 'worker:t1', taskId: 't1', kind: 'worker', owned: true, alive: true, pid: 4242 })
    const stopped = await host.planes['plane-a'].execute({ command: 'worker.stop', payload: { requestId: 'ac4-stop-01', taskId: 't1', handleId: 'worker:t1', expectedFence: fence }, principal: SUPERVISOR })
    assert.equal(stopped.code, 'OK', stopped.reason ?? '')
    // The real bridge runtime port records the supervised stop on the task
    // before signalling (bridge-runtime.test.js covers that half); this case
    // owns the engine's decision, so it sets the same marker the port would.
    const engine = host.engine
    const task = host.store.getTask('t1')
    // The worker exits while the task is still running, which is the only state
    // onDshExit handles; the supervised marker is what makes it terminal.
    assert.equal(task.status, 'running', `the task must be running before the exit, saw ${task.status}`)
    task.supervisedStop = true
    task.executor = 'dsh-agent-loop'
    task.dsh = { ...(task.dsh ?? {}), pid: 4242, exitCode: null, signal: 'SIGKILL' }
    await engine.tick()
    assert.equal(task.status, 'running', 'polling leaves exit settlement to the supervised stop callback')
    await engine.onDshExit(task, { code: null, signal: 'SIGKILL', killed: true, stdoutTail: '', stderrTail: '' })
    const settled = host.store.getTask('t1')
    assert.equal(settled.status, 'blocked', `a stopped worker must settle blocked, saw ${settled.status}`)
    assert.match(String(settled.statusReason), /stopped by supervisor/)
    // Exactly one dispatch ever happened: no retry spawned another worker.
    const dispatches = host.store.eventsSince(0, 10000).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't1')
    assert.equal(dispatches.length, 1, 'a supervised stop must not dispatch a second worker')
    assert.equal(host.store.eventsSince(0, 10000).some((event) => event.type === 'axio.task.recovering' && event.taskId === 't1'), false, 'a supervised stop must not enter recovery')
  } finally { host.cleanup() }
})

test('admission gate closes and reopens dispatch, and the gate survives restart', async () => {
  const host = await buildHost({ }, ['t1', 't2'])
  try {
    const paused = await host.planes['plane-a'].execute({ command: 'dispatch.pause', payload: { requestId: 'gate-pause-01', reason: 'operator pause' }, principal: SUPERVISOR })
    assert.equal(paused.code, 'OK', paused.reason ?? '')
    assert.equal(host.engine.dispatchGate.open, false)
    assert.equal(paused.data.inFlight, 0)
    // A closed gate refuses to start a new writer before any effect.
    const refused = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'gate-assign-closed', taskId: 't2' }, principal: SUPERVISOR })
    assert.equal(refused.code, 'BLOCKED')
    assert.equal(host.store.eventsSince(0, 10000).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't2').length, 0)
    const resumed = await host.planes['plane-a'].execute({ command: 'dispatch.resume', payload: { requestId: 'gate-resume-01', reason: 'operator resume' }, principal: SUPERVISOR })
    assert.equal(resumed.code, 'OK', resumed.reason ?? '')
    assert.equal(host.engine.dispatchGate.open, true)
    // Reopening admission lets the engine schedule ready tasks itself; the task
    // must reach running through exactly one dispatch event. Waiting on the
    // journal, not the status: running is set before the dispatch event lands.
    await waitUntil(() => host.store.eventsSince(0, 10000).some((event) => event.type === 'axio.task.dispatched' && event.taskId === 't2'), { timeoutMs: 4000 })
    const dispatched = host.store.eventsSince(0, 10000).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't2')
    assert.equal(dispatched.length, 1, 'the engine dispatched the ready task exactly once')
    // An explicit assign now conflicts with the engine-owned dispatch and must
    // not produce a second dispatch event.
    const explicit = await host.planes['plane-a'].execute({ command: 'task.assign', payload: { requestId: 'gate-assign-open', taskId: 't2' }, principal: SUPERVISOR })
    assert.notEqual(explicit.code, 'OK')
    assert.equal(host.store.eventsSince(0, 10000).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't2').length, 1, 'no duplicate dispatch after the refusal')
    // Rebuild the engine from the canonical journal: the closed gate is restored.
    await host.planes['plane-a'].execute({ command: 'dispatch.pause', payload: { requestId: 'gate-pause-02', reason: 'pause before restart' }, principal: SUPERVISOR })
    const reopened = new BridgeEngine({ store: host.store, hubExecutor: new HubExecutor({ hubUrl: host.hub.url }), dshExecutor: null, dirs: host.dirs, maxWorkers: 2, log: () => {} })
    assert.equal(reopened.dispatchGate.open, false, 'a paused gate must survive restart')
  } finally { host.cleanup() }
})
