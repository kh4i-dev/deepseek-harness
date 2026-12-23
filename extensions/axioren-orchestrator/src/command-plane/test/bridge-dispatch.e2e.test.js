/** Real dispatch: command plane -> BridgeEngine -> DshExecutor (controlled worker). */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../../store.js'
import { BridgeEngine } from '../../engine.js'
import { createCommandPlane } from '../plane.js'
import { createBridgeStorePorts } from '../bridge-store.js'
import { createBridgeEnginePorts } from '../bridge-engine.js'
import { createRolePolicy } from '../authorize.js'
import { createFakes } from './fakes.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-real' })

function seedStore(home) {
  let store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'dispatch goal' } })
  for (const [taskId, name] of [['t1', 'dsh-a'], ['t2', 'dsh-b']]) {
    store.append('axio.task.planned', {
      goalId: 'g1',
      taskId,
      payload: {
        taskId,
        name,
        executor: 'dsh-agent-loop',
        idempotencyKey: `axio:g1:${name}`,
        status: 'accepted',
        spec: { description: `demo ${name}`, writes: [] },
      },
    })
  }
  store.close()
  store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  return store
}

test('assign dispatches through the real BridgeEngine and DshExecutor', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dispatch-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work') }
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true })
  let store = null
  let engine = null
  const pendingExits = []
  try {
    store = seedStore(home)
    let spawns = 0
    const dshExecutor = {
      cliEntry: 'controlled',
      spawn() {
        spawns += 1
        return {
          pid: 510000 + spawns,
          outPath: 'out',
          errPath: 'err',
          exitPromise: new Promise((resolve) => pendingExits.push(resolve)),
        }
      },
      isAlive: () => true,
      dispose() {
        while (pendingExits.length > 0) pendingExits.pop()({ code: null, signal: 'SIGKILL', killed: true, stdoutTail: '' })
      },
    }
    engine = new BridgeEngine({
      store,
      dshExecutor,
      dirs,
      isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
      scratchRoot: home,
      maxWorkers: 1,
      log: () => {},
    })
    const storePorts = createBridgeStorePorts(store)
    const enginePorts = createBridgeEnginePorts({ engine, store })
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
    assert.ok(first.data.dispatch.runId)
    const task = store.getTask('t1')
    assert.equal(task.status, 'running')
    const dispatched = store.eventsSince(0).filter((event) => event.type === 'axio.task.dispatched' && event.taskId === 't1')
    assert.equal(dispatched.length, 1)
    assert.equal(dispatched[0].seq, first.data.dispatch.eventSeq)
    assert.equal(spawns, 1)

    const duplicate = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-real-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(duplicate.code, 'DUPLICATE')
    assert.equal(spawns, 1)

    // Remove cliEntry -> adapter capability becomes UNSUPPORTED
    dshExecutor.cliEntry = null
    const unavailable = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-real-0002', taskId: 't2' }, principal: SUPERVISOR })
    assert.equal(unavailable.code, 'UNSUPPORTED')
    assert.equal(store.eventsSince(0).filter((event) => event.type === 'axio.task.lease.claimed' && event.taskId === 't2').length, 0)
    assert.equal(store.getTask('t2').status, 'accepted')
  } finally {
    await engine?.stop?.()
    store?.close?.()
    fs.rmSync(home, { recursive: true, force: true })
  }
})
