/** Streaming pipe I/O over raw Win32 pipe handles via threadpool ReadFile/WriteFile. */

import { allocUint32, decodeUint32 } from './ffi.ts'
import type { KoffiCall, NativePtr, Win32ProcessBindings } from './ffi.ts'
import { requireKoffi } from './koffi.ts'

/** ReadFile on a pipe whose writer closed: clean EOF. */
export const ERROR_BROKEN_PIPE = 109
/** ReadFile/WriteFile canceled via CancelIoEx. */
export const ERROR_OPERATION_ABORTED = 995
/** Handle was closed/destroyed (e.g. ConPTY pipe closed after child exit). */
export const ERROR_INVALID_HANDLE = 6

const READ_CHUNK = 64 * 1024

type PipeIo = KoffiCall<[NativePtr, Buffer, number, NativePtr, null], number>

/** koffi 3.1.1 `.async` is callback-style: wrap it in a Promise. */
function callPipeAsync(fn: PipeIo, handle: NativePtr, buffer: Buffer, count: number, slot: NativePtr): Promise<number> {
  return new Promise((resolve, reject) => {
    fn.async(handle, buffer, count, slot, null, (error: unknown, result: number) => {
      if (error !== null && error !== undefined) reject(error)
      else resolve(result)
    })
  })
}

/**
 * Reads one anonymous-pipe read end to EOF on the libuv threadpool. Emits
 * `data` chunks and exactly one `end`. `close()` cancels the pending read
 * (CancelIoEx) and the handle is closed when the read loop settles — closing
 * a pipe handle with a pending synchronous read would block the caller.
 */
export class PipeReader {
  readonly #api: Win32ProcessBindings
  readonly #handle: NativePtr
  readonly #onData: (chunk: Buffer) => void
  readonly #onEnd: () => void
  #closed = false
  #started = false

  constructor(
    api: Win32ProcessBindings,
    handle: NativePtr,
    onData: (chunk: Buffer) => void,
    onEnd: () => void,
  ) {
    this.#api = api
    this.#handle = handle
    this.#onData = onData
    this.#onEnd = onEnd
  }

  start(): void {
    if (this.#started) return
    this.#started = true
    void this.#loop()
  }

  close(): void {
    if (this.#closed) return
    this.#closed = true
    // Abort the in-flight read; the loop then exits and closes the handle.
    this.#api.cancelIoEx(this.#handle, null)
  }

  async #loop(): Promise<void> {
    const buffer = Buffer.alloc(READ_CHUNK)
    const countSlot = allocUint32()
    try {
      while (!this.#closed) {
        const ok = await callPipeAsync(this.#api.readFile, this.#handle, buffer, READ_CHUNK, countSlot)
        const read = decodeUint32(countSlot)
        if (ok === 0) {
          const code = this.#api.getLastError()
          if (this.#closed || code === ERROR_BROKEN_PIPE || code === ERROR_OPERATION_ABORTED || code === ERROR_INVALID_HANDLE) break
          throw new Error(`ReadFile(pipe) failed with Win32 ${code}`)
        }
        if (read > 0) this.#onData(Buffer.from(buffer.subarray(0, read)))
      }
    } catch (error) {
      if (!this.#closed) throw error
    } finally {
      requireKoffi().free(countSlot)
      this.#api.closeHandle(this.#handle)
      this.#onEnd()
    }
  }
}

/**
 * Write all bytes to a pipe write end. Callers serialize writes per worker;
 * this function completes one full buffer before resolving.
 */
export async function writePipe(
  api: Win32ProcessBindings,
  handle: NativePtr,
  data: Buffer,
): Promise<void> {
  const koffi = requireKoffi()
  const countSlot = allocUint32()
  try {
    let offset = 0
    while (offset < data.length) {
      const slice = data.subarray(offset)
      const ok = await callPipeAsync(api.writeFile, handle, slice, slice.length, countSlot)
      const written = decodeUint32(countSlot)
      if (ok === 0) {
        const code = api.getLastError()
        if (code === ERROR_OPERATION_ABORTED) throw new Error('WriteFile(pipe) aborted')
        throw new Error(`WriteFile(pipe) failed with Win32 ${code}`)
      }
      if (written === 0) throw new Error('WriteFile(pipe) wrote zero bytes without an error')
      offset += written
    }
  } finally {
    koffi.free(countSlot)
  }
}

/** Cancel pending writes and close a pipe write handle safely. */
export function closePipeWrite(api: Win32ProcessBindings, handle: NativePtr): void {
  api.cancelIoEx(handle, null)
  api.closeHandle(handle)
}
