/**
 * G2 structured stdio adapter: typed JSONL frames over the worker's piped
 * stdin/stdout, stderr kept on a separate channel. One frame per line;
 * partial frames are buffered across chunk boundaries; frame size and the
 * inbound queue are bounded (backpressure by pausing the reader); writes are
 * serialized per worker; configured secrets are redacted from stderr lines.
 */
import { EventEmitter } from 'node:events'
import { closePipeWrite, PipeReader, writePipe } from '@deepseek-ai/dsh-win32-process'
import type { CurrentTokenProcessBindings, NativePtr } from '@deepseek-ai/dsh-win32-process'
import { HarnessError } from '@deepseek-ai/dsh-error'

export const STDIO_DEFAULT_MAX_FRAME_BYTES = 1024 * 1024
export const STDIO_DEFAULT_MAX_BUFFERED_FRAMES = 4096
export const STDIO_DEFAULT_INPUT_TIMEOUT_MS = 10_000

/** Malformed frame: invalid JSON, over the size cap, or a write failure. */
export class StdioFrameInvalid extends HarnessError {
  constructor(reason: string) {
    super(`structured stdio frame invalid: ${reason}`, 'STDIO_FRAME_INVALID')
  }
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
}

interface QueuedWrite {
  readonly data: Buffer
  readonly resolve: () => void
  readonly reject: (error: unknown) => void
  readonly timer: NodeJS.Timeout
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
  #stdoutBuffer = ''
  #stderrBuffer = ''
  #bufferedFrames = 0
  #closed = false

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
    this.#stdout = new PipeReader(api, handles.stdoutRead, chunk => this.#onStdout(chunk), () => this.#maybeClosed())
    this.#stderr = new PipeReader(api, handles.stderrRead, chunk => this.#onStderr(chunk), () => this.#maybeClosed())
    this.#stdout.start()
    this.#stderr.start()
  }

  /**
   * Serialize one input frame onto stdin. Writes are queued per worker so two
   * sendInput calls can never interleave bytes on the pipe.
   * @param frame - typed frame; `type` is required.
   * @param timeoutMs - write timeout; the queued write rejects on expiry.
   */
  sendInput(frame: { readonly type: string } & Record<string, unknown>, timeoutMs?: number): Promise<void> {
    if (this.#closed) return Promise.reject(new StdioFrameInvalid('adapter closed'))
    const line = `${JSON.stringify(frame)}\n`
    const data = Buffer.from(line, 'utf8')
    if (data.length > this.#maxFrameBytes) {
      return Promise.reject(new StdioFrameInvalid(`input frame exceeds ${this.#maxFrameBytes} bytes`))
    }
    const timeout = timeoutMs ?? this.#inputTimeoutMs
    return new Promise<void>((resolve, reject) => {
      const entry: QueuedWrite = {
        data,
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = this.#writeQueue.indexOf(entry)
          if (index >= 0) this.#writeQueue.splice(index, 1)
          reject(new StdioFrameInvalid(`input write timed out after ${timeout}ms`))
        }, timeout),
      }
      this.#writeQueue.push(entry)
      void this.#pump()
    })
  }

  /** Close all three pipe ends; pending writes reject. */
  close(): void {
    if (this.#closed) return
    this.#closed = true
    for (const entry of this.#writeQueue.splice(0)) {
      clearTimeout(entry.timer)
      entry.reject(new StdioFrameInvalid('adapter closed during write'))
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
      clearTimeout(next.timer)
      const index = this.#writeQueue.indexOf(next)
      if (index >= 0) this.#writeQueue.splice(index, 1)
      next.resolve()
    } catch (error) {
      clearTimeout(next.timer)
      const index = this.#writeQueue.indexOf(next)
      if (index >= 0) this.#writeQueue.splice(index, 1)
      next.reject(error)
    }
    this.#writing = false
    await this.#pump()
  }

  #onStdout(chunk: Buffer): void {
    this.#stdoutBuffer += chunk.toString('utf8')
    let newline = this.#stdoutBuffer.indexOf('\n')
    while (newline >= 0) {
      const line = this.#stdoutBuffer.slice(0, newline)
      this.#stdoutBuffer = this.#stdoutBuffer.slice(newline + 1)
      this.#handleFrameLine(line)
      newline = this.#stdoutBuffer.indexOf('\n')
    }
    if (Buffer.byteLength(this.#stdoutBuffer) > this.#maxFrameBytes) {
      this.#stdoutBuffer = ''
      this.#emitError(`frame exceeded ${this.#maxFrameBytes} bytes`)
    }
  }

  #handleFrameLine(line: string): void {
    if (line.trim() === '') return
    let frame: unknown
    try {
      frame = JSON.parse(line)
    } catch {
      this.#emitError('stdout line is not valid JSON')
      return
    }
    if (typeof frame !== 'object' || frame === null || typeof (frame as { type?: unknown }).type !== 'string') {
      this.#emitError('stdout frame missing string type')
      return
    }
    if (this.#bufferedFrames >= this.#maxBufferedFrames) {
      this.#stdout.close()
      this.emit('overflow')
      return
    }
    this.#bufferedFrames += 1
    this.emit('frame', frame as StdioFrame)
  }

  #emitError(message: string): void {
    this.emit('frame', { type: 'error', error: { code: 'STDIO_FRAME_INVALID', message } } satisfies StdioFrame)
  }

  #onStderr(chunk: Buffer): void {
    this.#stderrBuffer += chunk.toString('utf8')
    let newline = this.#stderrBuffer.indexOf('\n')
    while (newline >= 0) {
      const line = this.#stderrBuffer.slice(0, newline)
      this.#stderrBuffer = this.#stderrBuffer.slice(newline + 1)
      this.emit('stderr', this.#redactLine(line))
      newline = this.#stderrBuffer.indexOf('\n')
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
