/** Real Windows WorkerHost: OS subprocess + Job Object per worker, driven by WorkerRegistry. */
import { randomUUID } from 'node:crypto'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import {
  closeHandleChecked,
  listJobProcessIds,
  loadWin32ProcessBindings,
  pollProcessExit,
  probeCreationTimeJobAssignment,
  probeProcessIdentity,
  readProcessCreationTime,
  spawnCurrentTokenJobProcessAtomic,
  spawnCurrentTokenJobProcessAtomicPiped,
  spawnCurrentTokenJobProcessConPty,
  terminateJob,
  waitForProcessExit,
} from '@deepseek-ai/dsh-win32-process'
import type { CurrentTokenProcessBindings, NativePtr } from '@deepseek-ai/dsh-win32-process'
import type { CanonicalJournalEvent } from './journal.ts'
import { WorkerLifecycleProjection } from './projection.ts'
import { WorkerRegistry } from './registry.ts'
import { StructuredStdioAdapter } from './stdio.ts'
import type { InputDelivery, OutputChannelSnapshot, StdioStats, StructuredStdioAdapterOptions } from './stdio.ts'
import { ConPtyTransportAdapter } from './conpty.ts'
import type { ConPtyTransportOptions } from './conpty.ts'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StopWorkerCommand,
  TaskId,
  WorkerCommand,
  WorkerEvent,
  WorkerHost,
  WorkerId,
  WorkerCapability,
  WorkerLifecycleNotification,
  WorkerLifecycleSink,
  WorkerRecord,
} from './types.ts'

/** stdio/ConPTY input is G2; G1.2 owns process lifecycle only. */
export class WorkerInputUnsupported extends HarnessError {
  constructor(workerId: WorkerId) {
    super(`sendInput is not supported before G2 stdio/ConPTY adapters (worker ${workerId})`, 'WORKER_INPUT_UNSUPPORTED')
  }
}

/** Creation-time Job assignment unsupported: strict ownership fails closed (G1.3 P0). */
export class AtomicJobUnsupported extends HarnessError {
  constructor() {
    super('PROC_THREAD_ATTRIBUTE_JOB_LIST unsupported on this OS; refusing launch without creation-time Job ownership', 'WIN32_ATOMIC_JOB_UNSUPPORTED')
  }
}

/** Fail-closed (REVIEW-25 STEP 1): durable lifecycle required but no sink configured. */
export class WorkerLifecycleSinkRequired extends HarnessError {
  constructor() {
    super('requireLifecycleSink is set but no WorkerLifecycleSink is configured; refusing spawn without durable lifecycle', 'WORKER_LIFECYCLE_SINK_REQUIRED')
  }
}

/** G2 Phase B: input rejected because the worker is not in `running` (B3). */
export class WorkerInputNotRunning extends HarnessError {
  constructor(workerId: WorkerId, state: string) {
    super(`worker ${workerId}: input rejected in state ${state} (only running accepts input)`, 'WORKER_INPUT_NOT_RUNNING')
  }
}

/** Options for one Win32 worker host: identity, working environment, and the lifecycle journal sink policy. */
export interface Win32ProcessWorkerHostOptions {
  readonly hostInstanceId: HostInstanceId
  readonly runtimeAdapterId: RuntimeAdapterId
  /** Injectable for tests; defaults to the shared Win32 binding table. */
  readonly bindings?: CurrentTokenProcessBindings
  readonly cwd: string
  readonly env?: Readonly<Record<string, string>>
  /**
   * Canonical journal owner's sink (G1.4 P0). The host NEVER opens or appends
   * the journal file itself: it forwards typed lifecycle notifications here,
   * and the sink's single writer owns seq allocation, append, dedup and fencing.
   * When absent, lifecycle stays in-memory only (no behavior change).
   */
  readonly lifecycleSink?: WorkerLifecycleSink
  /**
   * Fail-closed production mode (REVIEW-25 STEP 1): when true, spawning
   * without a configured lifecycle sink is rejected BEFORE any OS process is
   * created — durable lifecycle must never silently run unjournalled.
   */
  readonly requireLifecycleSink?: boolean
  /**
   * G2 stdio mode. `pipe` spawns the worker with anonymous-pipe stdio and a
   * StructuredStdioAdapter (capability `structured-stdio`); `inherit` keeps the
   * G1.x behavior and `sendInput` stays unsupported.
   */
  readonly stdioMode?: 'inherit' | 'pipe' | 'conpty'
  /** Structured stdio adapter tuning (frame cap, queue bound, secrets, timeout). */
  readonly stdioOptions?: StructuredStdioAdapterOptions
  /** ConPTY tuning (initial size, retention quota, keystroke timeout). */
  readonly conptyOptions?: ConPtyTransportOptions
}

interface OwnedProcess {
  readonly process: NativePtr
  readonly job: NativePtr
  /** G2: present when the worker was spawned with piped stdio. */
  readonly adapter?: StructuredStdioAdapter
  /** G2 D2: present when the worker was spawned on a Windows pseudoconsole. */
  readonly conpty?: ConPtyTransportAdapter
}

/**
 * WorkerHost backed by real Windows processes. Every worker gets one kill-on-close
 * Job Object; spawn is suspended → Job assign → verified → resume (handled inside
 * spawnCurrentTokenJobProcess), so no code runs before Job ownership. Commands are
 * lease-checked through the registry before any handle is touched. stopWorker never
 * reports terminal state before the OS-observed exit.
 */
export class Win32ProcessWorkerHost implements WorkerHost {
  readonly hostInstanceId: HostInstanceId
  readonly #runtimeAdapterId: RuntimeAdapterId
  readonly #api: CurrentTokenProcessBindings
  readonly #registry: WorkerRegistry
  readonly #owned = new Map<WorkerId, OwnedProcess>()
  readonly #commands = new Map<WorkerId, WorkerCommand>()
  #nextLease = 0
  readonly #cwd: string
  readonly #env: Readonly<Record<string, string>>
  readonly #sink: WorkerLifecycleSink | undefined
  readonly #requireSink: boolean
  readonly #stdioMode: 'inherit' | 'pipe' | 'conpty'
  readonly #stdioOptions: StructuredStdioAdapterOptions | undefined
  readonly #conptyOptions: ConPtyTransportOptions | undefined
  #sinkTail: Promise<unknown> = Promise.resolve()
  #sinkFailure: unknown
  /** attemptId -> spawn-intent eventId, used as causationId on real events. */
  readonly #intents = new Map<AttemptId, string>()
  /** Sequence for journal-mappable stdio fault event ids (B5). */
  #ioEventSeq = 0

  constructor(options: Win32ProcessWorkerHostOptions) {
    this.hostInstanceId = options.hostInstanceId
    this.#runtimeAdapterId = options.runtimeAdapterId
    this.#api = options.bindings ?? loadWin32ProcessBindings()
    this.#cwd = options.cwd
    this.#env = options.env ?? process.env as Record<string, string>
    this.#sink = options.lifecycleSink
    this.#requireSink = options.requireLifecycleSink ?? false
    this.#stdioMode = options.stdioMode ?? 'inherit'
    this.#stdioOptions = options.stdioOptions
    this.#conptyOptions = options.conptyOptions
    this.#registry = new WorkerRegistry({
      onEvent: (event) => {
        this.#notify(event)
      },
    })
  }

  /**
   * Forward one registry event to the canonical journal owner. The sink error
   * is captured and rethrown by the next awaited command: a journal append
   * failure must never be reported as command success.
   */
  #notify(event: WorkerEvent): void {
    if (this.#sink === undefined) return
    const record = this.#registry.snapshot(event.workerId)
    const intent = this.#intents.get(event.attemptId)
    this.#emitSink({
      type: event.type,
      workerId: event.workerId,
      attemptId: event.attemptId,
      leaseGeneration: event.leaseGeneration,
      at: event.at,
      hostInstanceId: this.hostInstanceId,
      ...(intent !== undefined
        ? { eventId: `${intent}:${event.type}`, causationId: intent }
        : {}),
      ...(record !== undefined ? { taskId: record.taskId } : {}),
      ...(record !== undefined ? { pid: record.identity.pid } : {}),
      ...(record !== undefined ? { processCreationTime: record.identity.processCreationTime } : {}),
      ...(event.exitCode !== undefined ? { exitCode: event.exitCode } : {}),
    })
  }

  /**
   * G2 Phase B (B5): forward one structured-stdio fault to the canonical
   * journal. Metadata only — codes/reasons/channel/sideEffect, NEVER raw
   * stdout/stderr/stdin bytes (hybrid persistence ruling, REVIEW-27).
   */
  #notifyIo(
    type: 'worker.frame.invalid' | 'worker.output.overflow' | 'worker.io.timeout' | 'worker.io.eof' | 'worker.protocol.error' | 'worker.io.stats',
    detail: Record<string, string | number>,
    record: WorkerRecord,
    intent: string | undefined,
  ): void {
    if (this.#sink === undefined) return
    this.#ioEventSeq += 1
    this.#emitSink({
      type,
      workerId: record.workerId,
      attemptId: record.attemptId,
      leaseGeneration: record.identity.leaseGeneration,
      at: new Date().toISOString(),
      hostInstanceId: this.hostInstanceId,
      taskId: record.taskId,
      pid: record.identity.pid,
      processCreationTime: record.identity.processCreationTime,
      ...(intent !== undefined
        ? { eventId: `${intent}:io-${this.#ioEventSeq}`, causationId: intent }
        : { eventId: `io-${record.workerId}-${this.#ioEventSeq}` }),
      detail,
    })
  }

  #emitSink(notification: WorkerLifecycleNotification): void {
    if (this.#sink === undefined) return
    const emitted = this.#sink.emit(notification)
    this.#sinkTail = emitted.catch((error: unknown) => {
      this.#sinkFailure = error
    })
  }

  /** Await all pending sink emissions; rethrow the first sink failure (honest failure). */
  async #flushSink(): Promise<void> {
    await this.#sinkTail
    if (this.#sinkFailure !== undefined) {
      const failure = this.#sinkFailure
      this.#sinkFailure = undefined
      throw failure
    }
  }

  /** Events emitted by the registry, for canonical journal mapping (G1.4). */
  get events() {
    return this.#registry.events
  }

  /** Non-terminal worker count (resource measurement, G1.3 P3). */
  get activeWorkerCount(): number {
    return this.#registry.activeCount
  }

  /**
   * Drop terminal registry records.
   * @returns how many records were pruned.
   */
  pruneTerminal(): number {
    return this.#registry.pruneTerminal()
  }

  async spawnWorker(command: SpawnWorkerCommand): Promise<WorkerRecord> {
    if (this.#requireSink && this.#sink === undefined) {
      throw new WorkerLifecycleSinkRequired()
    }
    if (!probeCreationTimeJobAssignment(this.#api)) throw new AtomicJobUnsupported()
    const lease = brandNumber<LeaseGeneration>(++this.#nextLease)
    // G1.4.3: persist the spawn intent BEFORE CreateProcessW so a host crash in
    // the create window replays as reconciliation-required, never a blind respawn.
    const intentId = `intent-${command.attemptId}-${lease}`
    if (this.#sink !== undefined) {
      this.#intents.set(command.attemptId, intentId)
      await this.#sink.emit({
        type: 'worker.spawn-requested',
        workerId: brandString<WorkerId>(`pending-${intentId}`),
        attemptId: command.attemptId,
        leaseGeneration: lease,
        at: new Date().toISOString(),
        hostInstanceId: this.hostInstanceId,
        taskId: command.taskId,
        eventId: intentId,
        reason: 'spawn-intent',
      })
      await this.#flushSink()
    }
    const piped = this.#stdioMode === 'pipe'
    const conpty = this.#stdioMode === 'conpty'
    let spawned: ReturnType<typeof spawnCurrentTokenJobProcessAtomic>
    let adapter: StructuredStdioAdapter | undefined
    let terminal: ConPtyTransportAdapter | undefined
    try {
      if (conpty) {
        // D2: pseudoconsole + creation-time Job membership in ONE attribute
        // list, so the interactive child is kill-on-close Job owned from birth.
        const ptySpawn = spawnCurrentTokenJobProcessConPty(this.#api, {
          command: command.commandLine,
          applicationName: command.commandLine,
          args: command.args ?? [],
          cwd: this.#cwd,
          env: this.#env,
          ...(this.#conptyOptions?.columns !== undefined ? { columns: this.#conptyOptions.columns } : {}),
          ...(this.#conptyOptions?.rows !== undefined ? { rows: this.#conptyOptions.rows } : {}),
        })
        spawned = ptySpawn
        terminal = new ConPtyTransportAdapter(this.#api, ptySpawn, this.#conptyOptions)
      } else if (piped) {
        const pipedSpawn = spawnCurrentTokenJobProcessAtomicPiped(this.#api, {
          command: command.commandLine,
          applicationName: command.commandLine,
          args: command.args ?? [],
          cwd: this.#cwd,
          env: this.#env,
        })
        spawned = pipedSpawn
        adapter = new StructuredStdioAdapter(this.#api, pipedSpawn, this.#stdioOptions)
      } else {
        spawned = spawnCurrentTokenJobProcessAtomic(this.#api, {
          command: command.commandLine,
          applicationName: command.commandLine,
          args: command.args ?? [],
          cwd: this.#cwd,
          env: this.#env,
          stdio: {
            stdin: process.stdin.fd,
            stdout: process.stdout.fd,
            stderr: process.stderr.fd,
          },
        })
      }
    } catch (error) {
      // Spawn failed after the intent was persisted: mark the intent terminal so
      // replay never treats it as a live worker needing reconciliation.
      if (this.#sink !== undefined) {
        await this.#sink.emit({
          type: 'worker.lost',
          workerId: brandString<WorkerId>(`pending-${intentId}`),
          attemptId: command.attemptId,
          leaseGeneration: lease,
          at: new Date().toISOString(),
          hostInstanceId: this.hostInstanceId,
          taskId: command.taskId,
          eventId: `${intentId}:failed`,
          reason: 'spawn-failed',
        }).catch(() => undefined)
      }
      throw error
    }
    const creationTime = readProcessCreationTime(this.#api, spawned.process)
    const workerId = brandString<WorkerId>(`w-${spawned.pid}-${this.#nextLease}`)
    const record: WorkerRecord = {
      workerId,
      taskId: command.taskId,
      attemptId: command.attemptId,
      identity: {
        pid: spawned.pid,
        processCreationTime: creationTime,
        hostInstanceId: this.hostInstanceId,
        leaseGeneration: lease,
        runtimeAdapterId: this.#runtimeAdapterId,
      },
      state: 'spawning',
      capabilities: conpty
        ? [...new Set<WorkerCapability>([...(command.capabilities ?? ['force-terminate']), 'conpty-transport'])]
        : piped
          ? [...new Set<WorkerCapability>([...(command.capabilities ?? ['force-terminate']), 'structured-stdio'])]
          : (command.capabilities ?? ['force-terminate']),
      updatedAt: new Date().toISOString(),
    }
    const cmd = this.#cmd(workerId, command.attemptId, lease)
    this.#registry.register(record)
    this.#owned.set(workerId, {
      process: spawned.process,
      job: spawned.job,
      ...(adapter !== undefined ? { adapter } : {}),
      ...(terminal !== undefined ? { conpty: terminal } : {}),
    })
    this.#commands.set(workerId, cmd)
    // D2: pseudoconsole transport faults use the same canonical contracts as
    // structured stdio — metadata only, never raw console bytes.
    if (terminal !== undefined) {
      const intent = this.#intents.get(command.attemptId)
      terminal.on('output.dropped', (info: { channel: string; droppedBytes: number; retainedBytes: number }) => {
        this.#notifyIo('worker.output.overflow', { channel: info.channel, droppedBytes: info.droppedBytes, retainedBytes: info.retainedBytes }, record, intent)
      })
      terminal.on('io.timeout', (info: { sideEffect: string; timeoutMs: number }) => {
        this.#notifyIo('worker.io.timeout', { sideEffect: info.sideEffect, timeoutMs: info.timeoutMs }, record, intent)
      })
      terminal.on('io.eof', (info: { channel: string }) => {
        this.#notifyIo('worker.io.eof', { channel: info.channel }, record, intent)
      })
      terminal.on('resize.failed', (info: { columns: number; rows: number; hresult: number }) => {
        this.#notifyIo('worker.protocol.error', { code: 'CONPTY_RESIZE_FAILED', reason: `ResizePseudoConsole HRESULT ${info.hresult}`, columns: info.columns, rows: info.rows }, record, intent)
      })
    }
    // G2 Phase B (B5): stdio fault events flow to the canonical journal through
    // the same single-writer sink — metadata only, never raw pipe bytes.
    if (adapter !== undefined) {
      const intent = this.#intents.get(command.attemptId)
      adapter.on('frame.invalid', (error: { code: string; message: string }) => {
        this.#notifyIo('worker.frame.invalid', { code: error.code, reason: error.message }, record, intent)
      })
      adapter.on('output.overflow', (info: { maxBufferedFrames: number; droppedFrames?: number }) => {
        this.#notifyIo('worker.output.overflow', { maxBufferedFrames: info.maxBufferedFrames, ...(info.droppedFrames !== undefined ? { droppedFrames: info.droppedFrames } : {}) }, record, intent)
      })
      // C2: retained-output eviction is a real gap — reuse the overflow
      // contract with the channel + dropped byte counters as detail.
      adapter.on('output.dropped', (info: { channel: string; droppedBytes: number; retainedBytes: number }) => {
        this.#notifyIo('worker.output.overflow', { channel: info.channel, droppedBytes: info.droppedBytes, retainedBytes: info.retainedBytes }, record, intent)
      })
      adapter.on('io.timeout', (info: { sideEffect: string; timeoutMs: number }) => {
        this.#notifyIo('worker.io.timeout', { sideEffect: info.sideEffect, timeoutMs: info.timeoutMs }, record, intent)
      })
      adapter.on('io.eof', (info: { channel: string }) => {
        this.#notifyIo('worker.io.eof', { channel: info.channel }, record, intent)
      })
    }
    const running = this.#registry.apply(cmd, 'worker.running')
    try {
      await this.#flushSink()
    } catch (error) {
      // Journal append failed: report failure honestly and do not leak the process.
      adapter?.close()
      terminateJob(this.#api, spawned.job, 1)
      waitForProcessExit(this.#api, spawned.process)
      closeHandleChecked(this.#api, spawned.job, `worker ${workerId} job (sink failure)`)
      this.#owned.delete(workerId)
      try {
        this.#registry.apply(cmd, 'worker.lost')
      } catch { /* terminal already */ }
      throw error
    }
    return running
  }

  observeWorker(command: WorkerCommand): WorkerRecord {
    return this.getStatus(command)
  }

  /**
   * OS-reported Job membership for one owned worker (JobObjectBasicProcessIdList).
   * @param command - lease-checked worker command.
   * @returns member pids reported by the Job itself; empty once the worker is terminal.
   */
  jobProcessIds(command: WorkerCommand): number[] {
    this.#registry.get(command)
    const owned = this.#owned.get(command.workerId)
    if (owned === undefined) return []
    return listJobProcessIds(this.#api, owned.job)
  }

  /**
   * G2: lease-checked structured input. The registry get rejects a stale lease
   * BEFORE a single byte is written (zero writes on stale lease). The frame is
   * serialized through the adapter's per-worker write queue with a timeout.
   */
  /**
   * G2 Phase C (C2): bounded retained raw output + I/O counters. Raw bytes
   * never enter the canonical journal — only the overflow/dropped counters do.
   * @param command - lease-checked worker command.
   * @returns per-channel snapshots plus adapter stats.
   */
  readWorkerOutput(command: WorkerCommand): {
    readonly stdout: OutputChannelSnapshot
    readonly stderr: OutputChannelSnapshot
    readonly stats: StdioStats
  } {
    const current = this.#registry.get(command)
    const owned = this.#owned.get(current.workerId)
    if (owned?.conpty !== undefined) {
      const snapshot = owned.conpty.readOutput()
      const empty: OutputChannelSnapshot = { channel: 'stderr', text: '', retainedBytes: 0, totalBytes: 0, droppedBytes: 0, complete: true }
      return { stdout: snapshot, stderr: empty, stats: owned.conpty.stats() }
    }
    if (owned?.adapter === undefined) throw new WorkerInputUnsupported(current.workerId)
    return {
      stdout: owned.adapter.readOutput('stdout'),
      stderr: owned.adapter.readOutput('stderr'),
      stats: owned.adapter.stats(),
    }
  }

  async sendInput(command: WorkerCommand, input: string): Promise<void> {
    await this.sendInputTracked(command, input)
  }

  /**
   * D1.2: send one input frame and report its explicit delivery state.
   * `write-completed` means the bytes reached the OS pipe — never treat that as
   * proof the worker read or applied them.
   * @param command - lease-checked worker command.
   * @param input - text for the frame payload.
   * @returns the delivery outcome for this frame.
   */
  async sendInputTracked(command: WorkerCommand, input: string): Promise<InputDelivery> {
    const current = this.#registry.get(command)
    // B3: zero writes unless the worker is running — a stale lease is already
    // rejected by the registry; stopping/exited reject here before any byte.
    if (current.state !== 'running') throw new WorkerInputNotRunning(current.workerId, current.state)
    const owned = this.#owned.get(current.workerId)
    if (owned?.conpty !== undefined) {
      // D2: pseudoconsole input is keystrokes, not JSONL frames; the delivery
      // states are identical (queued → write-completed → delivery-unknown).
      return owned.conpty.write(input)
    }
    if (owned?.adapter === undefined) throw new WorkerInputUnsupported(current.workerId)
    return owned.adapter.sendInput({ type: 'input', id: randomUUID(), payload: { text: input } })
  }

  /**
   * G2 D2: lease-checked access to the pseudoconsole transport (output stream,
   * counters). Undefined unless the worker was spawned in `conpty` mode.
   * @param command - lease-checked worker command.
   * @returns the transport adapter, or undefined for non-ConPTY workers.
   */
  conptyAdapter(command: WorkerCommand): ConPtyTransportAdapter | undefined {
    const current = this.#registry.get(command)
    return this.#owned.get(current.workerId)?.conpty
  }

  /**
   * G2 D2: resize a pseudoconsole worker's terminal. Only a running worker can
   * be resized; a stale lease is rejected by the registry before any call.
   * @param command - lease-checked worker command.
   * @param size - target columns and rows.
   */
  resizeTerminal(command: WorkerCommand, size: { readonly columns: number; readonly rows: number }): void {
    const current = this.#registry.get(command)
    if (current.state !== 'running') throw new WorkerInputNotRunning(current.workerId, current.state)
    const owned = this.#owned.get(current.workerId)
    if (owned?.conpty === undefined) throw new WorkerInputUnsupported(current.workerId)
    owned.conpty.resize(size.columns, size.rows)
  }

  /**
   * G2 D2.1: send a console control event (Ctrl+C / Ctrl+Break) to a ConPTY
   * worker. Only a running worker accepts control events; a stale lease is
   * rejected by the registry before any call.
   * @param command - lease-checked worker command.
   * @param event - the console control event code to dispatch.
   * @returns true if the event was dispatched successfully.
   */
  sendConsoleCtrlEvent(command: WorkerCommand, event: number): boolean {
    const current = this.#registry.get(command)
    if (current.state !== 'running') throw new WorkerInputNotRunning(current.workerId, current.state)
    const owned = this.#owned.get(current.workerId)
    if (owned?.conpty === undefined) throw new WorkerInputUnsupported(current.workerId)
    return owned.conpty.sendCtrlEvent(event)
  }

  async cancelWorker(command: StopWorkerCommand): Promise<WorkerRecord> {
    return this.stopWorker(command)
  }

  /**
   * G2: lease-checked access to the worker's structured stdio adapter (frame
   * events, stderr diagnostics). Undefined for inherit-stdio workers.
   * @param command - the worker command whose lease is checked.
   * @returns the structured stdio adapter, or undefined for inherit-stdio workers.
   */
  stdioAdapter(command: WorkerCommand): StructuredStdioAdapter | undefined {
    const current = this.#registry.get(command)
    return this.#owned.get(current.workerId)?.adapter
  }

  async stopWorker(command: StopWorkerCommand): Promise<WorkerRecord> {
    const current = this.#registry.apply(command, 'worker.stopping')
    const owned = this.#owned.get(current.workerId)
    if (owned === undefined) return current
    // D1.3: publish ONE bounded counter summary before closing the adapter, so
    // the Inspector/observability see real I/O numbers without per-frame events.
    const stats = owned.adapter?.stats() ?? owned.conpty?.stats()
    if (stats !== undefined) {
      this.#notifyIo('worker.io.stats', { bytesRead: stats.bytesRead, bytesWritten: stats.bytesWritten, framesReceived: stats.framesReceived, droppedFrames: stats.droppedFrames, droppedBytes: stats.droppedBytes }, current, this.#intents.get(current.attemptId))
    }
    // G2: close the transport ends first so a blocked reader/writer wakes up (A07).
    owned.adapter?.close()
    owned.conpty?.close()
    // Kill-on-close Job: terminating the Job stops the whole owned process tree.
    terminateJob(this.#api, owned.job, 1)
    const exitCode = waitForProcessExit(this.#api, owned.process)
    closeHandleChecked(this.#api, owned.job, `worker ${current.workerId} job`)
    this.#owned.delete(current.workerId)
    const exited = this.#registry.apply(command, 'worker.exited', exitCode)
    await this.#flushSink()
    return exited
  }

  getStatus(command: WorkerCommand): WorkerRecord {
    const current = this.#registry.get(command)
    const owned = this.#owned.get(current.workerId)
    if (owned === undefined || current.state === 'exited' || current.state === 'lost') return current
    const exitCode = pollProcessExit(this.#api, owned.process)
    if (exitCode === undefined) return current
    owned.adapter?.close()
    owned.conpty?.close()
    closeHandleChecked(this.#api, owned.job, `worker ${current.workerId} job`)
    this.#api.closeHandle(owned.process)
    this.#owned.delete(current.workerId)
    return this.#registry.apply(command, 'worker.exited', exitCode)
  }

  async reconcileWorker(command: WorkerCommand): Promise<WorkerRecord> {
    const reconciling = this.#registry.beginReconciliation(command)
    return this.getStatus({ ...command, leaseGeneration: reconciling.identity.leaseGeneration })
  }

  /**
   * Crash recovery (G1.3 P4): reconcile a persisted record from a DEAD host.
   * The restarted host holds no Job handle, so it can never adopt a foreign
   * process: the OS probe decides. Process gone → lost. PID alive but creation
   * time differs (PID reuse) → lost. Alive with matching identity → still lost,
   * because ownership died with the old host (kill-on-close already applied).
   * @param record - persisted worker record (identity from the old host).
   * @returns the reconciled record plus the raw OS probe for diagnostics.
   */
  reconcilePersisted(record: WorkerRecord): { record: WorkerRecord; osAlive: boolean; identityMatch: boolean } {
    this.#registry.adopt({ ...record, state: 'running' })
    const cmd: WorkerCommand = {
      workerId: record.workerId,
      attemptId: record.attemptId,
      leaseGeneration: record.identity.leaseGeneration,
    }
    this.#registry.beginReconciliation(cmd)
    const probe = probeProcessIdentity(this.#api, record.identity.pid)
    const identityMatch = probe.alive && probe.creationTime === record.identity.processCreationTime
    const reconciled = this.#registry.apply(cmd, 'worker.lost')
    return { record: reconciled, osAlive: probe.alive, identityMatch }
  }

  /**
   * G1.4.3/G1.4.4 restart recovery: the caller (canonical journal owner) passes
   * the durable journal events; the host rebuilds the lifecycle projection and
   * reconciles every non-terminal entry against the OS. A spawn intent without
   * a terminal event becomes `worker.reconciliation-required` and is resolved by
   * probing the recorded pid — the host NEVER respawns on its own (A07). Foreign
   * processes (pid alive, creation time differs) are `lost`.
   * @param events - durable canonical journal events, supplied by the journal owner.
   * @returns one reconciliation result per pending journal entry.
   */
  async recoverFromJournal(
    events: readonly CanonicalJournalEvent[],
  ): Promise<Array<{ workerId: WorkerId; osAlive: boolean; identityMatch: boolean; state: string }>> {
    const projection = WorkerLifecycleProjection.rebuild(events)
    const results: Array<{ workerId: WorkerId; osAlive: boolean; identityMatch: boolean; state: string }> = []
    for (const entry of projection.pendingReconciliation()) {
      const workerId = entry.workerId
      const cmd: WorkerCommand = {
        workerId,
        attemptId: brandString<AttemptId>(`recovery-${entry.workerId}`),
        leaseGeneration: entry.leaseGeneration,
      }
      this.#registry.adopt({
        workerId,
        taskId: brandString<TaskId>(`recovered-${workerId}`),
        attemptId: cmd.attemptId,
        identity: {
          pid: entry.pid ?? 0,
          processCreationTime: entry.processCreationTime ?? 0n,
          hostInstanceId: this.hostInstanceId,
          leaseGeneration: entry.leaseGeneration,
          runtimeAdapterId: this.#runtimeAdapterId,
        },
        state: 'running',
        capabilities: ['force-terminate'],
        updatedAt: new Date().toISOString(),
      })
      this.#registry.beginReconciliation(cmd)
      let osAlive = false
      let identityMatch = false
      if (entry.pid !== undefined && entry.pid > 0) {
        const probe = probeProcessIdentity(this.#api, entry.pid)
        osAlive = probe.alive
        identityMatch = probe.alive && entry.processCreationTime !== undefined && probe.creationTime === entry.processCreationTime
      }
      const reconciled = this.#registry.apply(cmd, 'worker.lost')
      results.push({ workerId, osAlive, identityMatch, state: reconciled.state })
    }
    await this.#flushSink()
    return results
  }

  /** TERMINATE_ON_HOST_EXIT: stop every owned worker, observe exits, release handles. */
  async dispose(): Promise<void> {
    for (const [workerId, owned] of this.#owned) {
      const cmd = this.#commands.get(workerId)
      owned.adapter?.close()
      owned.conpty?.close()
      try {
        terminateJob(this.#api, owned.job, 1)
        const exitCode = waitForProcessExit(this.#api, owned.process)
        if (cmd !== undefined) this.#registry.apply(cmd, 'worker.exited', exitCode)
      } catch {
        // dispose is best-effort per worker; kill-on-close still applies on handle release.
        if (cmd !== undefined) {
          try {
            this.#registry.apply(cmd, 'worker.lost')
          } catch { /* terminal already */ }
        }
      }
      closeHandleChecked(this.#api, owned.job, `dispose worker ${workerId} job`)
    }
    this.#owned.clear()
    this.#commands.clear()
    await this.#flushSink()
  }

  #cmd(workerId: WorkerId, attemptId: AttemptId, lease: LeaseGeneration): WorkerCommand {
    return { workerId, attemptId, leaseGeneration: lease }
  }
}
