/** Real dispatch: command plane -> BridgeEngine -> HubExecutor -> local hub fixture.
 *
 * The hub is a real loopback HTTP server standing in for the external service; no
 * model is called. The engine, executor, store and journal are the shipped ones.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../../../../jev-hub-bridge/src/store.js'
import { BridgeEngine } from '../../../../jev-hub-bridge/src/engine.js'
import { HubExecutor } from '../../../../jev-hub-bridge/src/hub-executor.js'
import { createCommandPlane } from '../plane.js'
import { createBridgeStorePorts } from '../bridge-store.js'
import { createBridgeEnginePorts } from '../bridge-engine.js'
import { createRolePolicy } from '../authorize.js'
import { createFakes } from './fakes.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-real' })

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function startHub(projectRoot) {
  const requests = []
  const server = http.createServer(async (req, res) => {
    const raw = await readBody(req)
    let body = null
    try { body = raw ? JSON.parse(raw) : null } catch { body = null }
    requests.push({ method: req.method, url: req.url, body })
    const json = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    if (req.method === 'GET' && req.url === '/v1/health') return json(200, { ok: true, project_root: projectRoot })
    if (req.method === 'PUT' && req.url === '/v1/config') return json(200, { ok: true })
    if (req.method === 'POST' && req.url === '/v1/orchestrator/run') return json(202, { ok: true, data: { taskId: 'hub-task-1', runId: 'run-1', state: 'accepted' } })
    return json(404, { error: 'not found' })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, requests, url: `http://127.0.0.1:${server.address().port}` }
}

function seedStore(home) {
  let store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'dispatch goal' } })
  for (const [taskId, name] of [['t1', 'hub-a'], ['t2', 'hub-b']]) {
    store.append('axio.task.planned', {
      goalId: 'g1',
      taskId,
      payload: { taskId, name, executor: 'hub-orchestrator', idempotencyKey: `axio:g1:${name}`, status: 'accepted', spec: { description: `demo ${name}`, pool: ['axio-mock/planner'] } },
    })
  }
  store.close()
  store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  return store
}

test('assign dispatches through the real BridgeEngine and HubExecutor', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dispatch-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true })
  let store = null
  let hub = null
  let engine = null
  try {
    store = seedStore(home)
    hub = await startHub(dirs.hubWork)
    const hubExecutor = new HubExecutor({ hubUrl: hub.url })
    engine = new BridgeEngine({ store, hubExecutor, dshExecutor: null, dirs, maxWorkers: 1, log: () => {} })
    const storePorts = createBridgeStorePorts(store)
    const enginePorts = createBridgeEnginePorts({ engine, store, hubExecutor })
    const fakes = createFakes()
    const plane = createCommandPlane({
      registry: storePorts.registry,
      leases: storePorts.leases,
      receipts: storePorts.receipts,
      adapters: enginePorts.adapters,
      engine: enginePorts.engine,
      admission: fakes.ports.admission,
      runtime: fakes.ports.runtime,
      sessions: fakes.ports.sessions,
      checkpoints: fakes.ports.checkpoints,
      policy: createRolePolicy({ roles: ['supervisor'] }),
      clock: () => fakes.now.value,
      ownerId: 'real-dispatch-plane',
    })
    const first = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-real-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(first.code, 'OK', first.reason ?? '')
    assert.equal(first.data.dispatch.status, 'running')
    assert.ok(Number.isInteger(first.data.dispatch.eventSeq))
    assert.equal(first.data.dispatch.hubTaskId, 'hub-task-1')
    assert.equal(first.data.dispatch.runId, 'run-1')
    const task = store.getTask('t1')
    assert.equal(task.status, 'running')
    assert.equal(task.hub.runId, 'run-1')
    assert.equal(task.hub.hubTaskId, 'hub-task-1')
    const dispatched = store.eventsSince(0).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't1')
    assert.equal(dispatched.length, 1)
    assert.equal(dispatched[0].seq, first.data.dispatch.eventSeq)
    assert.equal(hub.requests.filter((request) => request.method === 'POST' && request.url === '/v1/orchestrator/run').length, 1)
    assert.equal(hub.requests.filter((request) => request.method === 'PUT' && request.url === '/v1/config').length, 1)
    assert.ok(hub.requests.some((request) => request.method === 'GET' && request.url === '/v1/health'))

    const duplicate = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-real-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(duplicate.code, 'DUPLICATE')
    assert.equal(hub.requests.filter((request) => request.method === 'POST' && request.url === '/v1/orchestrator/run').length, 1)

    await new Promise((resolve) => {
      hub.server.close(resolve)
      hub.server.closeAllConnections?.()
    })
    const unavailable = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-real-0002', taskId: 't2' }, principal: SUPERVISOR })
    assert.equal(unavailable.code, 'UNSUPPORTED')
    assert.equal(store.eventsSince(0).filter((event) => event.type === 'axio.task.lease.claimed' && event.taskId === 't2').length, 0)
    assert.equal(store.getTask('t2').status, 'accepted')
  } finally {
    await engine?.stop?.()
    if (hub && hub.server.listening) await new Promise((resolve) => { hub.server.close(resolve); hub.server.closeAllConnections?.() })
    store?.close?.()
    fs.rmSync(home, { recursive: true, force: true })
  }
})
