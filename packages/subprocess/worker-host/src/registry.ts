/** In-memory ownership registry: the state machine behind the WorkerHost contract. */
import { HarnessError } from '@deepseek-ai/dsh-error'
import type {
  LeaseGeneration,
  StopWorkerCommand,
  WorkerCommand,
  WorkerEvent,
  WorkerEventType,
  WorkerId,
  WorkerRecord,
  WorkerState,
} from './types.ts'
import { isTerminal } from './types.ts'

export class WorkerHostError extends HarnessError {}

/** Duplicate spawn for a live worker id. */
export class DuplicateWorkerError extends WorkerHostError {
  constructor(workerId: WorkerId) {
    super(`worker ${workerId} already registered`, 'WORKER_DUPLICATE')
  }
}

/** Command lease does not match the worker's current lease (A07). */
export class StaleLeaseError extends WorkerHostError {
  constructor(workerId: WorkerId, expected: LeaseGeneration, received: LeaseGeneration) {
    super(`worker ${workerId}: stale lease ${received}, expected ${expected}`, 'WORKER_STALE_LEASE')
  }
}

/** Transition not allowed from the current state. */
export class IllegalWorkerTransition extends WorkerHostError {
  constructor(workerId: WorkerId, from: WorkerState, event: WorkerEventType) {
    super(`worker ${workerId}: ${event} not allowed from ${from}`, 'WORKER_ILLEGAL_TRANSITION')
  }
}

/** Terminal-state resurrection attempt (A10). */
export class TerminalStateError extends WorkerHostError {
  constructor(workerId: WorkerId, state: WorkerState) {
    super(`worker ${workerId} is terminal (${state}); resurrection rejected`, 'WORKER_TERMINAL')
  }
}

export class UnknownWorkerError extends WorkerHostError {
  constructor(workerId: WorkerId) {
    super(`unknown worker ${workerId}`, 'WORKER_UNKNOWN')
  }
}

const RECONCILE: WorkerEventType = 'worker.reconciliation-required'

const TRANSITIONS: Record<WorkerState, readonly WorkerEventType[]> = {
  spawning: ['worker.running', 'worker.lost', 'worker.exited', RECONCILE],
  running: ['worker.stopping', 'worker.lost', 'worker.exited', RECONCILE],
  stopping: ['worker.exited', 'worker.lost', RECONCILE],
  exited: [],
  lost: [],
  reconciling: ['worker.running', 'worker.exited', 'worker.lost'],
}

/**
 * Ownership table for one host instance. Pure state machine: no OS calls. The
 * real process layer (G1.2) drives it through `apply`; commands are validated
 * here so stale leases, duplicate stops and terminal resurrection are rejected
 * before any process is touched.
 */
export interface WorkerRegistryOptions {
  /** Synchronous listener for every emitted event (canonical journal mapping, G1.4). */
  readonly onEvent?: (event: WorkerEvent) => void
}

export class WorkerRegistry {
  readonly #workers = new Map<WorkerId, WorkerRecord>()
  readonly #events: WorkerEvent[] = []
  readonly #onEvent: ((event: WorkerEvent) => void) | undefined

  constructor(options: WorkerRegistryOptions = {}) {
    this.#onEvent = options.onEvent
  }

  get size(): number {
    return this.#workers.size
  }

  /** All events emitted so far, oldest first (canonical journal mapping source). */
  get events(): readonly WorkerEvent[] {
    return this.#events
  }

  /** Register a freshly spawned worker. Duplicate id with a different lease fails. */
  register(record: WorkerRecord): WorkerRecord {
    const existing = this.#workers.get(record.workerId)
    if (existing !== undefined) {
      if (existing.identity.leaseGeneration === record.identity.leaseGeneration) return existing
      throw new DuplicateWorkerError(record.workerId)
    }
    this.#workers.set(record.workerId, record)
    this.#emit({ type: 'worker.spawn-requested', workerId: record.workerId, attemptId: record.attemptId, leaseGeneration: record.identity.leaseGeneration, at: record.updatedAt })
    return record
  }

  get(command: WorkerCommand): WorkerRecord {
    return this.#lookup(command)
  }

  /**
   * Apply one lifecycle event after lease validation. Duplicate stop/cancel on
   * a stopping worker is an idempotent no-op (A08); terminal states reject any
   * further transition (A10).
   */
  apply(command: WorkerCommand, type: WorkerEventType, exitCode?: number): WorkerRecord {
    const current = this.#lookup(command)
    if (isTerminal(current.state)) {
      if (type === 'worker.stopping' && current.state === 'exited') {
        // Duplicate stop after exit: idempotent, no state regression (A08).
        return current
      }
      throw new TerminalStateError(current.workerId, current.state)
    }
    const allowed = TRANSITIONS[current.state]
    if (!allowed.includes(type)) throw new IllegalWorkerTransition(current.workerId, current.state, type)
    const state: WorkerState = type === 'worker.running' ? 'running'
      : type === 'worker.stopping' ? 'stopping'
        : type === 'worker.exited' ? 'exited'
          : type === 'worker.lost' ? 'lost'
            : type === 'worker.reconciliation-required' ? 'reconciling'
              : current.state
    const at = new Date().toISOString()
    const exit = exitCode !== undefined ? { exitCode } : {}
    const event: WorkerEvent = {
      type,
      workerId: current.workerId,
      attemptId: current.attemptId,
      leaseGeneration: current.identity.leaseGeneration,
      at,
      ...exit,
    }
    this.#emit(event)
    const next: WorkerRecord = { ...current, state, ...exit, updatedAt: at }
    this.#workers.set(current.workerId, next)
    return next
  }

  /**
   * Re-register a persisted record after a host restart. No spawn event is
   * emitted: the worker was spawned by a previous host instance.
   */
  adopt(record: WorkerRecord): WorkerRecord {
    const existing = this.#workers.get(record.workerId)
    if (existing !== undefined) {
      if (existing.identity.leaseGeneration === record.identity.leaseGeneration) return existing
      throw new DuplicateWorkerError(record.workerId)
    }
    this.#workers.set(record.workerId, record)
    return record
  }

  /** Reconciliation entry: marks the worker as requiring reconciliation. */
  beginReconciliation(command: WorkerCommand): WorkerRecord {
    return this.apply(command, 'worker.reconciliation-required')
  }

  /**
   * Drop terminal records (exited/lost). Terminal states can never resurrect, so
   * retention is bounded; the emitted events remain the durable record.
   * @returns number of records pruned.
   */
  pruneTerminal(): number {
    let pruned = 0
    for (const [id, record] of this.#workers) {
      if (isTerminal(record.state)) {
        this.#workers.delete(id)
        pruned += 1
      }
    }
    return pruned
  }

  /** Count of non-terminal (active) workers. */
  get activeCount(): number {
    let n = 0
    for (const record of this.#workers.values()) if (!isTerminal(record.state)) n += 1
    return n
  }

  /** Graceful cancel degrades to forced stop when the capability is absent. */
  resolveStopSemantics(record: WorkerRecord, command: StopWorkerCommand): 'graceful' | 'forced' {
    if (command.graceful && record.capabilities.includes('graceful-cancel')) return 'graceful'
    return 'forced'
  }

  #lookup(command: WorkerCommand): WorkerRecord {
    const record = this.#workers.get(command.workerId)
    if (record === undefined) throw new UnknownWorkerError(command.workerId)
    if (record.identity.leaseGeneration !== command.leaseGeneration) {
      throw new StaleLeaseError(command.workerId, record.identity.leaseGeneration, command.leaseGeneration)
    }
    return record
  }

  /** Look up a record by worker id without lease validation (journal enrichment). */
  snapshot(workerId: WorkerId): WorkerRecord | undefined {
    return this.#workers.get(workerId)
  }

  #emit(event: WorkerEvent): void {
    this.#events.push(event)
    this.#onEvent?.(event)
  }
}
