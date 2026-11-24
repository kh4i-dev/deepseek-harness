/** Real Windows WorkerHost: OS subprocess + Job Object per worker, driven by WorkerRegistry. */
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
  terminateJob,
  waitForProcessExit,
} from '@deepseek-ai/dsh-win32-process'
import type { CurrentTokenProcessBindings, NativePtr } from '@deepseek-ai/dsh-win32-process'
import { WorkerRegistry } from './registry.ts'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StopWorkerCommand,
  WorkerCommand,
  WorkerHost,
  WorkerId,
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

export interface Win32ProcessWorkerHostOptions {
  readonly hostInstanceId: HostInstanceId
  readonly runtimeAdapterId: RuntimeAdapterId
  /** Injectable for tests; defaults to the shared Win32 binding table. */
  readonly bindings?: CurrentTokenProcessBindings
  readonly cwd: string
  readonly env?: Readonly<Record<string, string>>
}

interface OwnedProcess {
  readonly process: NativePtr
  readonly job: NativePtr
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
  readonly #registry = new WorkerRegistry()
  readonly #owned = new Map<WorkerId, OwnedProcess>()
  readonly #commands = new Map<WorkerId, WorkerCommand>()
  #nextLease = 0
  readonly #cwd: string
  readonly #env: Readonly<Record<string, string>>

  constructor(options: Win32ProcessWorkerHostOptions) {
    this.hostInstanceId = options.hostInstanceId
    this.#runtimeAdapterId = options.runtimeAdapterId
    this.#api = options.bindings ?? loadWin32ProcessBindings()
    this.#cwd = options.cwd
    this.#env = options.env ?? process.env as Record<string, string>
  }

  /** Events emitted by the registry, for canonical journal mapping (G1.4). */
  get events() {
    return this.#registry.events
  }

  /** Non-terminal worker count (resource measurement, G1.3 P3). */
  get activeWorkerCount(): number {
    return this.#registry.activeCount
  }

  /** Drop terminal registry records; returns how many were pruned. */
  pruneTerminal(): number {
    return this.#registry.pruneTerminal()
  }

  async spawnWorker(command: SpawnWorkerCommand): Promise<WorkerRecord> {
    if (!probeCreationTimeJobAssignment(this.#api)) throw new AtomicJobUnsupported()
    const lease = brandNumber<LeaseGeneration>(++this.#nextLease)
    const spawned = spawnCurrentTokenJobProcessAtomic(this.#api, {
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
      capabilities: command.capabilities ?? ['force-terminate'],
      updatedAt: new Date().toISOString(),
    }
    const cmd = this.#cmd(workerId, command.attemptId, lease)
    this.#registry.register(record)
    this.#owned.set(workerId, { process: spawned.process, job: spawned.job })
    this.#commands.set(workerId, cmd)
    return this.#registry.apply(cmd, 'worker.running')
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

  async sendInput(command: WorkerCommand, _input: string): Promise<void> {
    this.#registry.get(command)
    throw new WorkerInputUnsupported(command.workerId)
  }

  async cancelWorker(command: StopWorkerCommand): Promise<WorkerRecord> {
    return this.stopWorker(command)
  }

  async stopWorker(command: StopWorkerCommand): Promise<WorkerRecord> {
    const current = this.#registry.apply(command, 'worker.stopping')
    const owned = this.#owned.get(current.workerId)
    if (owned === undefined) return current
    // Kill-on-close Job: terminating the Job stops the whole owned process tree.
    terminateJob(this.#api, owned.job, 1)
    const exitCode = waitForProcessExit(this.#api, owned.process)
    closeHandleChecked(this.#api, owned.job, `worker ${current.workerId} job`)
    this.#owned.delete(current.workerId)
    return this.#registry.apply(command, 'worker.exited', exitCode)
  }

  getStatus(command: WorkerCommand): WorkerRecord {
    const current = this.#registry.get(command)
    const owned = this.#owned.get(current.workerId)
    if (owned === undefined || current.state === 'exited' || current.state === 'lost') return current
    const exitCode = pollProcessExit(this.#api, owned.process)
    if (exitCode === undefined) return current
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

  /** TERMINATE_ON_HOST_EXIT: stop every owned worker, observe exits, release handles. */
  async dispose(): Promise<void> {
    for (const [workerId, owned] of this.#owned) {
      const cmd = this.#commands.get(workerId)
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
  }

  #cmd(workerId: WorkerId, attemptId: AttemptId, lease: LeaseGeneration): WorkerCommand {
    return { workerId, attemptId, leaseGeneration: lease }
  }
}
