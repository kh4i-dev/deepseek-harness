/** G4 Native WorkerHost contract and ownership registry (AXIOREN-REVIEW-17 G1.1). */
export * from './types.ts'
export {
  DuplicateWorkerError,
  IllegalWorkerTransition,
  StaleLeaseError,
  TerminalStateError,
  UnknownWorkerError,
  WorkerHostError,
  WorkerRegistry,
} from './registry.ts'
export { Win32ProcessWorkerHost, WorkerInputUnsupported, AtomicJobUnsupported, WorkerLifecycleSinkRequired } from './win32-host.ts'
export type { Win32ProcessWorkerHostOptions } from './win32-host.ts'
export {
  WORKER_JOURNAL_SCHEMA_VERSION,
  WorkerJournal,
  WorkerJournalError,
  WorkerJournalStaleLease,
} from './journal.ts'
export type { CanonicalJournalAppend, CanonicalJournalEvent, WorkerJournalAppend, WorkerJournalEvent } from './journal.ts'
export { WorkerLifecycleProjection } from './projection.ts'
export type { WorkerProjectionEntry } from './projection.ts'
export type { WorkerLifecycleNotification, WorkerLifecycleSink } from './types.ts'
