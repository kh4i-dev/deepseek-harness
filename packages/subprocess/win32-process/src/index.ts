/** Shared low-level Win32 process, stdio, and Job Object primitives. */

export { CONSOLE_CTRL_BREAK, CONSOLE_CTRL_C, ERROR_INVALID_HANDLE, ERROR_INSUFFICIENT_BUFFER } from './abi.ts'
export * from './errors.ts'
export { closePipeWrite, ERROR_BROKEN_PIPE, ERROR_OPERATION_ABORTED, PipeReader, writePipe } from './pipe-io.ts'
export {
  allocPtrSlot,
  allocUint32,
  allocUint64,
  decodePtr,
  decodeUint32,
  decodeUint64,
  encodePtr,
  encodeStartupInfoEx,
  allocStartupInfoEx,
  extendWin32ProcessBindings,
  isNullPtr,
  loadWin32ProcessBindings,
  throwLastError,
  throwWin32,
} from './ffi.ts'
export type {
  CurrentTokenProcessBindings,
  NativePtr,
  Win32ProcessBindings,
} from './ffi.ts'
export {
  closeHandleChecked,
  drainPipe,
  isJobEmpty,
  listJobProcessIds,
  pollProcessExit,
  probeConPtySupport,
  probeCreationTimeJobAssignment,
  probeCurrentTokenJobSupport,
  probeProcessIdentity,
  readProcessCreationTime,
  resumeProcess,
  spawnCurrentTokenJobProcessAtomic,
  spawnCurrentTokenJobProcessAtomicPiped,
  closeConPty,
  spawnCurrentTokenJobProcessConPty,
  spawnInheritedJobProcess,
  spawnCurrentTokenJobProcess,
  spawnPipedProcess,
  terminateJob,
  waitForProcessExit,
} from './process.ts'
export type {
  ConPtySpawnOptions,
  CurrentTokenStdioFileDescriptors,
  CurrentTokenProcessSpawnOptions,
  ProcessIdentityProbe,
  SpawnedJobProcess,
  SpawnedJobProcessConPty,
  SpawnedJobProcessPiped,
  SpawnedPipedProcess,
} from './process.ts'
