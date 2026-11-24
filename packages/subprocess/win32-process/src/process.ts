/** Typed Win32 process operations over the shared binding table. */

import * as abi from './abi.ts'
import { inheritedControlStdio } from './control-stdio.ts'
import {
  allocProcessInfo,
  allocPtrSlot,
  allocStartupInfo,
  allocStartupInfoEx,
  allocUint32,
  allocUint64,
  decodeProcessInfo,
  decodePtr,
  decodeUint32,
  decodeUint64,
  encodePtr,
  encodeStartupInfo,
  encodeStartupInfoEx,
  errorText,
  isNullPtr,
  throwLastError,
  throwWin32,
} from './ffi.ts'
import type { CurrentTokenProcessBindings, NativePtr, Win32ProcessBindings } from './ffi.ts'
import { requireKoffi } from './koffi.ts'

/**
 * Quote one argument according to CommandLineToArgvW parsing.
 * @param argument - one argv entry.
 * @returns bare or quoted command-line segment.
 */
export function quoteArg(argument: string): string {
  if (argument === '') return '""'
  if (!/[\s"]/u.test(argument)) return argument
  let quoted = '"'
  for (let index = 0; index < argument.length; index++) {
    let backslashes = 0
    while (index < argument.length && argument.charAt(index) === '\\') {
      backslashes += 1
      index += 1
    }
    if (index === argument.length) {
      quoted += '\\'.repeat(backslashes * 2)
    } else if (argument.charAt(index) === '"') {
      quoted += '\\'.repeat(backslashes * 2 + 1) + '"'
    } else {
      quoted += '\\'.repeat(backslashes) + argument.charAt(index)
    }
  }
  return quoted + '"'
}

/**
 * Build the mutable command line accepted by CreateProcessAsUserW.
 * @param program - executable argv entry.
 * @param args - remaining argv entries.
 * @returns joined Win32 command line.
 */
export function buildCommandLine(program: string, args: readonly string[]): string {
  return [program, ...args].map(quoteArg).join(' ')
}

function compareWindowsEnvironmentKeys(
  [left]: readonly [string, string],
  [right]: readonly [string, string],
): number {
  const foldedLeft = left.toUpperCase()
  const foldedRight = right.toUpperCase()
  return foldedLeft < foldedRight ? -1 : foldedLeft > foldedRight ? 1 : 0
}

function encodeWindowsEnvironment(env: Readonly<Record<string, string>>): Buffer {
  const entries = Object.entries(env).sort(compareWindowsEnvironmentKeys)
  const strings = entries.map(([key, value]) => `${key}=${value}`)
  return Buffer.from(`${strings.join('\0')}\0\0`, 'utf16le')
}

interface ProcessSpawnOptions {
  /** Executable argv entry passed through CreateProcess. */
  command: string
  /** Arguments excluding the executable. */
  args: readonly string[]
  /** Existing child working directory. */
  cwd: string
}

/** Ordinary process creation inputs used by the local Win32 runner. */
export interface CurrentTokenProcessSpawnOptions extends ProcessSpawnOptions {
  /** Resolved executable path passed separately from the preserved argv entry. */
  applicationName: string
  /** Complete target environment passed without mutating the runner. */
  env: Readonly<Record<string, string>>
  /** Runner CRT descriptors carrying target stdin, stdout, and stderr. */
  stdio: CurrentTokenStdioFileDescriptors
}

/** Runner CRT descriptors whose OS handles become the target standard handles. */
export interface CurrentTokenStdioFileDescriptors {
  stdin: number
  stdout: number
  stderr: number
  /** Optional carrier and target descriptor for the inherited control pipe. */
  control?: 7
}

/** Restricted-token process creation inputs owned by the Windows ACL sandbox. */
export interface RestrictedProcessSpawnOptions extends ProcessSpawnOptions {
  /** Restricted primary token supplied by sandbox policy. */
  token: NativePtr
  /** Optional control pipe inherited at the same descriptor in the payload. */
  controlFileDescriptor?: 7
}

/** Piped child resources whose process and read handles remain caller-owned. */
export interface SpawnedPipedProcess {
  /** Direct child process id. */
  pid: number
  /** Process handle closed by waitForProcessExit. */
  process: NativePtr
  /** Stdout pipe read end closed by drainPipe. */
  stdoutRead: NativePtr
  /** Stderr pipe read end closed by drainPipe. */
  stderrRead: NativePtr
}

/** Suspended child assigned to one caller-owned kill-on-close Job before resume. */
export interface SpawnedJobProcess {
  /** Direct child process id. */
  pid: number
  /** Process handle closed by waitForProcessExit. */
  process: NativePtr
  /** Job handle closed by the lifecycle owner. */
  job: NativePtr
}

interface PipePair {
  read: NativePtr
  write: NativePtr
}

function freeNative(pointer: NativePtr | undefined): void {
  if (pointer !== undefined) requireKoffi().free(pointer)
}

function closeBestEffort(api: Win32ProcessBindings, handle: NativePtr | null | undefined): void {
  if (!isNullPtr(handle)) api.closeHandle(handle)
}

function createPipe(api: Win32ProcessBindings, owned: Set<NativePtr>): PipePair {
  const readSlot = allocPtrSlot()
  let writeSlot: NativePtr | undefined
  try {
    writeSlot = allocPtrSlot()
    if (api.createPipe(readSlot, writeSlot, null, 0) === 0) throwLastError(api, 'CreatePipe')
    const read = decodePtr(readSlot)
    const write = decodePtr(writeSlot)
    if (read === null || write === null) {
      closeBestEffort(api, read)
      closeBestEffort(api, write)
      throwLastError(api, 'CreatePipe', 'null pipe handle')
    }
    owned.add(read)
    owned.add(write)
    return { read, write }
  } finally {
    freeNative(writeSlot)
    requireKoffi().free(readSlot)
  }
}

/**
 * Create a pipe whose ends are inheritable. ConPTY hands these ends to the
 * conhost it launches, so non-inheritable ends make the console fail to start
 * and the child dies with STATUS_DLL_INIT_FAILED.
 */
function createInheritablePipe(api: Win32ProcessBindings, owned: Set<NativePtr>): PipePair {
  const readSlot = allocPtrSlot()
  let writeSlot: NativePtr | undefined
  // SECURITY_ATTRIBUTES {DWORD nLength; LPVOID lpSecurityDescriptor; BOOL bInheritHandle}
  const attributes = Buffer.alloc(24)
  attributes.writeUInt32LE(24, 0)
  attributes.writeUInt32LE(1, 16)
  try {
    writeSlot = allocPtrSlot()
    if (api.createPipe(readSlot, writeSlot, attributes as never, 0) === 0) throwLastError(api, 'CreatePipe(inheritable)')
    const read = decodePtr(readSlot)
    const write = decodePtr(writeSlot)
    if (read === null || write === null) {
      closeBestEffort(api, read)
      closeBestEffort(api, write)
      throwLastError(api, 'CreatePipe', 'null inheritable pipe handle')
    }
    owned.add(read)
    owned.add(write)
    return { read, write }
  } finally {
    freeNative(writeSlot)
    requireKoffi().free(readSlot)
  }
}

/* v8 ignore next -- each successfully decoded pipe end is uniquely owned. */
function closeOwned(api: Win32ProcessBindings, owned: Set<NativePtr>, handle: NativePtr): void {
  if (!owned.delete(handle)) return
  api.closeHandle(handle)
}

function closeAllOwned(api: Win32ProcessBindings, owned: Set<NativePtr>): void {
  for (const handle of owned) api.closeHandle(handle)
  owned.clear()
}

function createRestrictedProcess(
  api: Win32ProcessBindings,
  options: RestrictedProcessSpawnOptions,
  commandLine: string,
  creationFlags: number,
  startupInfo: NativePtr,
  processInfo: NativePtr,
): number {
  // The sandbox mutates its process environment before this call. Passing an
  // explicit block through Koffi makes CreateProcessAsUserW reject the request
  // with ERROR_INVALID_PARAMETER, so lpEnvironment remains NULL.
  return api.createProcessAsUserW(
    options.token,
    null,
    commandLine,
    null,
    null,
    1,
    creationFlags,
    null,
    options.cwd,
    startupInfo,
    processInfo,
  )
}

/**
 * Spawn a process with anonymous-pipe stdout/stderr and immediate stdin EOF.
 * New console windows start hidden without changing console inheritance.
 * @param api - active binding table.
 * @param options - command, cwd, args, and restricted primary token.
 * @returns caller-owned process and pipe read handles.
 */
export function spawnPipedProcess(
  api: Win32ProcessBindings,
  options: RestrictedProcessSpawnOptions,
): SpawnedPipedProcess {
  const owned = new Set<NativePtr>()
  let startupInfo: NativePtr | undefined
  let processInfo: NativePtr | undefined
  try {
    const stdIn = createPipe(api, owned)
    const stdOut = createPipe(api, owned)
    const stdErr = createPipe(api, owned)
    for (const [handle, label] of [
      [stdIn.read, 'stdin read end'],
      [stdOut.write, 'stdout write end'],
      [stdErr.write, 'stderr write end'],
    ] as const) {
      if (api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, abi.HANDLE_FLAG_INHERIT) === 0) {
        throwLastError(api, 'SetHandleInformation', label)
      }
    }
    startupInfo = allocStartupInfo()
    encodeStartupInfo(startupInfo, {
      cb: abi.STARTUPINFOW_SIZE,
      dwFlags: abi.STARTF_USESTDHANDLES | abi.STARTF_USESHOWWINDOW,
      wShowWindow: abi.SW_HIDE,
      hStdInput: stdIn.read,
      hStdOutput: stdOut.write,
      hStdError: stdErr.write,
    })
    processInfo = allocProcessInfo()
    const created = createRestrictedProcess(
      api,
      options,
      buildCommandLine(options.command, options.args),
      0,
      startupInfo,
      processInfo,
    )
    if (created === 0) {
      const win32Code = api.getLastError()
      throwWin32(api, 'CreateProcessAsUserW', win32Code, `command: ${options.command}, cwd: ${options.cwd}`)
    }
    const info = decodeProcessInfo(processInfo)
    if (info.hProcess === null || info.hThread === null) {
      if (info.hProcess !== null) api.terminateProcess(info.hProcess, 1)
      closeBestEffort(api, info.hThread)
      closeBestEffort(api, info.hProcess)
      throw new Error(`CreateProcessAsUserW succeeded but returned null process/thread handles (pid ${info.dwProcessId})`)
    }
    closeOwned(api, owned, stdIn.read)
    closeOwned(api, owned, stdIn.write)
    closeOwned(api, owned, stdOut.write)
    closeOwned(api, owned, stdErr.write)
    closeBestEffort(api, info.hThread)
    owned.delete(stdOut.read)
    owned.delete(stdErr.read)
    return {
      pid: info.dwProcessId,
      process: info.hProcess,
      stdoutRead: stdOut.read,
      stderrRead: stdErr.read,
    }
  } catch (error) {
    closeAllOwned(api, owned)
    throw error
  } finally {
    freeNative(processInfo)
    freeNative(startupInfo)
  }
}

/**
 * Drain one anonymous pipe until the writer closes it.
 * @param api - active binding table.
 * @param handle - caller-owned pipe read end.
 * @returns complete bytes read before EOF; the handle is always closed.
 * @throws when a Win32 pipe operation fails.
 */
export async function drainPipe(
  api: Win32ProcessBindings,
  handle: NativePtr,
): Promise<Buffer> {
  const chunks: Buffer[] = []
  let countSlot: NativePtr | undefined
  try {
    countSlot = allocUint32()
    for (;;) {
      const peeked = api.peekNamedPipe(handle, null, 0, null, countSlot, null)
      if (peeked === 0) {
        const win32Code = api.getLastError()
        if (win32Code === abi.ERROR_BROKEN_PIPE || win32Code === abi.ERROR_NO_DATA) break
        throwLastError(api, 'PeekNamedPipe', `drain failure after ${chunks.length} chunk(s)`)
      }
      const available = decodeUint32(countSlot)
      if (available > 0) {
        const chunk = Buffer.alloc(available)
        if (api.readFile(handle, chunk, chunk.length, countSlot, null) === 0) {
          throwLastError(api, 'ReadFile', `drain failure after ${chunks.length} chunk(s)`)
        }
        chunks.push(chunk.subarray(0, decodeUint32(countSlot)))
      }
      await new Promise<void>(resolve => setTimeout(resolve, 1))
    }
    return Buffer.concat(chunks)
  } finally {
    freeNative(countSlot)
    api.closeHandle(handle)
  }
}

/**
 * Wait for a process and always close its handle.
 * @param api - active binding table.
 * @param process - caller-owned process handle.
 * @returns direct process exit code.
 */
export function waitForProcessExit(api: Win32ProcessBindings, process: NativePtr): number {
  let exitCodeSlot: NativePtr | undefined
  try {
    if (api.waitForSingleObject(process, abi.INFINITE) === 0xFFFFFFFF) {
      throwLastError(api, 'WaitForSingleObject')
    }
    exitCodeSlot = allocUint32()
    if (api.getExitCodeProcess(process, exitCodeSlot) === 0) throwLastError(api, 'GetExitCodeProcess')
    return decodeUint32(exitCodeSlot)
  } finally {
    freeNative(exitCodeSlot)
    api.closeHandle(process)
  }
}

function createKillOnCloseJob(api: Win32ProcessBindings): NativePtr {
  const job = api.createJobObjectW(null, null)
  if (isNullPtr(job)) throwLastError(api, 'CreateJobObjectW')
  const information = Buffer.alloc(abi.JOBOBJECT_EXTENDED_LIMIT_SIZE)
  information.writeUInt32LE(
    abi.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    abi.JOBOBJECT_EXTENDED_LIMIT_FLAGS_OFFSET,
  )
  if (api.setInformationJobObject(
    job,
    abi.JobObjectExtendedLimitInformation,
    information,
    information.length,
  ) === 0) {
    const win32Code = api.getLastError()
    api.closeHandle(job)
    throwWin32(api, 'SetInformationJobObject', win32Code)
  }
  return job
}

interface ProcessStandardHandles {
  stdin: NativePtr
  stdout: NativePtr
  stderr: NativePtr
  control?: { fileDescriptor: 7; handle: NativePtr }
}

// Koffi exposes PVOID as an unsigned 64-bit bigint on supported Windows hosts.
const UV_INVALID_OS_FILE_HANDLE = 0xffff_ffff_ffff_ffffn
const UV_INVALID_FILE_DESCRIPTOR = 0xffff_ffff_ffff_fffen

function inheritedStandardHandles(api: Win32ProcessBindings, controlFileDescriptor?: 7): ProcessStandardHandles {
  const get = (selector: number, label: string): NativePtr => {
    const handle = api.getStdHandle(selector)
    if (!isNullPtr(handle)) return handle
    throwLastError(api, 'GetStdHandle', `null ${label} handle`)
  }
  return {
    stdin: get(abi.STD_INPUT_HANDLE, 'stdin'),
    stdout: get(abi.STD_OUTPUT_HANDLE, 'stdout'),
    stderr: get(abi.STD_ERROR_HANDLE, 'stderr'),
    ...controlFileDescriptor === undefined ? {} : {
      control: { fileDescriptor: controlFileDescriptor, handle: descriptorHandle(api, controlFileDescriptor, 'control') },
    },
  }
}

function descriptorHandle(api: Win32ProcessBindings, fileDescriptor: number, label: string): NativePtr {
  const handle = api.uvGetOsfhandle(fileDescriptor)
  if (
    isNullPtr(handle)
      || handle === UV_INVALID_OS_FILE_HANDLE
      || handle === UV_INVALID_FILE_DESCRIPTOR
  ) {
    throw new Error(`uv_get_osfhandle returned an invalid handle for target ${label} fd ${String(fileDescriptor)}`)
  }
  return handle
}

function targetCarrierHandles(
  api: CurrentTokenProcessBindings,
  descriptors: CurrentTokenStdioFileDescriptors,
): ProcessStandardHandles {
  return {
    stdin: descriptorHandle(api, descriptors.stdin, 'stdin'),
    stdout: descriptorHandle(api, descriptors.stdout, 'stdout'),
    stderr: descriptorHandle(api, descriptors.stderr, 'stderr'),
    ...descriptors.control === undefined ? {} : {
      control: { fileDescriptor: descriptors.control, handle: descriptorHandle(api, descriptors.control, 'control') },
    },
  }
}

/** Shared suspended-create, Job-assignment, and resume lifecycle. */
function spawnJobProcess(
  api: Win32ProcessBindings,
  options: ProcessSpawnOptions,
  resolveStdio: () => ProcessStandardHandles,
  createName: 'CreateProcessAsUserW' | 'CreateProcessW',
  create: (startupInfo: NativePtr, processInfo: NativePtr) => number,
): SpawnedJobProcess {
  const job = createKillOnCloseJob(api)
  const enabled: NativePtr[] = []
  let startupInfo: NativePtr | undefined
  let processInfo: NativePtr | undefined
  let controlDescriptorBlock: { pointer: NativePtr; length: number } | undefined
  let created = 0
  let createFailureCode = 0
  try {
    const stdio = resolveStdio()
    const inherited: Array<readonly [NativePtr, string]> = [
      [stdio.stdin, 'stdin'],
      [stdio.stdout, 'stdout'],
      [stdio.stderr, 'stderr'],
    ]
    if (stdio.control !== undefined) inherited.push([stdio.control.handle, 'control'])
    for (const [handle, label] of inherited) {
      if (api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, abi.HANDLE_FLAG_INHERIT) === 0) {
        throwLastError(api, 'SetHandleInformation', `${label} (enable inherit)`)
      }
      enabled.push(handle)
    }
    const controlBytes = stdio.control === undefined
      ? undefined
      : inheritedControlStdio(api, { ...stdio, control: stdio.control })
    if (controlBytes !== undefined) {
      const koffi = requireKoffi()
      controlDescriptorBlock = { pointer: koffi.alloc('uint8', controlBytes.length) as NativePtr, length: controlBytes.length }
      koffi.encode(controlDescriptorBlock.pointer, 'uint8', controlBytes, controlBytes.length)
    }
    startupInfo = allocStartupInfo()
    encodeStartupInfo(startupInfo, {
      cb: abi.STARTUPINFOW_SIZE,
      // Preserve console inheritance: CREATE_NO_WINDOW can fail restricted-token DLL initialization.
      dwFlags: abi.STARTF_USESTDHANDLES | abi.STARTF_USESHOWWINDOW,
      wShowWindow: abi.SW_HIDE,
      hStdInput: stdio.stdin,
      hStdOutput: stdio.stdout,
      hStdError: stdio.stderr,
      ...controlDescriptorBlock === undefined ? {} : {
        cbReserved2: controlDescriptorBlock.length,
        lpReserved2: controlDescriptorBlock.pointer,
      },
    })
    processInfo = allocProcessInfo()
    created = create(startupInfo, processInfo)
    if (created === 0) createFailureCode = api.getLastError()
  } catch (error) {
    freeNative(processInfo)
    api.closeHandle(job)
    throw error
  } finally {
    freeNative(startupInfo)
    freeNative(controlDescriptorBlock?.pointer)
    for (const handle of enabled) {
      // The runner spawns nothing else; cleanup failure must not mask the child.
      api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, 0)
    }
  }
  if (created === 0) {
    freeNative(processInfo)
    api.closeHandle(job)
    throwWin32(
      api,
      createName,
      createFailureCode,
      `command: ${options.command}, cwd: ${options.cwd}`,
    )
  }
  let info: ReturnType<typeof decodeProcessInfo>
  try {
    info = decodeProcessInfo(processInfo)
  } finally {
    freeNative(processInfo)
  }
  if (info.hProcess === null || info.hThread === null) {
    if (info.hProcess !== null) api.terminateProcess(info.hProcess, 1)
    api.closeHandle(job)
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    throw new Error(`${createName} succeeded but returned null process/thread handles (pid ${info.dwProcessId})`)
  }
  if (api.assignProcessToJobObject(job, info.hProcess) === 0) {
    const win32Code = api.getLastError()
    api.terminateProcess(info.hProcess, 1)
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    api.closeHandle(job)
    throwWin32(api, 'AssignProcessToJobObject', win32Code, `pid ${info.dwProcessId}`)
  }
  if (api.resumeThread(info.hThread) === 0xFFFFFFFF) {
    const win32Code = api.getLastError()
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    api.closeHandle(job)
    throwWin32(api, 'ResumeThread', win32Code, `pid ${info.dwProcessId}`)
  }
  closeBestEffort(api, info.hThread)
  return { pid: info.dwProcessId, process: info.hProcess, job }
}

/**
 * Spawn a restricted-token process suspended with hidden initial windows, assign its Job, then resume it.
 * @param api - active binding table.
 * @param options - command, cwd, args, and restricted primary token.
 * @returns caller-owned process and Job handles after successful resume.
 * @remarks Node clears stdio handle inheritability at startup through
 * uv_disable_stdio_inheritance. This operation temporarily restores the bits
 * required by STARTF_USESTDHANDLES. Restoring them afterward is best-effort:
 * failure must not replace the already-created child's outcome.
 */
export function spawnInheritedJobProcess(
  api: Win32ProcessBindings,
  options: RestrictedProcessSpawnOptions,
): SpawnedJobProcess {
  const commandLine = buildCommandLine(options.command, options.args)
  return spawnJobProcess(api, options, () => inheritedStandardHandles(api, options.controlFileDescriptor), 'CreateProcessAsUserW', (startupInfo, processInfo) =>
    createRestrictedProcess(
      api,
      options,
      commandLine,
      abi.CREATE_SUSPENDED,
      startupInfo,
      processInfo,
    ))
}

/**
 * Spawn an ordinary process suspended with hidden initial windows, assign its Job, then resume it.
 * @param api - active binding table.
 * @param options - command, cwd, argv, and target carrier descriptors.
 * @returns caller-owned process and Job handles after successful resume.
 */
export function spawnCurrentTokenJobProcess(
  api: CurrentTokenProcessBindings,
  options: CurrentTokenProcessSpawnOptions,
): SpawnedJobProcess {
  const commandLine = buildCommandLine(options.command, options.args)
  const environment = encodeWindowsEnvironment(options.env)
  return spawnJobProcess(api, options, () => targetCarrierHandles(api, options.stdio), 'CreateProcessW', (startupInfo, processInfo) =>
    api.createProcessW(
      options.applicationName,
      commandLine,
      null,
      null,
      1,
      abi.CREATE_SUSPENDED | abi.CREATE_UNICODE_ENVIRONMENT,
      environment,
      options.cwd,
      startupInfo,
      processInfo,
    ))
}

/**
 * Probe whether the OS supports creation-time Job assignment
 * (InitializeProcThreadAttributeList, Windows 10+). Fail-closed signal:
 * false means a strict ownership policy must refuse to spawn.
 * @param api - active binding table.
 * @returns true when PROC_THREAD_ATTRIBUTE_JOB_LIST is available.
 */
export function probeCreationTimeJobAssignment(api: Win32ProcessBindings): boolean {
  const sizeSlot = allocUint64()
  try {
    api.initializeProcThreadAttributeList(null, 1, 0, sizeSlot)
    return api.getLastError() === abi.ERROR_INSUFFICIENT_BUFFER && decodeUint64(sizeSlot) > 0n
  } catch {
    return false
  } finally {
    requireKoffi().free(sizeSlot)
  }
}

const atomicSupportCache = new WeakMap<Win32ProcessBindings, boolean>()

/** Probe creation-time Job support once per binding table. */
function cachedAtomicSupport(api: Win32ProcessBindings): boolean {
  let supported = atomicSupportCache.get(api)
  if (supported === undefined) {
    supported = probeCreationTimeJobAssignment(api)
    atomicSupportCache.set(api, supported)
  }
  return supported
}

/**
 * Spawn a process whose Job membership is declared AT CREATION TIME via
 * STARTUPINFOEXW + PROC_THREAD_ATTRIBUTE_JOB_LIST: no window exists in which
 * the child runs outside the kill-on-close Job. The process is created
 * suspended, membership is verified with IsProcessInJob, then resumed.
 * @param api - active binding table.
 * @param options - command, cwd, argv, and target carrier descriptors.
 * @returns caller-owned process and Job handles after successful resume.
 * @remarks Throws (fail-closed) when creation-time assignment is unsupported.
 */
export function spawnCurrentTokenJobProcessAtomic(
  api: CurrentTokenProcessBindings,
  options: CurrentTokenProcessSpawnOptions,
): SpawnedJobProcess {
  return spawnAtomicWithHandles(api, options, targetCarrierHandles(api, options.stdio))
}

/**
 * Handle-based core of the atomic spawn: caller supplies the target standard
 * handles directly (pipe ends for G2 piped stdio, CRT carriers otherwise).
 */
function spawnAtomicWithHandles(
  api: CurrentTokenProcessBindings,
  options: Omit<CurrentTokenProcessSpawnOptions, 'stdio'>,
  stdio: ProcessStandardHandles,
): SpawnedJobProcess {
  if (!cachedAtomicSupport(api)) {
    throw new Error('creation-time Job assignment (PROC_THREAD_ATTRIBUTE_JOB_LIST) unsupported on this OS; refusing unsafe launch')
  }
  const commandLine = buildCommandLine(options.command, options.args)
  const environment = encodeWindowsEnvironment(options.env)
  const job = createKillOnCloseJob(api)
  const koffi = requireKoffi()
  let attrList: NativePtr | null = null
  let startupInfo: NativePtr | undefined
  let processInfo: NativePtr | undefined
  const enabled: NativePtr[] = []
  // sizeSlot/jobSlot are freed only after CreateProcessW returns: freeing a
  // koffi allocation early lets a GC finalizer double-free it mid-call and
  // corrupts the heap (CreateProcessW then fails with Win32 6).
  let sizeSlot: NativePtr | undefined
  let jobSlot: NativePtr | undefined
  let created = 0
  let createFailureCode = 0
  try {
    sizeSlot = allocUint64()
    api.initializeProcThreadAttributeList(null, 1, 0, sizeSlot)
    const size = Number(decodeUint64(sizeSlot))
    if (size === 0) throwWin32(api, 'InitializeProcThreadAttributeList', api.getLastError(), 'size probe')
    attrList = koffi.alloc('uint8', size) as NativePtr
    if (api.initializeProcThreadAttributeList(attrList, 1, 0, sizeSlot) === 0) {
      throwLastError(api, 'InitializeProcThreadAttributeList', 'init')
    }
    jobSlot = allocPtrSlot()
    encodePtr(jobSlot, job)
    if (api.updateProcThreadAttribute(attrList, 0, abi.PROC_THREAD_ATTRIBUTE_JOB_LIST, jobSlot, 8, null, null) === 0) {
      throwLastError(api, 'UpdateProcThreadAttribute', 'JOB_LIST')
    }
    for (const handle of [stdio.stdin, stdio.stdout, stdio.stderr]) {
      if (api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, abi.HANDLE_FLAG_INHERIT) === 0) {
        throwLastError(api, 'SetHandleInformation', 'stdio (enable inherit)')
      }
      enabled.push(handle)
    }
    startupInfo = allocStartupInfoEx()
    encodeStartupInfoEx(startupInfo, {
      cb: abi.STARTUPINFOEXW_SIZE,
      dwFlags: abi.STARTF_USESTDHANDLES | abi.STARTF_USESHOWWINDOW,
      wShowWindow: abi.SW_HIDE,
      hStdInput: stdio.stdin,
      hStdOutput: stdio.stdout,
      hStdError: stdio.stderr,
      procThreadAttributeList: attrList,
    })
    processInfo = allocProcessInfo()
    created = api.createProcessW(
      options.applicationName,
      commandLine,
      null,
      null,
      1,
      abi.CREATE_SUSPENDED | abi.CREATE_UNICODE_ENVIRONMENT | abi.EXTENDED_STARTUPINFO_PRESENT,
      environment,
      options.cwd,
      startupInfo,
      processInfo,
    )
    if (created === 0) createFailureCode = api.getLastError()
  } catch (error) {
    freeNative(processInfo)
    if (attrList !== null) {
      api.deleteProcThreadAttributeList(attrList)
      freeNative(attrList)
    }
    api.closeHandle(job)
    throw error
  } finally {
    freeNative(startupInfo)
    if (sizeSlot !== undefined) koffi.free(sizeSlot)
    if (jobSlot !== undefined) koffi.free(jobSlot)
    for (const handle of enabled) api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, 0)
  }
  if (created === 0) {
    freeNative(processInfo)
    if (attrList !== null) {
      api.deleteProcThreadAttributeList(attrList)
      freeNative(attrList)
    }
    api.closeHandle(job)
    throwWin32(api, 'CreateProcessW(EXTENDED_STARTUPINFO_PRESENT)', createFailureCode, `command: ${options.command}, cwd: ${options.cwd}`)
  }
  let info: ReturnType<typeof decodeProcessInfo>
  try {
    info = decodeProcessInfo(processInfo)
  } finally {
    freeNative(processInfo)
  }
  if (info.hProcess === null || info.hThread === null) {
    if (info.hProcess !== null) api.terminateProcess(info.hProcess, 1)
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    releaseAttributeList(api, attrList)
    api.closeHandle(job)
    throw new Error(`CreateProcessW succeeded but returned null handles (pid ${info.dwProcessId})`)
  }
  // Creation-time membership must already hold; verify instead of assigning.
  const inJobSlot = allocUint32()
  let inJob = 0
  try {
    if (api.isProcessInJob(info.hProcess, job, inJobSlot) === 0) throwLastError(api, 'IsProcessInJob')
    inJob = decodeUint32(inJobSlot)
  } finally {
    koffi.free(inJobSlot)
  }
  if (inJob === 0) {
    api.terminateProcess(info.hProcess, 1)
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    releaseAttributeList(api, attrList)
    api.closeHandle(job)
    throw new Error(`process ${info.dwProcessId} created without Job membership despite PROC_THREAD_ATTRIBUTE_JOB_LIST`)
  }
  if (api.resumeThread(info.hThread) === 0xFFFFFFFF) {
    const win32Code = api.getLastError()
    closeBestEffort(api, info.hThread)
    closeBestEffort(api, info.hProcess)
    releaseAttributeList(api, attrList)
    api.closeHandle(job)
    throwWin32(api, 'ResumeThread', win32Code, `pid ${info.dwProcessId}`)
  }
  closeBestEffort(api, info.hThread)
  releaseAttributeList(api, attrList)
  return { pid: info.dwProcessId, process: info.hProcess, job }
}

/** Piped atomic spawn result: caller-owned Job process plus the parent-side pipe handles. */
export interface SpawnedJobProcessPiped extends SpawnedJobProcess {
  /** Parent's stdin write end; closed by the stdio adapter. */
  stdinWrite: NativePtr
  /** Parent's stdout read end; closed by the stdio adapter. */
  stdoutRead: NativePtr
  /** Parent's stderr read end; closed by the stdio adapter. */
  stderrRead: NativePtr
}

/** ConPTY spawn result: Job-owned process bound to a pseudoconsole. */
export interface SpawnedJobProcessConPty extends SpawnedJobProcess {
  /** Pseudoconsole handle; ClosePseudoConsole releases it exactly once. */
  pseudoConsole: NativePtr
  /** Parent writes keystrokes here (child's input channel). */
  inputWrite: NativePtr
  /** Parent reads rendered output here (child's output channel). */
  outputRead: NativePtr
  /** Console-side input read end; conhost owns the channel, close after ClosePseudoConsole. */
  ptyInputRead: NativePtr
  /** Console-side output write end; conhost owns the channel, close after ClosePseudoConsole. */
  ptyOutputWrite: NativePtr
  /** Initial column count of the pseudoconsole. */
  columns: number
  /** Initial row count of the pseudoconsole. */
  rows: number
}

/**
 * Release a ConPTY spawn: close the console (conhost flushes and exits), then
 * the console-side ends and the parent channel ends.
 * @param api - binding table the spawn used.
 * @param spawned - result of spawnCurrentTokenJobProcessConPty.
 */
export function closeConPty(api: CurrentTokenProcessBindings, spawned: SpawnedJobProcessConPty): void {
  api.closePseudoConsole(spawned.pseudoConsole)
  api.closeHandle(spawned.ptyInputRead)
  api.closeHandle(spawned.ptyOutputWrite)
  closeBestEffort(api, spawned.inputWrite)
  closeBestEffort(api, spawned.outputRead)
}

/** ConPTY spawn inputs: ordinary spawn options plus the initial console size. */
export interface ConPtySpawnOptions extends Omit<CurrentTokenProcessSpawnOptions, 'stdio'> {
  /** Initial pseudoconsole columns (default 120). */
  columns?: number
  /** Initial pseudoconsole rows (default 30). */
  rows?: number
  /**
   * Create suspended and verify Job membership before the first instruction
   * (default true). Console children can fail DLL initialization while suspended
   * on some Windows builds, so callers may opt out; Job membership is still
   * declared at creation through the attribute list.
   */
  suspended?: boolean
}

/**
 * Resume a suspended process.
 * @param api - binding table with ResumeThread.
 * @param processHandle - the thread handle returned by a suspended spawn;
 * closed by the caller after this call, matching the spawn's ownership.
 * @returns the previous suspend count, or 0xFFFFFFFF on failure.
 */
export function resumeProcess(api: Win32ProcessBindings, processHandle: NativePtr): number {
  return api.resumeThread(processHandle)
}

/** Pack COORD {SHORT X, SHORT Y} into the 32-bit word Win32 reads. */
function packCoord(x: number, y: number): number {
  return (x & 0xffff) | ((y & 0xffff) << 16)
}

/** Release a proc-thread attribute list allocated for one spawn. */
function releaseAttributeList(api: Win32ProcessBindings, list: NativePtr | null): null {
  if (list !== null) {
    api.deleteProcThreadAttributeList(list)
    freeNative(list)
  }
  return null
}

/**
 * Whether this OS exposes the ConPTY API family (Windows 10 1809+).
 * @param api - active binding table.
 * @returns true when CreatePseudoConsole/ResizePseudoConsole/ClosePseudoConsole resolved.
 */
export function probeConPtySupport(api: Win32ProcessBindings): boolean {
  return typeof api.createPseudoConsole === 'function'
    && typeof api.resizePseudoConsole === 'function'
    && typeof api.closePseudoConsole === 'function'
}

/**
 * Spawn a process that is BOTH Job-owned at creation time and attached to a
 * Windows pseudoconsole: `PROC_THREAD_ATTRIBUTE_JOB_LIST` and
 * `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE` go into the SAME attribute list, so no
 * child ever runs outside the kill-on-close Job and no launcher process is
 * created outside it. The process starts suspended, membership is verified with
 * IsProcessInJob, then it resumes.
 * @param api - active binding table (ConPTY-capable).
 * @param options - command, cwd, args, env, initial console size.
 * @returns process/Job/pseudoconsole handles plus the parent's channel ends.
 * @remarks Throws (fail-closed) when ConPTY or creation-time Job assignment is
 * unsupported, closing every handle it allocated.
 */
export function spawnCurrentTokenJobProcessConPty(
  api: CurrentTokenProcessBindings,
  options: ConPtySpawnOptions,
): SpawnedJobProcessConPty {
  if (!probeConPtySupport(api)) {
    throw new Error('ConPTY (CreatePseudoConsole) unavailable on this OS; refusing interactive spawn')
  }
  if (!cachedAtomicSupport(api)) {
    throw new Error('creation-time Job assignment (PROC_THREAD_ATTRIBUTE_JOB_LIST) unsupported on this OS; refusing unsafe launch')
  }
  const columns = Math.max(1, Math.trunc(options.columns ?? 120))
  const rows = Math.max(1, Math.trunc(options.rows ?? 30))
  const koffi = requireKoffi()
  const owned = new Set<NativePtr>()
  const commandLine = buildCommandLine(options.command, options.args)
  const environment = encodeWindowsEnvironment(options.env)
  let attrList: NativePtr | null = null
  let startupInfo: NativePtr | undefined
  let processInfo: NativePtr | undefined
  let pseudoConsoleSlot: NativePtr | undefined
  let sizeSlot: NativePtr | undefined
  let jobSlot: NativePtr | undefined
  let ptySlot: NativePtr | undefined
  let pseudoConsole: NativePtr | null = null
  let job: NativePtr | null = null
  let created = 0
  let createFailureCode = 0
  let info: ReturnType<typeof decodeProcessInfo> | undefined
  let parentWrite: NativePtr | null = null
  let parentRead: NativePtr | null = null
  let ptyInputRead: NativePtr | null = null
  let ptyOutputWrite: NativePtr | null = null
  try {
    // Two inheritable pipes: conhost inherits the console ends.
    const inputPipe = createInheritablePipe(api, owned)
    const outputPipe = createInheritablePipe(api, owned)
    parentWrite = inputPipe.write
    parentRead = outputPipe.read
    pseudoConsoleSlot = allocPtrSlot()
    const created2 = api.createPseudoConsole(
      packCoord(columns, rows),
      inputPipe.read,
      outputPipe.write,
      abi.PSEUDOCONSOLE_DEFAULT_FLAGS,
      pseudoConsoleSlot,
    )
    if (created2 !== 0) throwWin32(api, 'CreatePseudoConsole', created2, `${columns}x${rows}`)
    pseudoConsole = decodePtr(pseudoConsoleSlot)
    if (pseudoConsole === null) throw new Error('CreatePseudoConsole returned a null HPCON')
    // The console reads keystrokes from inputPipe.read and writes output to
    // outputPipe.write; conhost uses these ends for the whole console lifetime,
    // so ownership transfers to the caller (closeConPty) instead of being
    // released here.
    ptyInputRead = inputPipe.read
    ptyOutputWrite = outputPipe.write
    owned.delete(inputPipe.read)
    owned.delete(outputPipe.write)

    job = createKillOnCloseJob(api)
    // Attribute list holds TWO attributes: the Job list and the pseudoconsole.
    sizeSlot = allocUint64()
    api.initializeProcThreadAttributeList(null, 2, 0, sizeSlot)
    const size = Number(decodeUint64(sizeSlot))
    if (size === 0) throwWin32(api, 'InitializeProcThreadAttributeList', api.getLastError(), 'size probe')
    attrList = koffi.alloc('uint8', size) as NativePtr
    if (api.initializeProcThreadAttributeList(attrList, 2, 0, sizeSlot) === 0) {
      throwLastError(api, 'InitializeProcThreadAttributeList', 'init')
    }
    jobSlot = allocPtrSlot()
    encodePtr(jobSlot, job)
    if (api.updateProcThreadAttribute(attrList, 0, abi.PROC_THREAD_ATTRIBUTE_JOB_LIST, jobSlot, 8, null, null) === 0) {
      throwLastError(api, 'UpdateProcThreadAttribute', 'JOB_LIST')
    }
    // NOTE: PSEUDOCONSOLE takes the HPCON VALUE (not a pointer to it), unlike
    // JOB_LIST which wants a pointer to an array of handles.
    if (api.updateProcThreadAttribute(attrList, 0, abi.PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, pseudoConsole, 8, null, null) === 0) {
      throwLastError(api, 'UpdateProcThreadAttribute', 'PSEUDOCONSOLE')
    }
    startupInfo = allocStartupInfoEx()
    // ConPTY: declare STARTF_USESTDHANDLES with NULL standard handles. That is
    // what stops this process's (often redirected) handles from leaking into the
    // child, so the console subsystem supplies pseudoconsole handles instead —
    // the same combination the Win32 console sample relies on.
    encodeStartupInfoEx(startupInfo, {
      cb: abi.STARTUPINFOEXW_SIZE,
      dwFlags: abi.STARTF_USESTDHANDLES | abi.STARTF_USESHOWWINDOW,
      wShowWindow: abi.SW_HIDE,
      procThreadAttributeList: attrList,
    })
    processInfo = allocProcessInfo()
    const createFlags = (options.suspended === false ? 0 : abi.CREATE_SUSPENDED)
      | abi.CREATE_UNICODE_ENVIRONMENT
      | abi.EXTENDED_STARTUPINFO_PRESENT
    created = api.createProcessW(
      options.applicationName,
      commandLine,
      null,
      null,
      // ConPTY: the console channels go to conhost, not to the child. The child
      // must NOT inherit this process's own (often redirected) standard handles,
      // otherwise it never binds to the pseudoconsole; with no inheritance the
      // console subsystem supplies console handles instead.
      0,
      createFlags,
      environment,
      options.cwd,
      startupInfo,
      processInfo,
    )
    if (created === 0) createFailureCode = api.getLastError()
  } catch (error) {
    freeNative(processInfo)
    if (attrList !== null) {
      api.deleteProcThreadAttributeList(attrList)
      freeNative(attrList)
    }
    if (pseudoConsole !== null) api.closePseudoConsole(pseudoConsole)
    if (job !== null) api.closeHandle(job)
    closeAllOwned(api, owned)
    throw error
  } finally {
    freeNative(startupInfo)
    if (sizeSlot !== undefined) koffi.free(sizeSlot)
    if (jobSlot !== undefined) koffi.free(jobSlot)
    if (ptySlot !== undefined) koffi.free(ptySlot)
    if (pseudoConsoleSlot !== undefined) koffi.free(pseudoConsoleSlot)
  }
  if (created === 0) {
    freeNative(processInfo)
    releaseAttributeList(api, attrList)
    if (pseudoConsole !== null) api.closePseudoConsole(pseudoConsole)
    if (job !== null) api.closeHandle(job)
    closeAllOwned(api, owned)
    throwWin32(api, 'CreateProcessW(ConPTY)', createFailureCode, `command: ${options.command}, cwd: ${options.cwd}`)
  }
  try {
    info = decodeProcessInfo(processInfo)
  } finally {
    freeNative(processInfo)
  }
  const fail = (message: string): never => {
    if (info?.hProcess != null) api.terminateProcess(info.hProcess, 1)
    closeBestEffort(api, info?.hThread ?? null)
    closeBestEffort(api, info?.hProcess ?? null)
    releaseAttributeList(api, attrList)
    if (pseudoConsole !== null) api.closePseudoConsole(pseudoConsole)
    if (job !== null) api.closeHandle(job)
    closeAllOwned(api, owned)
    throw new Error(message)
  }
  if (info.hProcess === null || info.hThread === null) {
    return fail(`CreateProcessW succeeded but returned null handles (pid ${info.dwProcessId})`)
  }
  const inJobSlot = allocUint32()
  let inJob = 0
  try {
    if (api.isProcessInJob(info.hProcess, job, inJobSlot) === 0) throwLastError(api, 'IsProcessInJob')
    inJob = decodeUint32(inJobSlot)
  } finally {
    koffi.free(inJobSlot)
  }
  if (inJob === 0) return fail(`process ${info.dwProcessId} created without Job membership despite PROC_THREAD_ATTRIBUTE_JOB_LIST`)
  if (options.suspended !== true && api.resumeThread(info.hThread) === 0xFFFFFFFF) {
    const win32Code = api.getLastError()
    return fail(`ResumeThread failed for pid ${info.dwProcessId}: Win32 ${win32Code} ${errorText(api, win32Code)}`)
  }
  closeBestEffort(api, info.hThread)
  releaseAttributeList(api, attrList)
  if (parentWrite === null || parentRead === null || ptyInputRead === null || ptyOutputWrite === null) {
    return fail('ConPTY spawn lost its channel handles')
  }
  // Parent keeps only its own channel ends; anything still owned is closed.
  return {
    pid: info.dwProcessId,
    process: info.hProcess,
    job: job as NativePtr,
    pseudoConsole: pseudoConsole as NativePtr,
    inputWrite: parentWrite,
    outputRead: parentRead,
    ptyInputRead,
    ptyOutputWrite,
    columns,
    rows,
  }
}

/**
 * Spawn with creation-time Job assignment AND anonymous-pipe stdio (G2 structured
 * stdio). The child ends are passed through `STARTF_USESTDHANDLES`; parent ends
 * are returned as CRT descriptors so Node streams can own them.
 * @param api - active binding table.
 * @param options - command, cwd, args, env; `stdio` is replaced by the pipes.
 * @returns process/Job plus the three parent-side pipe descriptors.
 */
export function spawnCurrentTokenJobProcessAtomicPiped(
  api: CurrentTokenProcessBindings,
  options: Omit<CurrentTokenProcessSpawnOptions, 'stdio'>,
): SpawnedJobProcessPiped {
  const owned = new Set<NativePtr>()
  let spawned: SpawnedJobProcess
  try {
    const stdIn = createPipe(api, owned)
    const stdOut = createPipe(api, owned)
    const stdErr = createPipe(api, owned)
    spawned = spawnAtomicWithHandles(api, options, {
      stdin: stdIn.read,
      stdout: stdOut.write,
      stderr: stdErr.write,
    })
    // Parent no longer needs its copies of the child ends.
    for (const handle of [stdIn.read, stdOut.write, stdErr.write]) closeOwned(api, owned, handle)
    return {
      ...spawned,
      stdinWrite: stdIn.write,
      stdoutRead: stdOut.read,
      stderrRead: stdErr.read,
    }
  } catch (error) {
    closeAllOwned(api, owned)
    throw error
  }
}

/**
 * Read the OS-sourced process creation time as a FILETIME value.
 * @param api - active binding table.
 * @param process - caller-owned process handle.
 * @returns FILETIME (100-ns intervals since 1601-01-01) from GetProcessTimes.
 */
export function readProcessCreationTime(api: Win32ProcessBindings, process: NativePtr): bigint {
  const koffi = requireKoffi()
  const creation = allocUint64()
  const exitTime = allocUint64()
  const kernel = allocUint64()
  const user = allocUint64()
  try {
    if (api.getProcessTimes(process, creation, exitTime, kernel, user) === 0) {
      throwLastError(api, 'GetProcessTimes')
    }
    return decodeUint64(creation)
  } finally {
    koffi.free(creation)
    koffi.free(exitTime)
    koffi.free(kernel)
    koffi.free(user)
  }
}

/**
 * Verify that an unnamed kill-on-close Job can be created and released now.
 * @param api - active binding table.
 */
export function probeCurrentTokenJobSupport(api: CurrentTokenProcessBindings): void {
  const job = createKillOnCloseJob(api)
  closeHandleChecked(api, job, 'current-token Job capability probe')
}

/**
 * Poll one process handle without blocking the runner event loop.
 * @param api - active binding table.
 * @param process - caller-owned process handle.
 * @returns the direct exit code when signalled, or undefined while running.
 */
export function pollProcessExit(api: Win32ProcessBindings, process: NativePtr): number | undefined {
  const waitResult = api.waitForSingleObject(process, 0)
  if (waitResult === abi.WAIT_TIMEOUT) return undefined
  if (waitResult === 0xFFFFFFFF) throwLastError(api, 'WaitForSingleObject')
  const exitCodeSlot = allocUint32()
  try {
    if (api.getExitCodeProcess(process, exitCodeSlot) === 0) throwLastError(api, 'GetExitCodeProcess')
    return decodeUint32(exitCodeSlot)
  } finally {
    requireKoffi().free(exitCodeSlot)
  }
}

/**
 * Return whether a Job has no active processes.
 * @param api - active binding table.
 * @param job - caller-owned Job handle.
 * @returns true once the Job reports zero active processes.
 */
export function isJobEmpty(api: Win32ProcessBindings, job: NativePtr): boolean {
  const information = Buffer.alloc(abi.JOBOBJECT_BASIC_ACCOUNTING_SIZE)
  if (api.queryInformationJobObject(
    job,
    abi.JobObjectBasicAccountingInformation,
    information,
    information.length,
    null,
  ) === 0) {
    throwLastError(api, 'QueryInformationJobObject', 'active process count')
  }
  return information.readUInt32LE(abi.JOBOBJECT_BASIC_ACCOUNTING_ACTIVE_PROCESSES_OFFSET) === 0
}

/**
 * Terminate every process in a Job.
 * @param api - active binding table.
 * @param job - caller-owned Job handle.
 * @param exitCode - direct Windows exit code assigned to members.
 */
export function terminateJob(api: Win32ProcessBindings, job: NativePtr, exitCode: number): void {
  if (api.terminateJobObject(job, exitCode) === 0) throwLastError(api, 'TerminateJobObject')
}

/** Result of probing a foreign pid from the OS. */
export interface ProcessIdentityProbe {
  /** True when a process with this pid exists right now. */
  readonly alive: boolean
  /** OS FILETIME creation time when alive; null when the pid is gone. */
  readonly creationTime: bigint | null
}

/**
 * Probe a process we do NOT own: open by pid, read its OS creation time, close.
 * Used by crash recovery to distinguish a live worker from PID reuse.
 * @param api - active binding table.
 * @param pid - process id to probe.
 */
export function probeProcessIdentity(api: Win32ProcessBindings, pid: number): ProcessIdentityProbe {
  const handle = api.openProcess(abi.PROCESS_SYNCHRONIZE | abi.PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
  if (handle === null || isNullPtr(handle)) return { alive: false, creationTime: null }
  try {
    return { alive: true, creationTime: readProcessCreationTime(api, handle) }
  } finally {
    api.closeHandle(handle)
  }
}

/**
 * List the process ids currently assigned to a Job, straight from Job accounting.
 * @param api - active binding table.
 * @param job - caller-owned Job handle.
 * @returns OS-reported member pids; empty when the Job has no active processes.
 */
export function listJobProcessIds(api: Win32ProcessBindings, job: NativePtr): number[] {
  let capacity = 64
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const information = Buffer.alloc(abi.JOBOBJECT_BASIC_PROCESS_ID_LIST_HEADER_SIZE + capacity * 8)
    const ok = api.queryInformationJobObject(job, abi.JobObjectBasicProcessIdList, information, information.length, null)
    if (ok !== 0) {
      // Membership can change mid-query: when more processes are assigned than
      // the buffer holds, grow and re-query instead of trusting a truncated list.
      const assigned = information.readUInt32LE(0)
      if (assigned > capacity) {
        capacity = Math.max(assigned, capacity * 2)
        continue
      }
      const reported = information.readUInt32LE(abi.JOBOBJECT_BASIC_PROCESS_ID_LIST_COUNT_OFFSET)
      const count = Math.min(reported, capacity)
      const pids: number[] = []
      for (let i = 0; i < count; i += 1) {
        pids.push(Number(information.readBigUInt64LE(abi.JOBOBJECT_BASIC_PROCESS_ID_LIST_FIRST_OFFSET + i * 8)))
      }
      return pids
    }
    if (api.getLastError() !== abi.ERROR_INSUFFICIENT_BUFFER) throwLastError(api, 'QueryInformationJobObject', 'process id list')
    capacity *= 2
  }
  throw new Error('QueryInformationJobObject process id list did not converge')
}

/**
 * Close a caller-owned handle and report a labelled Win32 failure.
 * @param api - active binding table.
 * @param handle - handle to close.
 * @param detail - lifecycle label for diagnostics.
 */
export function closeHandleChecked(api: Win32ProcessBindings, handle: NativePtr, detail: string): void {
  if (api.closeHandle(handle) === 0) throwLastError(api, 'CloseHandle', detail)
}
