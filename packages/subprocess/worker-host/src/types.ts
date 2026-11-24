/** Typed contract for the G4 Native WorkerHost (AXIOREN-REVIEW-17 G1.1). */
import type { Branded, BrandedNumber } from '@deepseek-ai/dsh-brand'

/** Opaque worker identifier owned by the control plane. */
export type WorkerId = Branded<'WorkerId'>
/** Opaque task identifier from the AXIOREN control plane. */
export type TaskId = Branded<'TaskId'>
/** Opaque attempt identifier; one attempt owns at most one loop. */
export type AttemptId = Branded<'AttemptId'>
/** Monotonic lease generation; stale generations are rejected (A07). */
export type LeaseGeneration = BrandedNumber<'LeaseGeneration'>
/** Identifier of the host instance that spawned the worker. */
export type HostInstanceId = Branded<'HostInstanceId'>
/** Identifier of the runtime adapter the worker runs under. */
export type RuntimeAdapterId = Branded<'RuntimeAdapterId'>

/** OS-sourced process identity. PID reuse makes PID alone insufficient (A02). */
export interface WorkerProcessIdentity {
  readonly pid: number
  /** FILETIME from GetProcessTimes; sourced from the OS, never synthesized. */
  readonly processCreationTime: bigint
  readonly hostInstanceId: HostInstanceId
  readonly leaseGeneration: LeaseGeneration
  readonly runtimeAdapterId: RuntimeAdapterId
}

/** Lifecycle states. `exited` and `lost` are terminal: resurrection is rejected. */
export type WorkerState = 'spawning' | 'running' | 'stopping' | 'exited' | 'lost' | 'reconciling'

export const TERMINAL_STATES: readonly WorkerState[] = ['exited', 'lost']

export function isTerminal(state: WorkerState): boolean {
  return TERMINAL_STATES.includes(state)
}

/** Capabilities a worker may declare; cancellation degrades to force when absent. */
export type WorkerCapability = 'graceful-cancel' | 'force-terminate' | 'structured-stdio' | 'conpty-transport'

/** Every command names its worker, attempt and lease; stale leases are rejected. */
export interface WorkerCommand {
  readonly workerId: WorkerId
  readonly attemptId: AttemptId
  readonly leaseGeneration: LeaseGeneration
}

export interface SpawnWorkerCommand extends WorkerCommand {
  readonly taskId: TaskId
  readonly commandLine: string
  readonly args?: readonly string[]
  readonly capabilities?: readonly WorkerCapability[]
}

export interface StopWorkerCommand extends WorkerCommand {
  /** true = graceful cancel when supported, false = forced termination. */
  readonly graceful: boolean
}

/** Canonical lifecycle events mapped onto the existing journal schema (G1.4). */
export type WorkerEventType =
  | 'worker.spawn-requested'
  | 'worker.running'
  | 'worker.stopping'
  | 'worker.exited'
  | 'worker.lost'
  | 'worker.reconciliation-required'
  /** G2 Phase B: structured-stdio fault events — metadata only, never raw I/O. */
  | 'worker.frame.invalid'
  | 'worker.output.overflow'
  | 'worker.io.timeout'
  | 'worker.io.eof'
  | 'worker.protocol.error'
  /** One bounded counter summary per worker (no per-frame journal writes). */
  | 'worker.io.stats'

export interface WorkerEvent {
  readonly type: WorkerEventType
  readonly workerId: WorkerId
  readonly attemptId: AttemptId
  readonly leaseGeneration: LeaseGeneration
  readonly at: string
  readonly exitCode?: number
}

export interface WorkerRecord {
  readonly workerId: WorkerId
  readonly taskId: TaskId
  readonly attemptId: AttemptId
  readonly identity: WorkerProcessIdentity
  readonly state: WorkerState
  readonly capabilities: readonly WorkerCapability[]
  readonly exitCode?: number
  readonly updatedAt: string
}

/**
 * Typed lifecycle notification emitted by the host (G1.4 P0). The host NEVER
 * writes the canonical journal itself: it forwards these notifications to the
 * single journal owner through a `WorkerLifecycleSink`, so exactly one
 * authoritative append owner exists per journal file.
 */
export interface WorkerLifecycleNotification extends WorkerEvent {
  readonly taskId?: TaskId
  readonly hostInstanceId: HostInstanceId
  readonly pid?: number
  /** FILETIME, serialized losslessly (decimal string) by the journal owner. */
  readonly processCreationTime?: bigint
  /** Caller idempotency key: repeating a command with the same eventId is deduped. */
  readonly eventId?: string
  /** Correlation of this event to the originating command/intent. */
  readonly causationId?: string
  readonly reason?: string
  /**
   * G2 Phase B fault events: structured metadata only (code/reason/channel/
   * sideEffect) — never raw stdin/stdout/stderr bytes.
   */
  readonly detail?: Record<string, string | number>
}

/**
 * The canonical journal owner's receive side. Implementations own the seq
 * allocator, the append path, dedup and fencing; the host only emits.
 */
export interface WorkerLifecycleSink {
  emit(notification: WorkerLifecycleNotification): Promise<unknown>
}

/**
 * The G1.1 WorkerHost contract. One host instance owns its workers' OS process
 * trees; it never creates an execution loop. All commands carry the lease and
 * are rejected when stale. dispose() stops every owned worker (TERMINATE_ON_HOST_EXIT).
 */
export interface WorkerHost {
  readonly hostInstanceId: HostInstanceId
  spawnWorker(command: SpawnWorkerCommand): Promise<WorkerRecord>
  observeWorker(command: WorkerCommand): WorkerRecord
  sendInput(command: WorkerCommand, input: string): Promise<void>
  cancelWorker(command: StopWorkerCommand): Promise<WorkerRecord>
  stopWorker(command: StopWorkerCommand): Promise<WorkerRecord>
  getStatus(command: WorkerCommand): WorkerRecord
  reconcileWorker(command: WorkerCommand): Promise<WorkerRecord>
  dispose(): Promise<void>
}
