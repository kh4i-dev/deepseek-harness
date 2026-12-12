/** Command-plane behaviour: gates, idempotency, ownership and cleanup. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCommandPlane } from '../plane.js'
import { createRolePolicy } from '../authorize.js'
import { createLeaseManager } from '../ownership.js'
import { API_OPERATION_MAP, API_UNSUPPORTED_OPERATIONS, COMMAND_NAMES, commandForOperation } from '../contract.js'
import { createFakes } from './fakes.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-1' })

function build(options = {}) {
  const fakes = createFakes(options.fakes)
  const plane = createCommandPlane({
    registry: fakes.ports.registry,
    leases: fakes.ports.leases,
    receipts: fakes.ports.receipts,
    adapters: fakes.ports.adapters,
    engine: fakes.ports.engine,
    admission: fakes.ports.admission,
    runtime: fakes.ports.runtime,
    sessions: fakes.ports.sessions,
    checkpoints: fakes.ports.checkpoints,
    policy: options.policy ?? createRolePolicy({ roles: ['supervisor'] }),
    clock: () => fakes.now.value,
    ownerId: 'test-plane',
    leaseTtlMs: 60000,
  })
  return { fakes, plane }
}

function run(plane, command, payload, principal = SUPERVISOR) {
  return plane.execute({ command, payload, principal })
}

test('unknown commands are UNSUPPORTED and touch nothing', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'goal.admit', { requestId: 'req-00000001' })
  assert.equal(out.code, 'UNSUPPORTED')
  assert.deepEqual(out.details.supported.includes('task.assign'), true)
  assert.equal(fakes.receipts.size, 0)
  assert.equal(fakes.calls.engine.length, 0)
})

test('requestId is required and strictly shaped', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'task.assign', { requestId: 'short', taskId: 't1' })
  assert.equal(out.code, 'INVALID_COMMAND')
  assert.equal(fakes.receipts.size, 0)
})

test('a pid is not a runtime handle', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'worker.stop', { requestId: 'req-00000002', taskId: 't1', handleId: '4242', expectedFence: 1 })
  assert.equal(out.code, 'INVALID_COMMAND')
  const unknown = await run(plane, 'worker.stop', { requestId: 'req-00000003', taskId: 't1', handleId: 'worker:w-1', expectedFence: 1, pid: 4242 })
  assert.equal(unknown.code, 'INVALID_COMMAND')
  assert.equal(fakes.calls.runtime.length, 0)
})

test('unauthenticated callers are refused before any write', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'task.assign', { requestId: 'req-00000004', taskId: 't1' }, { authenticated: false })
  assert.equal(out.code, 'UNAUTHENTICATED')
  assert.equal(fakes.receipts.size, 0)
  assert.equal(fakes.leaseRecords.size, 0)
  assert.equal(fakes.calls.engine.length, 0)
})

test('a non-supervisor role is refused before any write', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'task.assign', { requestId: 'req-00000005', taskId: 't1' }, { authenticated: true, role: 'worker' })
  assert.equal(out.code, 'FORBIDDEN')
  assert.equal(fakes.calls.engine.length, 0)
})

test('a missing authoritative registry fails closed before claiming', async () => {
  const { fakes, plane } = build()
  fakes.ports.registry.authoritative = false
  const out = await run(plane, 'task.assign', { requestId: 'req-00000006', taskId: 't1' })
  assert.equal(out.code, 'REGISTRY_UNAVAILABLE')
  assert.equal(fakes.receipts.size, 0)
  assert.equal(fakes.calls.engine.length, 0)
})

test('a missing adapter capability is UNSUPPORTED and never dispatched', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'task.assign', { requestId: 'req-00000007', taskId: 't2', executor: 'axio-dispatcher' })
  assert.equal(out.code, 'UNSUPPORTED')
  assert.equal(fakes.calls.engine.length, 0)
  assert.equal(fakes.leaseRecords.size, 0)
})

test('every API.md §3 operation is mapped or explicitly unsupported', () => {
  const mapped = Object.keys(API_OPERATION_MAP)
  const refused = Object.keys(API_UNSUPPORTED_OPERATIONS)
  // R5 thêm 'POST /api/task/:id/heartbeat' ⇒ tổng 9 operation được accounted for.
  assert.equal(mapped.length + refused.length, 9)
  for (const command of Object.values(API_OPERATION_MAP)) assert.ok(COMMAND_NAMES.includes(command), `${command} must exist`)
  assert.equal(commandForOperation('POST /api/task/:id/assign'), 'task.assign')
  assert.equal(commandForOperation('POST /api/task/:id/pause'), null)
})

test('assign claims fence 1 and reports dispatch evidence', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'task.assign', { requestId: 'req-00000008', taskId: 't1' })
  assert.equal(out.code, 'OK')
  assert.equal(out.data.lease.fence, 1)
  assert.equal(out.data.lease.owner, 'test-plane')
  assert.equal(fakes.calls.engine.length, 1)
  const lease = fakes.leaseRecords.get('t1')
  assert.equal(lease.fence, 1)
  assert.equal(lease.lease.owner, 'test-plane')
  assert.equal(fakes.receipts.get('req-00000008').state, 'done')
})

test('a repeated requestId returns the recorded result without a second dispatch', async () => {
  const { fakes, plane } = build()
  const first = await run(plane, 'task.assign', { requestId: 'req-00000009', taskId: 't1' })
  const second = await run(plane, 'task.assign', { requestId: 'req-00000009', taskId: 't1' })
  assert.equal(first.code, 'OK')
  assert.equal(second.code, 'DUPLICATE')
  assert.equal(second.ok, true)
  assert.equal(fakes.calls.engine.length, 1)
  assert.equal(fakes.leaseRecords.get('t1').fence, 1)
})

test('reusing a requestId for another payload is a CONFLICT', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000010', taskId: 't1' })
  const out = await run(plane, 'task.assign', { requestId: 'req-00000010', taskId: 't2', executor: 'dsh-agent-loop' })
  assert.equal(out.code, 'CONFLICT')
  assert.equal(fakes.calls.engine.length, 1)
})

test('a stale fence cannot write', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000011', taskId: 't1' })
  const out = await run(plane, 'task.reassign', { requestId: 'req-00000012', taskId: 't1', expectedFence: 9 })
  assert.equal(out.code, 'STALE_FENCE')
  assert.equal(fakes.calls.engine.filter(([name]) => name === 'reassign').length, 0)
})

test('a live lease held by another writer is LEASE_HELD', async () => {
  const { fakes, plane } = build()
  fakes.leaseRecords.set('t1', { taskId: 't1', fence: 3, lease: { taskId: 't1', owner: 'other-plane', fence: 3, attempt: 2, issuedAt: '2026-11-15T00:00:00.000Z', expiresAt: fakes.now.value + 60000, heartbeatAt: '2026-11-15T00:00:00.000Z' } })
  const out = await run(plane, 'task.assign', { requestId: 'req-00000013', taskId: 't1' })
  assert.equal(out.code, 'LEASE_HELD')
  assert.equal(fakes.calls.engine.length, 0)
})

test('handoff is blocked while the previous worker is still running', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000014', taskId: 't1' })
  fakes.runtimeState.worker = { state: 'running', evidence: { pid: 10 } }
  const out = await run(plane, 'task.reassign', { requestId: 'req-00000015', taskId: 't1', expectedFence: 1 })
  assert.equal(out.code, 'HANDOFF_UNSAFE')
  assert.equal(fakes.calls.engine.filter(([name]) => name === 'reassign').length, 0)
})

test('reassign succeeds only with worker, session and checkpoint proof', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000016', taskId: 't1' })
  const out = await run(plane, 'task.reassign', { requestId: 'req-00000017', taskId: 't1', expectedFence: 1 })
  assert.equal(out.code, 'OK')
  assert.equal(out.data.lease.fence, 2)
  assert.equal(out.data.previousFence, 1)
  assert.equal(fakes.calls.engine.filter(([name]) => name === 'reassign').length, 1)
})

test('stop refuses a handle the runtime does not own', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000018', taskId: 't1' })
  const out = await run(plane, 'worker.stop', { requestId: 'req-00000019', taskId: 't1', handleId: 'worker:w-9', expectedFence: 1 })
  assert.equal(out.code, 'BLOCKED')
  assert.equal(fakes.calls.runtime.length, 0)
})

test('stop signals only an owned handle and returns proof', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000020', taskId: 't1' })
  const out = await run(plane, 'worker.stop', { requestId: 'req-00000021', taskId: 't1', handleId: 'worker:w-1', expectedFence: 1 })
  assert.equal(out.code, 'OK')
  assert.equal(fakes.calls.runtime.length, 1)
  assert.equal(fakes.calls.runtime[0][1].handleId, 'worker:w-1')
  assert.ok(out.data.evidence)
})

test('pause closes admission and later assignments are BLOCKED', async () => {
  const { fakes, plane } = build()
  const paused = await run(plane, 'dispatch.pause', { requestId: 'req-00000022', reason: 'incident' })
  assert.equal(paused.code, 'OK')
  assert.equal(fakes.admissionState.open, false)
  const assigned = await run(plane, 'task.assign', { requestId: 'req-00000023', taskId: 't1' })
  assert.equal(assigned.code, 'BLOCKED')
  assert.equal(fakes.calls.engine.length, 0)
})

test('emergency stop reports incomplete cleanup instead of success', async () => {
  const { fakes, plane } = build()
  fakes.runtimeState.drained = { drained: false, pending: 2 }
  const out = await run(plane, 'runtime.emergencyStop', { requestId: 'req-00000024', confirm: true, reason: 'owner emergency stop' })
  assert.equal(out.code, 'BLOCKED')
  assert.equal(out.drain.pending, 2)
  assert.equal(fakes.calls.engine.filter(([name]) => name === 'stop').length, 1)
})

test('emergency stop pauses admission, drains work and releases owned handles', async () => {
  const { fakes, plane } = build()
  const out = await run(plane, 'runtime.emergencyStop', { requestId: 'req-00000025', confirm: true, reason: 'owner emergency stop' })
  assert.equal(out.code, 'OK')
  assert.equal(fakes.admissionState.open, false)
  assert.deepEqual(out.data.released, ['worker:w-1'])
  assert.equal(fakes.calls.engine.filter(([name]) => name === 'stop').length, 1)
})

test('lease heartbeat extends expiry and an expired lease blocks writes', async () => {
  const fakes = createFakes()
  const manager = createLeaseManager({ leases: fakes.ports.leases, clock: () => fakes.now.value, ownerId: 'test-plane', defaultTtlMs: 60000 })
  const claimed = await manager.claim({ taskId: 't1', attempt: 1 })
  assert.equal(claimed.ok, true)
  assert.equal(claimed.lease.fence, 1)
  fakes.now.value += 20000
  const renewed = await manager.renew({ taskId: 't1', fence: 1 })
  assert.equal(renewed.ok, true)
  assert.ok(renewed.lease.expiresAt > claimed.lease.expiresAt)
  fakes.now.value += 120000
  const expired = await manager.verify({ taskId: 't1', fence: 1 })
  assert.equal(expired.code, 'LEASE_EXPIRED')
})

test('the plane exposes heartbeat renewal for the existing runtime timer', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000026', taskId: 't1' })
  fakes.now.value += 20000
  const out = await plane.heartbeat({ taskId: 't1', fence: 1 })
  assert.equal(out.ok, true)
  assert.ok(out.lease.expiresAt > fakes.now.value)
})

test('task.heartbeat renews a live lease through the serialised plane; requestId replay is DUPLICATE with the recorded result', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000030', taskId: 't1' })
  fakes.tasks.get('t1').status = 'running'
  fakes.now.value += 20000
  // ttlMs 300s = hard-cap cli_run (AXIO_TOOL_TIMEOUT_MAX_MS): lease gia hạn đủ phủ,
  // cancel/status update sau đó không đụng LEASE_EXPIRED giữa chừng.
  const out = await run(plane, 'task.heartbeat', { requestId: 'req-00000031', taskId: 't1', expectedFence: 1, ttlMs: 300000 })
  assert.equal(out.ok, true)
  assert.equal(out.data.heartbeat, true)
  assert.equal(out.data.lease.expiresAt, fakes.now.value + 300000)
  // replay đúng payload (cùng fingerprint) ⇒ DUPLICATE trả lại kết quả đã ghi
  const dup = await run(plane, 'task.heartbeat', { requestId: 'req-00000031', taskId: 't1', expectedFence: 1, ttlMs: 300000 })
  assert.equal(dup.code, 'DUPLICATE')
  assert.equal(dup.ok, true)
  assert.equal(dup.data.lease.expiresAt, out.data.lease.expiresAt)
})

test('task.heartbeat fail-closed: wrong fence STALE_FENCE, truly expired LEASE_EXPIRED, non-running BLOCKED, ttlMs out of clamp INVALID_COMMAND', async () => {
  const { fakes, plane } = build()
  await run(plane, 'task.assign', { requestId: 'req-00000032', taskId: 't1' })
  fakes.tasks.get('t1').status = 'running'
  const wrongFence = await run(plane, 'task.heartbeat', { requestId: 'req-00000033', taskId: 't1', expectedFence: 99 })
  assert.equal(wrongFence.code, 'STALE_FENCE')
  // heartbeat kịp trong hạn ⇒ renew OK
  fakes.now.value += 30000
  const okRenew = await run(plane, 'task.heartbeat', { requestId: 'req-00000034', taskId: 't1', expectedFence: 1 })
  assert.equal(okRenew.ok, true)
  // lease hết hạn THẬT (không heartbeat kịp) ⇒ LEASE_EXPIRED fail-closed
  fakes.now.value += 120000
  const expired = await run(plane, 'task.heartbeat', { requestId: 'req-00000035', taskId: 't1', expectedFence: 1 })
  assert.equal(expired.code, 'LEASE_EXPIRED')
  // task không running ⇒ BLOCKED
  fakes.tasks.get('t1').status = 'accepted'
  const notRunning = await run(plane, 'task.heartbeat', { requestId: 'req-00000036', taskId: 't1', expectedFence: 1 })
  assert.equal(notRunning.code, 'BLOCKED')
  // ttlMs ngoài clamp [5s, 600s] bị contract từ chối TRƯỚC khi chạm lease
  fakes.tasks.get('t1').status = 'running'
  const badTtl = await run(plane, 'task.heartbeat', { requestId: 'req-00000037', taskId: 't1', expectedFence: 1, ttlMs: 999 })
  assert.equal(badTtl.code, 'INVALID_COMMAND')
})

test('an engine failure releases the lease instead of leaving it stuck', async () => {
  const { fakes, plane } = build()
  fakes.ports.engine.assign = async () => { throw new Error('spawn refused') }
  const out = await run(plane, 'task.assign', { requestId: 'req-00000027', taskId: 't1' })
  assert.equal(out.code, 'BLOCKED')
  const record = fakes.leaseRecords.get('t1')
  assert.equal(record.fence, 1)
  assert.equal(record.lease, null)
})
