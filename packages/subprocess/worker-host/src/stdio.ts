/**
 * G2 structured stdio adapter: typed JSONL frames over the worker's piped
 * stdin/stdout, stderr kept on a separate channel. One frame per line;
 * partial frames are buffered across chunk boundaries; frame size and the
 * inbound queue are bounded (backpressure by pausing the reader); writes are
 * serialized per worker; configured secrets are redacted from stderr lines.
 */
import { EventEmitter } from 'node:events'
import { StringDecoder } from 'node:string_decoder'
import { closePipeWrite, PipeReader, writePipe } from '@deepseek-ai/dsh-win32-process'
import type { CurrentTokenProcessBindings, NativePtr } from '@deepseek-ai/dsh-win32-process'
import { HarnessError } from '@deepseek-ai/dsh-error'

export const STDIO_DEFAULT_MAX_FRAME_BYTES = 1024 * 1024
export const STDIO_DEFAULT_MAX_BUFFERED_FRAMES = 4096
export const STDIO_DEFAULT_INPUT_TIMEOUT_MS = 10_000
/** Bound on remembered input frame ids for duplicate detection (B3). */
export const STDIO_MAX_REMEMBERED_INPUT_IDS = 4096

/** Malformed frame: invalid JSON, over the size cap, or a write failure. */
export class StdioFrameInvalid extends HarnessError {
  constructor(reason: string) {
    super(`structured stdio frame invalid: ${reason}`, 'STDIO_FRAME_INVALID')
  }
}

/**
 * A queued input write expired. `sideEffect` is honest about what may have
 * happened on the pipe: 'unknown' when the write was already in-flight (bytes
 * may have landed), 'not-written' when the entry was still queued (zero bytes).
 */
export class StdioIoTimeout extends HarnessError {
  readonly sideEffect: 'unknown' | 'not-written'
  constructor(timeoutMs: number, sideEffect: 'unknown' | 'not-written') {
    super(`structured stdio input write timed out after ${timeoutMs}ms (side effect: ${sideEffect})`, 'STDIO_IO_TIMEOUT')
    this.sideEffect = sideEffect
  }
}

/** Same input frame id submitted twice: the second call writes nothing (B3). */
export class StdioDuplicateInput extends HarnessError {
  constructor(id: string) {
    super(`structured stdio input id ${id} already submitted`, 'STDIO_DUPLICATE_INPUT')
  }
}

/** The worker is gone: no further bytes can be delivered (D1.2). */
export class StdioProcessExited extends HarnessError {
  constructor(reason: string) {
    super(`structured stdio input rejected: ${reason}`, 'STDIO_PROCESS_EXITED')
  }
}

/**
 * D1.2 delivery state of one input frame. `write-completed` means the bytes
 * were handed to the OS pipe — NOT that the worker read or applied them, so it
 * is never reported as delivered.
 */
export type InputDeliveryStatus =
  | 'queued'
  | 'write-completed'
  | 'delivery-unknown'
  | 'rejected'
  | 'process-exited'

/** Outcome of one accepted input frame. */
export interface InputDelivery {
  readonly id: string | undefined
  readonly status: InputDeliveryStatus
  readonly bytes: number
}

/** One typed frame on the worker's stdout. */
export interface StdioFrame {
  readonly type: string
  readonly id?: string
  readonly payload?: unknown
  readonly error?: { readonly code: string; readonly message: string }
}

export interface StructuredStdioAdapterOptions {
  /** Per-frame byte cap; a larger line is a structured error, not a crash. */
  readonly maxFrameBytes?: number
  /** Bounded inbound queue; beyond the cap the reader pauses (backpressure). */
  readonly maxBufferedFrames?: number
  /** Secrets redacted from stderr diagnostic lines. */
  readonly redactSecrets?: readonly string[]
  /** Default write timeout for one input frame. */
  readonly inputTimeoutMs?: number
  /**
   * G2 Phase C (C2): per-channel byte quota for the RETAINED raw output ring
   * buffer. Beyond the quota the oldest bytes are evicted and counted — raw
   * output never goes to the canonical journal, only counters do.
   */
  readonly maxRetainedOutputBytes?: number
}

export const STDIO_DEFAULT_MAX_RETAINED_OUTPUT_BYTES = 256 * 1024

/** Bounded retained-output snapshot of one channel (C2 hybrid persistence). */
export interface OutputChannelSnapshot {
  readonly channel: 'stdout' | 'stderr'
  /** Retained text (oldest evicted first when the quota was exceeded). */
  readonly text: string
  readonly retainedBytes: number
  readonly totalBytes: number
  /** Bytes evicted because the quota was exceeded — a real gap indicator. */
  readonly droppedBytes: number
  /** True when nothing was ever evicted (the snapshot is complete). */
  readonly complete: boolean
}

/** Adapter-level I/O counters (C4 observability source). */
export interface StdioStats {
  readonly bytesRead: number
  readonly bytesWritten: number
  readonly framesReceived: number
  readonly droppedFrames: number
  readonly droppedBytes: number
}

interface QueuedWrite {
  readonly data: Buffer
  readonly id: string | undefined
  readonly resolve: (delivery: InputDelivery) => void
  readonly reject: (error: unknown) => void
  readonly timer: NodeJS.Timeout
  /** Set when the timeout fired while the write was already in-flight. */
  timedOut?: boolean
}

/**
 * Owns the three parent-side pipe handles of one piped worker and speaks JSONL
 * frames. Emits: `frame` (parsed stdout frame), `stderr` (redacted line),
 * `overflow` (queue cap reached), `closed`.
 */
export class StructuredStdioAdapter extends EventEmitter {
  readonly #api: CurrentTokenProcessBindings
  readonly #stdinWrite: NativePtr
  readonly #stdout: PipeReader
  readonly #stderr: PipeReader
  readonly #maxFrameBytes: number
  readonly #maxBufferedFrames: number
  readonly #inputTimeoutMs: number
  readonly #redact: readonly string[]
  readonly #writeQueue: QueuedWrite[] = []
  #writing = false
  #stdoutDecoder = new StringDecoder('utf8')
  #stderrDecoder = new StringDecoder('utf8')
  #stdoutBuffer = ''
  #stderrBuffer = ''
  #bufferedFrames = 0
  #closed = false
  /** Bounded memory of submitted input frame ids (duplicate rejection, B3). */
  readonly #seenInputIds = new Set<string>()
  readonly #inputIdOrder: string[] = []
  readonly #maxRetainedOutputBytes: number
  /** C2: retained raw output per channel, oldest evicted beyond quota. */
  readonly #retained: Record<'stdout' | 'stderr', Buffer[]> = { stdout: [], stderr: [] }
  #retainedBytes: Record<'stdout' | 'stderr', number> = { stdout: 0, stderr: 0 }
  #totalBytes: Record<'stdout' | 'stderr', number> = { stdout: 0, stderr: 0 }
  #droppedBytes: Record<'stdout' | 'stderr', number> = { stdout: 0, stderr: 0 }
  #bytesRead = 0
  #bytesWritten = 0
  #framesReceived = 0
  #droppedFrames = 0

  constructor(
    api: CurrentTokenProcessBindings,
    handles: { readonly stdinWrite: NativePtr; readonly stdoutRead: NativePtr; readonly stderrRead: NativePtr },
    options: StructuredStdioAdapterOptions = {},
  ) {
    super()
    this.#api = api
    this.#stdinWrite = handles.stdinWrite
    this.#maxFrameBytes = options.maxFrameBytes ?? STDIO_DEFAULT_MAX_FRAME_BYTES
    this.#maxBufferedFrames = options.maxBufferedFrames ?? STDIO_DEFAULT_MAX_BUFFERED_FRAMES
    this.#inputTimeoutMs = options.inputTimeoutMs ?? STDIO_DEFAULT_INPUT_TIMEOUT_MS
    this.#redact = options.redactSecrets ?? []
    this.#maxRetainedOutputBytes = options.maxRetainedOutputBytes ?? STDIO_DEFAULT_MAX_RETAINED_OUTPUT_BYTES
    this.#stdout = new PipeReader(api, handles.stdoutRead, chunk => this.#onStdout(chunk), () => this.#onChannelEnd('stdout'))
    this.#stderr = new PipeReader(api, handles.stderrRead, chunk => this.#onStderr(chunk), () => this.#onChannelEnd('stderr'))
    this.#stdout.start()
    this.#stderr.start()
  }

  /**
   * Serialize one input frame onto stdin. Writes are queued per worker so two
   * sendInput calls can never interleave bytes on the pipe. A frame `id` that
   * was already submitted is rejected without writing (duplicate input, B3).
   * @param frame - typed frame; `type` is required.
   * @param timeoutMs - write timeout; the queued write rejects on expiry with
   *   an honest `StdioIoTimeout.sideEffect` ('unknown' when the write was
   *   already in-flight and may have landed on the pipe).
   * @returns the delivery outcome: `write-completed` means the bytes reached the
   *   OS pipe, which is NOT proof the worker read or applied them.
   */
  sendInput(frame: { readonly type: string } & Record<string, unknown>, timeoutMs?: number): Promise<InputDelivery> {
    if (this.#closed) return Promise.reject(new StdioProcessExited('adapter closed'))
    const id = typeof frame.id === 'string' ? frame.id : undefined
    if (id !== undefined) {
      if (this.#seenInputIds.has(id)) return Promise.reject(new StdioDuplicateInput(id))
      this.#seenInputIds.add(id)
      this.#inputIdOrder.push(id)
      if (this.#inputIdOrder.length > STDIO_MAX_REMEMBERED_INPUT_IDS) {
        const oldest = this.#inputIdOrder.shift()
        if (oldest !== undefined) this.#seenInputIds.delete(oldest)
      }
    }
    const line = `${JSON.stringify(frame)}\n`
    const data = Buffer.from(line, 'utf8')
    if (data.length > this.#maxFrameBytes) {
      return Promise.reject(new StdioFrameInvalid(`input frame exceeds ${this.#maxFrameBytes} bytes`))
    }
    const timeout = timeoutMs ?? this.#inputTimeoutMs
    return new Promise<InputDelivery>((resolve, reject) => {
      const entry: QueuedWrite = {
        data,
        id,
        resolve,
        reject,
        timer: setTimeout(() => {
          if (this.#writing && this.#writeQueue[0] === entry) {
            // In-flight: bytes may still land when the OS write settles. Mark
            // honestly instead of splicing — the pump reports the outcome.
            entry.timedOut = true
            reject(new StdioIoTimeout(timeout, 'unknown'))
          } else {
            const index = this.#writeQueue.indexOf(entry)
            if (index >= 0) this.#writeQueue.splice(index, 1)
            clearTimeout(entry.timer)
            reject(new StdioIoTimeout(timeout, 'not-written'))
            this.emit('io.timeout', { sideEffect: 'not-written' as const, timeoutMs: timeout })
          }
        }, timeout),
      }
      this.#writeQueue.push(entry)
      this.emit('input.accepted', { id, status: 'queued' as const, bytes: data.length, queuedWrites: this.#writeQueue.length })
      void this.#pump()
    })
  }

  /** Close all three pipe ends; pending writes reject. */
  close(): void {
    if (this.#closed) return
    this.#closed = true
    for (const entry of this.#writeQueue.splice(0)) {
      clearTimeout(entry.timer)
      entry.reject(new StdioProcessExited('adapter closed during write'))
    }
    this.#stdout.close()
    this.#stderr.close()
    closePipeWrite(this.#api, this.#stdinWrite)
    this.emit('closed')
  }

  async #pump(): Promise<void> {
    if (this.#writing) return
    const next = this.#writeQueue[0]
    if (next === undefined || this.#closed) return
    this.#writing = true
    try {
      await writePipe(this.#api, this.#stdinWrite, next.data)
      this.#bytesWritten += next.data.length
      clearTimeout(next.timer)
      const index = this.#writeQueue.indexOf(next)
      if (index >= 0) this.#writeQueue.splice(index, 1)
      if (next.timedOut === true) {
        // Timeout already rejected the caller; the late write DID land, so the
        // honest report is sideEffect 'unknown' — never a silent late apply.
        this.emit('io.timeout', { sideEffect: 'unknown' as const, timeoutMs: this.#inputTimeoutMs })
        this.emit('input.delivery-unknown', { id: next.id, status: 'delivery-unknown' as const, bytes: next.data.length })
      } else {
        // Bytes reached the OS pipe. This is NOT delivery: the worker may not
        // have read or applied them yet (D1.2).
        this.emit('input.written', { id: next.id, status: 'write-completed' as const, bytes: next.data.length })
        next.resolve({ id: next.id, status: 'write-completed', bytes: next.data.length })
      }
    } catch (error) {
      clearTimeout(next.timer)
      const index = this.#writeQueue.indexOf(next)
      if (index >= 0) this.#writeQueue.splice(index, 1)
      if (next.timedOut === true) {
        this.emit('io.timeout', { sideEffect: 'unknown' as const, timeoutMs: this.#inputTimeoutMs })
        this.emit('input.delivery-unknown', { id: next.id, status: 'delivery-unknown' as const, bytes: next.data.length })
      } else {
        next.reject(error)
      }
    }
    this.#writing = false
    await this.#pump()
  }

  #onStdout(chunk: Buffer): void {
    this.#bytesRead += chunk.length
    this.#retain('stdout', chunk)
    // StringDecoder keeps multibyte UTF-8 intact across chunk boundaries (B4).
    this.#stdoutBuffer += this.#stdoutDecoder.write(chunk)
    let newline = this.#stdoutBuffer.indexOf('\n')
    while (newline >= 0) {
      const line = this.#stdoutBuffer.slice(0, newline)
      this.#stdoutBuffer = this.#stdoutBuffer.slice(newline + 1)
      this.#handleFrameLine(line)
      newline = this.#stdoutBuffer.indexOf('\n')
    }
    if (Buffer.byteLength(this.#stdoutBuffer) > this.#maxFrameBytes) {
      this.#stdoutBuffer = ''
      this.#droppedFrames += 1
      this.#emitError(`frame exceeded ${this.#maxFrameBytes} bytes`)
    }
  }

  /**
   * C2/D1.1: retain raw bytes in a bounded per-channel ring with a
   * BYTE-ACCURATE cap — eviction trims the oldest bytes (not whole chunks).
   * Eviction is counted and reported (never silent) via `output.dropped`.
   */
  #retain(channel: 'stdout' | 'stderr', chunk: Buffer): void {
    this.#totalBytes[channel] += chunk.length
    const chunks = this.#retained[channel]
    chunks.push(chunk)
    this.#retainedBytes[channel] += chunk.length
    let excess = this.#retainedBytes[channel] - this.#maxRetainedOutputBytes
    let evictedThisCall = 0
    while (excess > 0 && chunks.length > 0) {
      const first = chunks[0]
      if (first === undefined) break
      if (first.length <= excess) {
        chunks.shift()
        this.#retainedBytes[channel] -= first.length
        evictedThisCall += first.length
        excess -= first.length
      } else {
        chunks[0] = first.subarray(excess)
        this.#retainedBytes[channel] -= excess
        evictedThisCall += excess
        excess = 0
      }
    }
    if (evictedThisCall > 0) {
      this.#droppedBytes[channel] += evictedThisCall
      this.emit('output.dropped', { channel, droppedBytes: this.#droppedBytes[channel], retainedBytes: this.#retainedBytes[channel] })
    }
  }

  /**
   * C2: bounded retained-output snapshot. Raw bytes NEVER enter the canonical
   * journal; only the counters (via output.overflow/output.dropped events) do.
   */
  readOutput(channel: 'stdout' | 'stderr'): OutputChannelSnapshot {
    const text = Buffer.concat(this.#retained[channel]).toString('utf8')
    return {
      channel,
      text,
      retainedBytes: this.#retainedBytes[channel],
      totalBytes: this.#totalBytes[channel],
      droppedBytes: this.#droppedBytes[channel],
      complete: this.#droppedBytes[channel] === 0,
    }
  }

  /** C4: adapter-level counters; the observability layer derives spans from these. */
  stats(): StdioStats {
    return {
      bytesRead: this.#bytesRead,
      bytesWritten: this.#bytesWritten,
      framesReceived: this.#framesReceived,
      droppedFrames: this.#droppedFrames,
      droppedBytes: this.#droppedBytes.stdout + this.#droppedBytes.stderr,
    }
  }

  /** Genuine EOF from the worker side (not our own close) is a journal event. */
  #onChannelEnd(channel: 'stdout' | 'stderr'): void {
    if (!this.#closed) this.emit('io.eof', { channel })
    // C3: a trailing line without '\n' is still output — flush it even when the
    // host closed us on process exit (stderr is redacted; a stdout tail without
    // newline is a protocol error, counted not silent).
    if (channel === 'stderr') {
      const rest = this.#stderrDecoder.end() + this.#stderrBuffer
      this.#stderrBuffer = ''
      if (rest.trim() !== '') this.emit('stderr', this.#redactLine(rest.replace(/\n+$/, '')))
    } else {
      const rest = this.#stdoutDecoder.end() + this.#stdoutBuffer
      this.#stdoutBuffer = ''
      if (rest.trim() !== '') {
        this.#droppedFrames += 1
        this.#emitError('trailing stdout without newline is not a complete frame')
      }
    }
    this.#maybeClosed()
  }

  #handleFrameLine(line: string): void {
    if (line.trim() === '') return
    let frame: unknown
    try {
      frame = JSON.parse(line)
    } catch {
      this.#droppedFrames += 1
      this.#emitError('stdout line is not valid JSON')
      return
    }
    if (typeof frame !== 'object' || frame === null || typeof (frame as { type?: unknown }).type !== 'string') {
      this.#droppedFrames += 1
      this.#emitError('stdout frame missing string type')
      return
    }
    if (this.#bufferedFrames >= this.#maxBufferedFrames) {
      this.#stdout.close()
      this.#droppedFrames += 1
      this.emit('overflow')
      this.emit('output.overflow', { maxBufferedFrames: this.#maxBufferedFrames, droppedFrames: this.#droppedFrames })
      return
    }
    this.#bufferedFrames += 1
    this.#framesReceived += 1
    this.emit('frame', frame as StdioFrame)
  }

  #emitError(message: string): void {
    const error = { code: 'STDIO_FRAME_INVALID', message }
    this.emit('frame', { type: 'error', error } satisfies StdioFrame)
    // Journal-mappable event (B5): reason only, never the raw line.
    this.emit('frame.invalid', error)
  }

  #onStderr(chunk: Buffer): void {
    this.#bytesRead += chunk.length
    this.#retain('stderr', chunk)
    this.#stderrBuffer += this.#stderrDecoder.write(chunk)
    let newline = this.#stderrBuffer.indexOf('\n')
    while (newline >= 0) {
      const line = this.#stderrBuffer.slice(0, newline)
      this.#stderrBuffer = this.#stderrBuffer.slice(newline + 1)
      this.emit('stderr', this.#redactLine(line))
      newline = this.#stderrBuffer.indexOf('\n')
    }
    // D1.1: a stderr line without newline must not grow the buffer unbounded —
    // cap it like a frame, count the loss, report it (never silent).
    if (Buffer.byteLength(this.#stderrBuffer) > this.#maxFrameBytes) {
      const dropped = Buffer.byteLength(this.#stderrBuffer)
      this.#stderrBuffer = ''
      this.#droppedFrames += 1
      this.#droppedBytes.stderr += dropped
      this.emit('output.dropped', { channel: 'stderr' as const, droppedBytes: this.#droppedBytes.stderr, retainedBytes: this.#retainedBytes.stderr })
      this.emit('stderr', '[redacted] [line truncated: no newline within frame cap]')
    }
  }

  #redactLine(line: string): string {
    let out = line
    for (const secret of this.#redact) {
      if (secret !== '') out = out.split(secret).join('[redacted]')
    }
    return out
  }

  #maybeClosed(): void {
    if (this.#closed) return
    this.close()
  }
}
