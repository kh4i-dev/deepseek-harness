/**
 * Single durable writer for worker lifecycle events in the canonical AXIOREN
 * journal (G1.4). One JSONL line per event, same envelope the bridge journal
 * uses (`seq`/`at`/`type`/`taskId`/`payload`), so the existing poller and
 * Observability derive worker spans without a second transport.
 *
 * Guarantees: one authoritative writer per file, monotonic `seq`, durable
 * append (write + fsync), idempotent dedup by `eventId`, stale-lease fencing
 * per worker, and torn-tail-tolerant reads.
 */
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, writeSync } from 'node:fs'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  TaskId,
  WorkerEventType,
  WorkerId,
  WorkerLifecycleNotification,
  WorkerLifecycleSink,
} from './types.ts'

export const WORKER_JOURNAL_SCHEMA_VERSION = 1

export class WorkerJournalError extends HarnessError {}

/** Append rejected: the worker's journal lease watermark is already higher (A06). */
export class WorkerJournalStaleLease extends WorkerJournalError {
  constructor(workerId: WorkerId, expected: LeaseGeneration, received: LeaseGeneration) {
    super(`worker ${workerId}: journal lease watermark ${expected}, refusing event with lease ${received}`, 'WORKER_JOURNAL_STALE_LEASE')
  }
}

/** One canonical journal line: the generic envelope shared with the bridge. */
export interface CanonicalJournalEvent {
  readonly eventId: string
  readonly seq: number
  readonly at: string
  readonly type: string
  readonly schemaVersion: number
  readonly taskId?: TaskId
  readonly causationId: string
  readonly payload: Record<string, unknown>
}

/** One canonical journal event carrying the worker lifecycle payload. */
export interface WorkerJournalEvent extends CanonicalJournalEvent {
  readonly type: WorkerEventType
  readonly payload: {
    readonly workerId: WorkerId
    readonly attemptId: AttemptId
    readonly leaseGeneration: LeaseGeneration
    readonly hostInstanceId: HostInstanceId
    readonly pid?: number
    readonly processCreationTime?: string
    readonly exitCode?: number
    readonly reason?: string
    readonly detail?: Record<string, string | number>
  }
}

/** Append input for a non-worker canonical event (goal/task plane) via the same owner. */
export interface CanonicalJournalAppend {
  readonly type: string
  readonly payload: Record<string, unknown>
  readonly taskId?: TaskId
  readonly eventId?: string
  readonly causationId?: string
  readonly at?: string
}

function isWorkerEventType(type: string): type is WorkerEventType {
  return type.startsWith('worker.')
}

/** Input for one append; the writer owns eventId/seq/at/schemaVersion. */
export interface WorkerJournalAppend {
  readonly type: WorkerEventType
  readonly workerId: WorkerId
  readonly attemptId: AttemptId
  readonly leaseGeneration: LeaseGeneration
  readonly hostInstanceId: HostInstanceId
  readonly taskId?: TaskId
  /** Caller-supplied idempotency key; a repeat append is a no-op (A05). */
  readonly eventId?: string
  readonly causationId?: string
  readonly at?: string
  readonly pid?: number
  readonly processCreationTime?: bigint
  readonly exitCode?: number
  readonly reason?: string
  /** G2 Phase B fault metadata (code/reason/channel/sideEffect) — never raw I/O. */
  readonly detail?: Record<string, string | number>
}

interface MutableState {
  seq: number
  eventIds: Set<string>
  /** Per-worker highest lease generation ever appended (stale-lease fence). */
  leaseWatermarks: Map<WorkerId, LeaseGeneration>
}

/** Narrow one parsed JSONL row; torn or malformed lines are rejected. */
function isCanonicalJournalEvent(value: unknown): value is CanonicalJournalEvent {
  if (typeof value !== 'object' || value === null) return false
  const rec = value as Record<string, unknown>
  if (typeof rec.seq !== 'number' || typeof rec.type !== 'string' || typeof rec.eventId !== 'string') return false
  return typeof rec.payload === 'object' && rec.payload !== null
}

/** Parse a journal file body; torn tail lines and malformed rows are skipped. */
function parseJournalLines(raw: string): CanonicalJournalEvent[] {
  const events: CanonicalJournalEvent[] = []
  for (const line of raw.split('\n')) {
    if (line.trim() === '') continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch { continue }
    if (isCanonicalJournalEvent(parsed)) events.push(parsed)
  }
  return events
}

/** Narrow a canonical event to a worker event; non-worker types are rejected. */
function asWorkerEvent(event: CanonicalJournalEvent): WorkerJournalEvent | undefined {
  if (!isWorkerEventType(event.type)) return undefined
  const payload = event.payload
  if (typeof payload.workerId !== 'string' || typeof payload.attemptId !== 'string') return undefined
  if (typeof payload.leaseGeneration !== 'number' || typeof payload.hostInstanceId !== 'string') return undefined
  return event as WorkerJournalEvent
}

/**
 * Canonical-side journal writer (G1.4 P0). This class is owned by the journal
 * owner component — never by the WorkerHost — and implements the host-facing
 * `WorkerLifecycleSink`, so there is exactly one append owner per journal file.
 * Kept usable standalone for isolated owner-side tests.
 */
export class WorkerJournal implements WorkerLifecycleSink {
  readonly #path: string
  #fd: number | undefined
  #state: MutableState
  #tail: Promise<void> = Promise.resolve()

  constructor(path: string) {
    this.#path = path
    this.#state = { seq: 0, eventIds: new Set(), leaseWatermarks: new Map() }
    if (existsSync(path)) {
      for (const event of parseJournalLines(readFileSync(path, 'utf8'))) {
        this.#state.seq = Math.max(this.#state.seq, event.seq)
        this.#state.eventIds.add(event.eventId)
        const worker = asWorkerEvent(event)
        if (worker !== undefined) {
          const { workerId, leaseGeneration } = worker.payload
          const prior = this.#state.leaseWatermarks.get(workerId)
          if (prior === undefined || leaseGeneration > prior) this.#state.leaseWatermarks.set(workerId, leaseGeneration)
        }
      }
    }
  }

  get path(): string {
    return this.#path
  }

  /**
   * Append one event durably. Serialized through one promise chain so concurrent
   * callers cannot interleave writes; `seq` stays gap-free.
   * @returns the appended event, or the existing event when `eventId` repeats (dedup).
   * @throws {WorkerJournalStaleLease} when the event's lease is below the worker's watermark.
   */
  append(input: WorkerJournalAppend): Promise<WorkerJournalEvent> {
    const watermark = this.#state.leaseWatermarks.get(input.workerId)
    if (watermark !== undefined && input.leaseGeneration < watermark) {
      throw new WorkerJournalStaleLease(input.workerId, watermark, input.leaseGeneration)
    }
    if (input.eventId !== undefined && this.#state.eventIds.has(input.eventId)) {
      return Promise.resolve(this.#byEventId(input.eventId) as WorkerJournalEvent)
    }
    const run = this.#tail.then(() => this.#appendNow(input))
    this.#tail = run.then(() => undefined, () => undefined)
    return run
  }

  /**
   * Append a non-worker canonical event (goal/task plane) through the SAME
   * owner, chain and seq allocator: interleaved appends stay unique and
   * gap-free, and replay is deterministic (REVIEW-25 STEP 1).
   */
  appendCanonical(input: CanonicalJournalAppend): Promise<CanonicalJournalEvent> {
    if (input.eventId !== undefined && this.#state.eventIds.has(input.eventId)) {
      return Promise.resolve(this.#byEventId(input.eventId) as CanonicalJournalEvent)
    }
    const run = this.#tail.then(() => this.#appendCanonicalNow(input))
    this.#tail = run.then(() => undefined, () => undefined)
    return run
  }

  /** Sink entry point: one host notification becomes one deduped durable event. */
  emit(notification: WorkerLifecycleNotification): Promise<WorkerJournalEvent> {
    return this.append({
      type: notification.type,
      workerId: notification.workerId,
      attemptId: notification.attemptId,
      leaseGeneration: notification.leaseGeneration,
      hostInstanceId: notification.hostInstanceId,
      ...(notification.taskId !== undefined ? { taskId: notification.taskId } : {}),
      ...(notification.eventId !== undefined ? { eventId: notification.eventId } : {}),
      causationId: notification.causationId ?? notification.eventId ?? notification.attemptId,
      at: notification.at,
      ...(notification.pid !== undefined ? { pid: notification.pid } : {}),
      ...(notification.processCreationTime !== undefined ? { processCreationTime: notification.processCreationTime } : {}),
      ...(notification.exitCode !== undefined ? { exitCode: notification.exitCode } : {}),
      ...(notification.reason !== undefined ? { reason: notification.reason } : {}),
      ...(notification.detail !== undefined ? { detail: notification.detail } : {}),
    })
  }

  /** All durable canonical events, oldest first; torn tail lines are skipped. */
  readAll(): CanonicalJournalEvent[] {
    if (!existsSync(this.#path)) return []
    return parseJournalLines(readFileSync(this.#path, 'utf8'))
  }

  /** Only the worker.* events, narrowed; goal/task lines are skipped. */
  readWorkerEvents(): WorkerJournalEvent[] {
    return this.readAll().flatMap((event) => {
      const worker = asWorkerEvent(event)
      return worker !== undefined ? [worker] : []
    })
  }

  /** Release the append descriptor. */
  close(): void {
    if (this.#fd !== undefined) {
      closeSync(this.#fd)
      this.#fd = undefined
    }
  }

  #byEventId(eventId: string): CanonicalJournalEvent | undefined {
    return this.readAll().find(event => event.eventId === eventId)
  }

  #appendCanonicalNow(input: CanonicalJournalAppend): CanonicalJournalEvent {
    if (this.#fd === undefined) this.#fd = openSync(this.#path, 'a')
    const event: CanonicalJournalEvent = {
      eventId: input.eventId ?? randomUUID(),
      seq: this.#state.seq + 1,
      at: input.at ?? new Date().toISOString(),
      type: input.type,
      schemaVersion: WORKER_JOURNAL_SCHEMA_VERSION,
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      causationId: input.causationId ?? input.eventId ?? randomUUID(),
      payload: input.payload,
    }
    writeSync(this.#fd, `${JSON.stringify(event)}\n`)
    fsyncSync(this.#fd)
    this.#state.seq = event.seq
    this.#state.eventIds.add(event.eventId)
    return event
  }

  #appendNow(input: WorkerJournalAppend): WorkerJournalEvent {
    if (this.#fd === undefined) this.#fd = openSync(this.#path, 'a')
    const event: WorkerJournalEvent = {
      eventId: input.eventId ?? randomUUID(),
      seq: this.#state.seq + 1,
      at: input.at ?? new Date().toISOString(),
      type: input.type,
      schemaVersion: WORKER_JOURNAL_SCHEMA_VERSION,
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      causationId: input.causationId ?? input.attemptId,
      payload: {
        workerId: input.workerId,
        attemptId: input.attemptId,
        leaseGeneration: input.leaseGeneration,
        hostInstanceId: input.hostInstanceId,
        ...(input.pid !== undefined ? { pid: input.pid } : {}),
        ...(input.processCreationTime !== undefined ? { processCreationTime: input.processCreationTime.toString() } : {}),
        ...(input.exitCode !== undefined ? { exitCode: input.exitCode } : {}),
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
        ...(input.detail !== undefined ? { detail: input.detail } : {}),
      },
    }
    writeSync(this.#fd, `${JSON.stringify(event)}\n`)
    fsyncSync(this.#fd)
    this.#state.seq = event.seq
    this.#state.eventIds.add(event.eventId)
    const prior = this.#state.leaseWatermarks.get(input.workerId)
    if (prior === undefined || input.leaseGeneration > prior) {
      this.#state.leaseWatermarks.set(input.workerId, input.leaseGeneration)
    }
    return event
  }
}
