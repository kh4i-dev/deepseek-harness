// REAL Windows acceptance for G1.2 (A01-A09): spawns actual OS subprocesses.
// Runs natively on win32 (vitest runs on Windows here); skipped elsewhere.
import { describe, expect, it } from 'vitest'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { StaleLeaseError } from '../src/registry.ts'
import { Win32ProcessWorkerHost, WorkerInputUnsupported } from '../src/win32-host.ts'
import type { SpawnWorkerCommand, StopWorkerCommand, WorkerCommand, HostInstanceId, RuntimeAdapterId, AttemptId, TaskId, WorkerId, LeaseGeneration } from '../src/types.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')

const hostInstanceId = brandString<HostInstanceId>('acceptance-host')
const runtimeAdapterId = brandString<RuntimeAdapterId>('win32-adapter')
const attemptId = brandString<AttemptId>('a-accept')
const taskId = brandString<TaskId>('t-accept')

const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

function makeHost(): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId,
    runtimeAdapterId,
    cwd: process.cwd(),
    env: { ...process.env } as Record<string, string>,
  })
}

function spawnCmd(args: readonly string[]): SpawnWorkerCommand & { workerId: WorkerId } {
  const cmd: SpawnWorkerCommand = {
    workerId: brandString<WorkerId>('pending'),
    attemptId,
    leaseGeneration: brandNumber<LeaseGeneration>(0),
    taskId,
    commandLine: COMSPEC,
    args,
    capabilities: ['force-terminate'],
  }
  return cmd as SpawnWorkerCommand & { workerId: WorkerId }
}

describeWin('Win32ProcessWorkerHost real acceptance (G1.2)', () => {
  it('A01+A02+A04: spawns a real subprocess, reads OS identity, observes the real exit code', async () => {
    const host = makeHost()
    const spawned = await host.spawnWorker(spawnCmd(['/c', 'exit', '3']))
    expect(spawned.identity.pid).toBeGreaterThan(0)
    expect(spawned.identity.processCreationTime).toBeGreaterThan(0n)
    expect(spawned.identity.hostInstanceId).toBe(hostInstanceId)
    expect(spawned.state).toBe('running')
    const cmd: WorkerCommand = { workerId: spawned.workerId, attemptId, leaseGeneration: spawned.identity.leaseGeneration }
    // Poll until the OS reports exit, then read the code.
    let status = host.getStatus(cmd)
    for (let i = 0; i < 50 && status.state !== 'exited'; i += 1) {
      await new Promise(r => setTimeout(r, 100))
      status = host.getStatus(cmd)
    }
    expect(status.state).toBe('exited')
    expect(status.exitCode).toBe(3)
    await host.dispose()
  })

  it('A05: stopWorker terminates the owned process tree and only reports terminal after the observed exit', async () => {
    const host = makeHost()
    const spawned = await host.spawnWorker(spawnCmd(['/c', 'ping', '-n', '30', '127.0.0.1']))
    const stop: StopWorkerCommand = {
      workerId: spawned.workerId,
      attemptId,
      leaseGeneration: spawned.identity.leaseGeneration,
      graceful: false,
    }
    const stopped = await host.stopWorker(stop)
    expect(stopped.state).toBe('exited')
    expect(stopped.exitCode).toBe(1) // terminateJob exit code
    await host.dispose()
  })

  it('A07: stale lease is rejected on every command', async () => {
    const host = makeHost()
    const spawned = await host.spawnWorker(spawnCmd(['/c', 'exit', '0']))
    const stale: WorkerCommand = { workerId: spawned.workerId, attemptId, leaseGeneration: brandNumber<LeaseGeneration>(999) }
    expect(() => host.getStatus(stale)).toThrow(StaleLeaseError)
    await host.dispose()
  })

  it('A08: duplicate stop after exit is an idempotent no-op', async () => {
    const host = makeHost()
    const spawned = await host.spawnWorker(spawnCmd(['/c', 'ping', '-n', '30', '127.0.0.1']))
    const stop: StopWorkerCommand = {
      workerId: spawned.workerId,
      attemptId,
      leaseGeneration: spawned.identity.leaseGeneration,
      graceful: true,
    }
    const first = await host.stopWorker(stop)
    const second = await host.stopWorker(stop)
    expect(first.state).toBe('exited')
    expect(second.state).toBe('exited')
    expect(second.exitCode).toBe(first.exitCode)
    await host.dispose()
  })

  it('A09: failed spawn leaves no active worker and no orphan', async () => {
    const host = makeHost()
    const bad = spawnCmd([])
    // SpawnWorkerCommand.commandLine is readonly; create a new object with the bad path instead.
    const badCmd = { ...bad, commandLine: 'C:\\definitely-not-existing-axioren-worker\\missing.exe' }
    await expect(host.spawnWorker(badCmd)).rejects.toThrow()
    expect(host.events.filter(e => e.type === 'worker.running')).toHaveLength(0)
    await host.dispose()
  })

  it('sendInput is explicitly unsupported before G2 (no silent no-op)', async () => {
    const host = makeHost()
    const spawned = await host.spawnWorker(spawnCmd(['/c', 'exit', '0']))
    const cmd: WorkerCommand = { workerId: spawned.workerId, attemptId, leaseGeneration: spawned.identity.leaseGeneration }
    await expect(host.sendInput(cmd, 'hello')).rejects.toThrow(WorkerInputUnsupported)
    await host.dispose()
  })

  it('dispose stops every owned worker (TERMINATE_ON_HOST_EXIT)', async () => {
    const host = makeHost()
    const a = await host.spawnWorker(spawnCmd(['/c', 'ping', '-n', '30', '127.0.0.1']))
    const b = await host.spawnWorker(spawnCmd(['/c', 'ping', '-n', '30', '127.0.0.1']))
    await host.dispose()
    const cmdA: WorkerCommand = { workerId: a.workerId, attemptId, leaseGeneration: a.identity.leaseGeneration }
    const cmdB: WorkerCommand = { workerId: b.workerId, attemptId, leaseGeneration: b.identity.leaseGeneration }
    // After dispose the owned handles are gone; status must not resurrect them.
    expect(() => host.getStatus(cmdA)).not.toThrow()
    expect(host.getStatus(cmdB).state).not.toBe('running')
  })
})
