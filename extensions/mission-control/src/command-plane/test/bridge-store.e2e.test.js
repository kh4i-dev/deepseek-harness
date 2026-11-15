/** End-to-end: the plane writes receipts and leases into the existing bridge journal. */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../../../../jev-hub-bridge/src/store.js'
import { createCommandPlane } from '../plane.js'
import { createBridgeStorePorts } from '../bridge-store.js'
import { createRolePolicy } from '../authorize.js'
import { createFakes } from './fakes.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-e2e' })

function planeOver(store, fakes) {
  const ports = createBridgeStorePorts(store)
  const plane = createCommandPlane({
    registry: ports.registry,
    leases: ports.leases,
    receipts: ports.receipts,
    adapters: fakes.ports.adapters,
    engine: fakes.ports.engine,
    admission: fakes.ports.admission,
    runtime: fakes.ports.runtime,
    sessions: fakes.ports.sessions,
    checkpoints: fakes.ports.checkpoints,
    policy: createRolePolicy({ roles: ['supervisor'] }),
    clock: () => fakes.now.value,
    ownerId: 'e2e-plane',
    leaseTtlMs: 60000,
  })
  return { plane, ports }
}

function countEvents(store, type) {
  return store.eventsSince(0, 100000).filter((event) => event.type === type).length
}

test('receipts, leases and requestId replay survive a bridge store restart', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-command-plane-'))
  let store = new BridgeStore(home)
  try {
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'e2e goal' } })
    store.append('axio.task.planned', { goalId: 'g1', taskId: 't1', payload: { taskId: 't1', name: 'build', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g1:build', status: 'accepted' } })
    store.close()
    store = new BridgeStore(home)
    store.load()
    store.acquireWriter()
    const fakes = createFakes()
    const { plane, ports } = planeOver(store, fakes)
    const first = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-e2e-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(first.code, 'OK')
    assert.equal(first.data.lease.fence, 1)
    assert.equal(countEvents(store, 'axio.command.accepted'), 1)
    assert.equal(countEvents(store, 'axio.command.completed'), 1)
    assert.equal(countEvents(store, 'axio.task.lease.claimed'), 1)
    const duplicate = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-e2e-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(duplicate.code, 'DUPLICATE')
    assert.equal(duplicate.ok, true)
    assert.equal(fakes.calls.engine.length, 1)
    assert.equal(countEvents(store, 'axio.command.accepted'), 1)
    store.close()

    store = new BridgeStore(home)
    store.load()
    store.acquireWriter()
    const afterRestart = createFakes()
    const restarted = planeOver(store, afterRestart)
    const replayed = await restarted.plane.execute({ command: 'task.assign', payload: { requestId: 'req-e2e-0001', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(replayed.code, 'DUPLICATE')
    assert.equal(replayed.ok, true)
    assert.equal(afterRestart.calls.engine.length, 0)
    assert.equal(countEvents(store, 'axio.command.accepted'), 1)
    const leaseAfterRestart = await restarted.ports.leases.get('t1')
    assert.equal(leaseAfterRestart.fence, 1)
    assert.equal(leaseAfterRestart.lease.owner, 'e2e-plane')

    await restarted.ports.leases.clear({ taskId: 't1', fence: leaseAfterRestart.fence })
    const released = await restarted.ports.leases.get('t1')
    assert.equal(released.fence, 1)
    assert.equal(released.lease, null)
    const reassigned = await restarted.plane.execute({ command: 'task.assign', payload: { requestId: 'req-e2e-0002', taskId: 't1' }, principal: SUPERVISOR })
    assert.equal(reassigned.code, 'OK')
    assert.equal(reassigned.data.lease.fence, 2)
  } finally {
    store.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
})
