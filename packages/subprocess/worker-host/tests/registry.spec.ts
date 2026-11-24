import { describe, expect, it } from 'vitest'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import {
  DuplicateWorkerError,
  IllegalWorkerTransition,
  StaleLeaseError,
  TerminalStateError,
  UnknownWorkerError,
  WorkerRegistry,
} from '../src/index.ts'
import type { WorkerCommand, WorkerRecord, WorkerId, AttemptId, TaskId, HostInstanceId, RuntimeAdapterId, LeaseGeneration } from '../src/index.ts'

const workerId = brandString<WorkerId>('w-1')
const attemptId = brandString<AttemptId>('a-1')
const taskId = brandString<TaskId>('t-1')
const hostInstanceId = brandString<HostInstanceId>('host-1')
const runtimeAdapterId = brandString<RuntimeAdapterId>('adapter-1')
const lease = brandNumber<LeaseGeneration>(1)

function record(overrides: Partial<WorkerRecord> = {}): WorkerRecord {
  return {
    workerId,
    taskId,
    attemptId,
    identity: { pid: 4242, processCreationTime: 133_000_000_000_000_000n, hostInstanceId, leaseGeneration: lease, runtimeAdapterId },
    state: 'spawning',
    capabilities: ['graceful-cancel', 'force-terminate'],
    updatedAt: '2026-11-24T00:00:00.000Z',
    ...overrides,
  }
}

function command(overrides: Partial<WorkerCommand> = {}): WorkerCommand {
  return { workerId, attemptId, leaseGeneration: lease, ...overrides }
}

describe('WorkerRegistry', () => {
  it('registers a spawned worker and emits worker.spawn-requested', () => {
    const registry = new WorkerRegistry()
    const created = registry.register(record())
    expect(created.state).toBe('spawning')
    expect(registry.size).toBe(1)
    expect(registry.events.map(e => e.type)).toEqual(['worker.spawn-requested'])
  })

  it('rejects a duplicate worker id with a different lease', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    expect(() => registry.register(record({ identity: { ...record().identity, leaseGeneration: brandNumber<LeaseGeneration>(2) } }))).toThrow(DuplicateWorkerError)
  })

  it('treats a duplicate register with the same lease as an idempotent no-op', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    const again = registry.register(record())
    expect(again.state).toBe('spawning')
    expect(registry.events).toHaveLength(1)
  })

  it('rejects commands from an unknown worker', () => {
    const registry = new WorkerRegistry()
    expect(() => registry.get(command({ workerId: brandString<WorkerId>('w-x') }))).toThrow(UnknownWorkerError)
  })

  it('rejects commands with a stale lease generation (A07)', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    expect(() => registry.get(command({ leaseGeneration: brandNumber<LeaseGeneration>(0) }))).toThrow(StaleLeaseError)
    expect(() => registry.apply(command({ leaseGeneration: brandNumber<LeaseGeneration>(2) }), 'worker.stopping')).toThrow(StaleLeaseError)
  })

  it('walks spawning → running → stopping → exited and records the exit code', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    registry.apply(command(), 'worker.running')
    registry.apply(command(), 'worker.stopping')
    const exited = registry.apply(command(), 'worker.exited', 0)
    expect(exited.state).toBe('exited')
    expect(exited.exitCode).toBe(0)
    expect(registry.events.map(e => e.type)).toEqual([
      'worker.spawn-requested',
      'worker.running',
      'worker.stopping',
      'worker.exited',
    ])
    expect(registry.events.at(-1)?.exitCode).toBe(0)
  })

  it('treats a duplicate stop after exit as an idempotent no-op (A08)', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    registry.apply(command(), 'worker.running')
    registry.apply(command(), 'worker.stopping')
    registry.apply(command(), 'worker.exited', 0)
    const again = registry.apply(command(), 'worker.stopping')
    expect(again.state).toBe('exited')
    expect(registry.events.filter(e => e.type === 'worker.stopping')).toHaveLength(1)
  })

  it('rejects terminal-state resurrection (A10)', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    registry.apply(command(), 'worker.lost')
    expect(() => registry.apply(command(), 'worker.running')).toThrow(TerminalStateError)
  })

  it('rejects illegal transitions from the current state', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    expect(() => registry.apply(command(), 'worker.stopping')).toThrow(IllegalWorkerTransition)
  })

  it('supports reconciliation: reconciling → running or exited', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    registry.apply(command(), 'worker.running')
    registry.beginReconciliation(command())
    expect(registry.get(command()).state).toBe('reconciling')
    registry.apply(command(), 'worker.running')
    expect(registry.get(command()).state).toBe('running')
  })

  it('degrades graceful cancel to forced stop without the capability', () => {
    const registry = new WorkerRegistry()
    const bare = record({ capabilities: ['force-terminate'] })
    registry.register(bare)
    const semantics = registry.resolveStopSemantics(registry.get(command()), { ...command(), graceful: true })
    expect(semantics).toBe('forced')
    const graceful = registry.resolveStopSemantics(registry.get(command()), { ...command(), graceful: false })
    expect(graceful).toBe('forced')
  })

  it('keeps graceful cancel when the capability is declared', () => {
    const registry = new WorkerRegistry()
    registry.register(record())
    const semantics = registry.resolveStopSemantics(registry.get(command()), { ...command(), graceful: true })
    expect(semantics).toBe('graceful')
  })
})
