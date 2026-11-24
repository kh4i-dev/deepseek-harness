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
export { Win32ProcessWorkerHost, WorkerInputUnsupported, WorkerInputNotRunning, AtomicJobUnsupported, WorkerLifecycleSinkRequired } from './win32-host.ts'
export type { Win32ProcessWorkerHostOptions } from './win32-host.ts'
export { ConPtyClosed, ConPtyIoTimeout, ConPtyTransportAdapter } from './conpty.ts'
export type { ConPtyTransportOptions } from './conpty.ts'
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
export {
  STDIO_DEFAULT_INPUT_TIMEOUT_MS,
  STDIO_DEFAULT_MAX_BUFFERED_FRAMES,
  STDIO_DEFAULT_MAX_FRAME_BYTES,
  STDIO_DEFAULT_MAX_RETAINED_OUTPUT_BYTES,
  STDIO_MAX_REMEMBERED_INPUT_IDS,
  StdioDuplicateInput,
  StdioFrameInvalid,
  StdioIoTimeout,
  StdioProcessExited,
  StructuredStdioAdapter,
} from './stdio.ts'
export type {
  InputDelivery,
  InputDeliveryStatus,
  OutputChannelSnapshot,
  StdioFrame,
  StdioStats,
  StructuredStdioAdapterOptions,
} from './stdio.ts'
