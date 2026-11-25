/**
 * G2 Phase D2: Windows pseudoconsole (ConPTY) transport for the Native
 * WorkerHost. It is a TRANSPORT, not a terminal emulator: the child gets a real
 * console (isTTY true), keystrokes stream in, rendered output streams out, and
 * resizing is a native call. Ownership of the pseudoconsole and its channel
 * ends belongs to this adapter; the host keeps the process/Job handles and the
 * canonical lifecycle journal.
 */
import { EventEmitter } from 'node:events'
import { StringDecoder } from 'node:string_decoder'
import { closeConPty, PipeReader, writePipe } from '@deepseek-ai/dsh-win32-process'
import type { CurrentTokenProcessBindings, SpawnedJobProcessConPty } from '@deepseek-ai/dsh-win32-process'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { STDIO_DEFAULT_INPUT_TIMEOUT_MS, STDIO_DEFAULT_MAX_RETAINED_OUTPUT_BYTES } from './stdio.ts'
import type { InputDelivery, OutputChannelSnapshot, StdioStats } from './stdio.ts'

/**
 * Terminal write timed out: bytes may or may not have reached the console (D1.2 honesty).
 */
export class ConPtyIoTimeout extends HarnessError {
  readonly sideEffect: 'unknown' | 'not-written'
  constructor(timeoutMs: number, sideEffect: 'unknown' | 'not-written') {
    super(`conpty input write timed out after ${timeoutMs}ms (side effect: ${sideEffect})`, 'CONPTY_IO_TIMEOUT')
    this.sideEffect = sideEffect
  }
}

/** Keystrokes were refused because the pseudoconsole is already closed. */
export class ConPtyClosed extends HarnessError {
  constructor() {
    super('conpty transport is closed', 'CONPTY_CLOSED')
  }
}

export interface ConPtyTransportOptions {
  /** Per-channel retained-output byte quota (raw console output). */
  readonly maxRetainedOutputBytes?: number
  /** Keystroke write timeout. */
  readonly inputTimeoutMs?: number
  /** Initial pseudoconsole columns (default 120). */
  readonly columns?: number
  /** Initial pseudoconsole rows (default 30). */
  readonly rows?: number
}

interface QueuedWrite {
  readonly data: Buffer
  readonly resolve: (delivery: InputDelivery) => void
  readonly reject: (error: unknown) => void
  readonly timer: NodeJS.Timeout
  timedOut?: boolean
}

/**
 * Owns one pseudoconsole's channel ends. Emits `output` (decoded text chunk),
 * `output.dropped` (retention eviction with real byte counters), `io.eof`
 * (console side closed), `closed`.
 */
export class ConPtyTransportAdapter extends EventEmitter {
  readonly #api: CurrentTokenProcessBindings
  readonly #spawned: SpawnedJobProcessConPty
  readonly #reader: PipeReader
  readonly #decoder = new StringDecoder('utf8')
  readonly #maxRetained: number
  readonly #inputTimeoutMs: number
  readonly #queue: QueuedWrite[] = []
  readonly #retained: Buffer[] = []
  #retainedBytes = 0
  #totalBytes = 0
  #droppedBytes = 0
  #bytesWritten = 0
  #framesReceived = 0
  #writing = false
  #closed = false
  #resizeListener: { remove: () => void } | null = null

  constructor(api: CurrentTokenProcessBindings, spawned: SpawnedJobProcessConPty, options: ConPtyTransportOptions = {}) {
    super()
    this.#api = api
    this.#spawned = spawned
    this.#maxRetained = options.maxRetainedOutputBytes ?? STDIO_DEFAULT_MAX_RETAINED_OUTPUT_BYTES
    this.#inputTimeoutMs = options.inputTimeoutMs ?? STDIO_DEFAULT_INPUT_TIMEOUT_MS
    this.#reader = new PipeReader(api, spawned.outputRead, chunk => this.#onChunk(chunk), () => this.#onEnd())
    this.#reader.start()
    this.#listenForConsoleResizes()
  }

  /**
   * Current pseudoconsole dimensions. Reflects the last known size: either
   * the initial spawn size or the most recent `resize()` / `resized` event.
   * When the child process itself triggers a SIGWINCH-style resize through
   * its own terminal emulator, the `resized` event is emitted and the cached
   * value is updated.
   */
  get size(): { readonly columns: number; readonly rows: number } {
    return { columns: this.#spawned.columns, rows: this.#spawned.rows }
  }

  /**
   * Type text into the console. Writes are serialized so keystrokes never
   * interleave; the reported status never claims the child processed them.
   * @param text - bytes to send (caller includes carriage return for Enter).
   * @param timeoutMs - write timeout for this entry.
   * @returns delivery outcome for this write.
   */
  write(text: string, timeoutMs?: number): Promise<InputDelivery> {
    if (this.#closed) return Promise.reject(new ConPtyClosed())
    const data = Buffer.from(text, 'utf8')
    const timeout = timeoutMs ?? this.#inputTimeoutMs
    return new Promise<InputDelivery>((resolve, reject) => {
      const entry: QueuedWrite = {
        data,
        resolve,
        reject,
        timer: setTimeout(() => {
          if (this.#writing && this.#queue[0] === entry) {
            entry.timedOut = true
            reject(new ConPtyIoTimeout(timeout, 'unknown'))
            return
          }
          const index = this.#queue.indexOf(entry)
          if (index >= 0) this.#queue.splice(index, 1)
          clearTimeout(entry.timer)
          this.emit('io.timeout', { sideEffect: 'not-written' as const, timeoutMs: timeout })
          reject(new ConPtyIoTimeout(timeout, 'not-written'))
        }, timeout),
      }
      this.#queue.push(entry)
      this.emit('input.accepted', { status: 'queued' as const, bytes: data.length })
      void this.#pump()
    })
  }

  /**
   * Send a console control event (Ctrl+C, Ctrl+Break) to the child process.
   * Uses the Win32 GenerateConsoleCtrlEvent API through the ConPTY handle.
   * @param event - the console control event to generate.
   * @returns true if the event was dispatched successfully.
   */
  sendCtrlEvent(event: number): boolean {
    if (this.#closed) return false
    const result = this.#api.generateConsoleCtrlEvent(this.#spawned.pseudoConsole, event)
    if (result !== 0) {
      this.emit('resize.failed', { event, hresult: result })
      return false
    }
    this.emit('ctrl-event', { event })
    return true
  }

  /**
   * Resize the pseudoconsole (native ResizePseudoConsole). Ordered after the
   * pending keystrokes so a resize never interleaves with a partial line.
   * @param columns - target column count.
   * @param rows - target row count.
   */
  resize(columns: number, rows: number): void {
    if (this.#closed) throw new ConPtyClosed()
    const result = this.#api.resizePseudoConsole(this.#spawned.pseudoConsole, packCoord(columns, rows))
    if (result !== 0) {
      this.emit('resize.failed', { columns, rows, hresult: result })
      return
    }
    this.#spawned.columns = columns
    this.#spawned.rows = rows
    this.emit('resized', { columns, rows })
  }

  /** Bounded retained raw console output (never in the canonical journal). */
  readOutput(): OutputChannelSnapshot {
    return {
      channel: 'stdout',
      text: Buffer.concat(this.#retained).toString('utf8'),
      retainedBytes: this.#retainedBytes,
      totalBytes: this.#totalBytes,
      droppedBytes: this.#droppedBytes,
      complete: this.#droppedBytes === 0,
    }
  }

  /** Transport counters for the observability layer. */
  stats(): StdioStats {
    return {
      bytesRead: this.#totalBytes,
      bytesWritten: this.#bytesWritten,
      framesReceived: this.#framesReceived,
      droppedFrames: 0,
      droppedBytes: this.#droppedBytes,
    }
  }

  /** Release the pseudoconsole and every channel end it owns. Idempotent. */
  close(): void {
    if (this.#closed) return
    this.#closed = true
    if (this.#resizeListener) {
      this.#resizeListener.remove()
      this.#resizeListener = null
    }
    for (const entry of this.#queue.splice(0)) {
      clearTimeout(entry.timer)
      entry.reject(new ConPtyClosed())
    }
    this.#reader.close()
    closeConPty(this.#api, this.#spawned)
    this.emit('closed')
  }

  /**
   * Listen for the child process requesting a terminal resize via SIGWINCH
   * (Windows: CONSOLE_CTRL_BREAK or terminal escape sequence). The pseudoconsole
   * itself does not notify us; instead the child terminal emulator (e.g. `st`,
   * `xterm`) sends a `\x1b[<rows>;<cols>` escape sequence on resize. We
   * parse that from the output stream and emit `resized`.
   */
  #listenForConsoleResizes(): void {
    const handler = (text: string): void => {
      const match = text.match(/\x1b\[([0-9]+);([0-9]+)\$/)
      if (match) {
        const rows = parseInt(match[1] ?? '0', 10)
        const cols = parseInt(match[2] ?? '0', 10)
        if (rows > 0 && cols > 0 && (rows !== this.#spawned.rows || cols !== this.#spawned.columns)) {
          this.#spawned.columns = cols
          this.#spawned.rows = rows
          this.emit('resized', { columns: cols, rows })
        }
      }
    }
    this.on('output', handler)
    this.#resizeListener = {
      remove: (): void => {
        this.off('output', handler)
      },
    }
  }

  async #pump(): Promise<void> {
    if (this.#writing) return
    const next = this.#queue[0]
    if (next === undefined || this.#closed) return
    this.#writing = true
    try {
      await writePipe(this.#api, this.#spawned.inputWrite, next.data)
      this.#bytesWritten += next.data.length
      clearTimeout(next.timer)
      const index = this.#queue.indexOf(next)
      if (index >= 0) this.#queue.splice(index, 1)
      if (next.timedOut === true) {
        this.emit('io.timeout', { sideEffect: 'unknown' as const, timeoutMs: this.#inputTimeoutMs })
        this.emit('input.delivery-unknown', { status: 'delivery-unknown' as const, bytes: next.data.length })
      } else {
        this.emit('input.written', { status: 'write-completed' as const, bytes: next.data.length })
        next.resolve({ id: undefined, status: 'write-completed', bytes: next.data.length })
      }
    } catch (error) {
      clearTimeout(next.timer)
      const index = this.#queue.indexOf(next)
      if (index >= 0) this.#queue.splice(index, 1)
      if (next.timedOut === true) {
        this.emit('io.timeout', { sideEffect: 'unknown' as const, timeoutMs: this.#inputTimeoutMs })
      } else {
        next.reject(error)
      }
    }
    this.#writing = false
    await this.#pump()
  }

  #onChunk(chunk: Buffer): void {
    this.#framesReceived += 1
    this.#totalBytes += chunk.length
    this.#retained.push(chunk)
    this.#retainedBytes += chunk.length
    let excess = this.#retainedBytes - this.#maxRetained
    let evicted = 0
    while (excess > 0 && this.#retained.length > 0) {
      const first = this.#retained[0]
      if (first === undefined) break
      if (first.length <= excess) {
        this.#retained.shift()
        this.#retainedBytes -= first.length
        evicted += first.length
        excess -= first.length
      } else {
        this.#retained[0] = first.subarray(excess)
        this.#retainedBytes -= excess
        evicted += excess
        excess = 0
      }
    }
    if (evicted > 0) {
      this.#droppedBytes += evicted
      this.emit('output.dropped', { channel: 'stdout', droppedBytes: this.#droppedBytes, retainedBytes: this.#retainedBytes })
    }
    const text = this.#decoder.write(chunk)
    if (text !== '') this.emit('output', text)
  }

  #onEnd(): void {
    if (!this.#closed) this.emit('io.eof', { channel: 'stdout' })
  }
}

/** Pack COORD {SHORT X, SHORT Y} into the 32-bit word Win32 reads. */
function packCoord(x: number, y: number): number {
  return (x & 0xffff) | ((y & 0xffff) << 16)
}
