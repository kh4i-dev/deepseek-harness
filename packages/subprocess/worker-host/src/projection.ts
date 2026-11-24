/**
 * Replay projection over the worker journal (G1.4.4): folds canonical events
 * into per-worker lifecycle state. Deterministic — rebuilding from the same
 * journal always yields the same map. Terminal entries (exited/lost) are
 * tombstones: they survive registry pruning because the journal is the durable
 * record, so a pruned worker can never resurrect on replay (A08).
 */
import type { LeaseGeneration, WorkerId } from './types.ts'
import type { CanonicalJournalEvent, WorkerJournalEvent } from './journal.ts'
import { isTerminal, type WorkerState } from './types.ts'

function isWorkerEvent(event: CanonicalJournalEvent): event is WorkerJournalEvent {
  return event.type.startsWith('worker.')
}

export interface WorkerProjectionEntry {
  readonly workerId: WorkerId
  readonly state: WorkerState
  readonly leaseGeneration: LeaseGeneration
  readonly pid?: number
  readonly processCreationTime?: bigint
  readonly exitCode?: number
  readonly reason?: string
  /** eventId of the spawn-intent event this entry came from, if any. */
  readonly intentEventId?: string
  /** seq of the last event folded into this entry; replay watermark. */
  readonly lastSeq: number
}

const NEXT: Record<WorkerState, readonly string[]> = {
  spawning: ['worker.running', 'worker.stopping', 'worker.exited', 'worker.lost', 'worker.reconciliation-required'],
  running: ['worker.stopping', 'worker.exited', 'worker.lost', 'worker.reconciliation-required'],
  stopping: ['worker.exited', 'worker.lost', 'worker.reconciliation-required'],
  reconciling: ['worker.running', 'worker.exited', 'worker.lost'],
  exited: [],
  lost: [],
}

function stateOf(type: string): WorkerState | undefined {
  switch (type) {
    case 'worker.spawn-requested': return 'spawning'
    case 'worker.running': return 'running'
    case 'worker.stopping': return 'stopping'
    case 'worker.exited': return 'exited'
    case 'worker.lost': return 'lost'
    case 'worker.reconciliation-required': return 'reconciling'
    default: return undefined
  }
}

export class WorkerLifecycleProjection {
  readonly #entries = new Map<WorkerId, WorkerProjectionEntry>()

  /** Fold one event; non-worker canonical events are ignored, terminal states are sticky. */
  apply(event: CanonicalJournalEvent): void {
    if (!isWorkerEvent(event)) return
    const nextState = stateOf(event.type)
    if (nextState === undefined) return
    // A spawn-intent entry is superseded once any real lifecycle event for the
    // same attempt (matching causationId) lands: the real worker record owns it.
    if (event.type !== 'worker.spawn-requested') {
      for (const [id, entry] of this.#entries) {
        if (entry.state === 'spawning' && entry.intentEventId !== undefined && entry.intentEventId === event.causationId) {
          this.#entries.delete(id)
        }
      }
    }
    const workerId = event.payload.workerId
    const current = this.#entries.get(workerId)
    if (current !== undefined && isTerminal(current.state)) return
    const allowed = current === undefined ? ['worker.spawn-requested'] : NEXT[current.state]
    if (!allowed.includes(event.type)) return
    const pid = event.payload.pid ?? current?.pid
    const creation = event.payload.processCreationTime !== undefined
      ? BigInt(event.payload.processCreationTime)
      : current?.processCreationTime
    this.#entries.set(workerId, {
      workerId,
      state: nextState,
      leaseGeneration: event.payload.leaseGeneration,
      ...(pid !== undefined ? { pid } : {}),
      ...(creation !== undefined ? { processCreationTime: creation } : {}),
      ...(event.payload.exitCode !== undefined
        ? { exitCode: event.payload.exitCode }
        : current?.exitCode !== undefined ? { exitCode: current.exitCode } : {}),
      ...(event.payload.reason !== undefined ? { reason: event.payload.reason } : {}),
      ...(event.type === 'worker.spawn-requested'
        ? { intentEventId: event.eventId }
        : current?.intentEventId !== undefined ? { intentEventId: current.intentEventId } : {}),
      lastSeq: event.seq,
    })
  }

  get(workerId: WorkerId): WorkerProjectionEntry | undefined {
    return this.#entries.get(workerId)
  }

  /** All entries, insertion order; terminal entries are retained as tombstones. */
  entries(): readonly WorkerProjectionEntry[] {
    return [...this.#entries.values()]
  }

  /** Workers whose lifecycle is not terminal: they need reconciliation after a restart. */
  pendingReconciliation(): readonly WorkerProjectionEntry[] {
    return this.entries().filter(entry => !isTerminal(entry.state))
  }

  /** Rebuild a projection from the durable journal, oldest first. */
  static rebuild(events: readonly CanonicalJournalEvent[]): WorkerLifecycleProjection {
    const projection = new WorkerLifecycleProjection()
    const ordered = [...events].sort((a, b) => a.seq - b.seq)
    for (const event of ordered) projection.apply(event)
    return projection
  }
}
