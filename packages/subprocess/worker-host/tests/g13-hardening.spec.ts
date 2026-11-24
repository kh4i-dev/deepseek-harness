// G1.3 hardening: P1 real process-tree cleanup + P2 unrelated-process isolation.
// Real OS processes only, native win32 run.
import { spawn as nodeSpawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { StaleLeaseError, UnknownWorkerError } from '../src/registry.ts'
import { Win32ProcessWorkerHost } from '../src/win32-host.ts'
import type { StopWorkerCommand, WorkerCommand, HostInstanceId, RuntimeAdapterId, AttemptId, TaskId, WorkerId, LeaseGeneration } from '../src/types.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')
const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'
const hostInstanceId = brandString<HostInstanceId>('g13-host')
const runtimeAdapterId = brandString<RuntimeAdapterId>('win32-adapter')
const attemptId = brandString<AttemptId>('a-g13')
const taskId = brandString<TaskId>('t-g13')

function makeHost(): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId,
    runtimeAdapterId,
    cwd: process.cwd(),
    env: { ...process.env } as Record<string, string>,
  })
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

async function waitFor(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (cond()) return true
    await new Promise(r => setTimeout(r, 150))
  }
  return cond()
}

describeWin('G1.3 P1+P2 real hardening', () => {
  it(
    'P1: parent→child→grandchild tree is fully owned by the Job and fully terminated on stop',
    { timeout: 45000 },
    async () => {
      const host = makeHost()
      // Outer cmd (parent) → inner cmd (child) → ping (grandchild); all inherit the Job.
      const spawned = await host.spawnWorker({
        workerId: brandString<WorkerId>('pending'),
        attemptId,
        leaseGeneration: brandNumber<LeaseGeneration>(0),
        taskId,
        commandLine: COMSPEC,
        args: ['/c', `${COMSPEC} /c ping -n 60 127.0.0.1`],
        capabilities: ['force-terminate'],
      })
      const cmd: WorkerCommand = {
        workerId: spawned.workerId,
        attemptId,
        leaseGeneration: spawned.identity.leaseGeneration,
      }
      const treeReady = await waitFor(() => host.jobProcessIds(cmd).length >= 3, 15000)
      const members = host.jobProcessIds(cmd)
      expect(treeReady).toBe(true)
      expect(members.length).toBeGreaterThanOrEqual(3)
      expect(members).toContain(spawned.identity.pid)
      for (const pid of members) expect(alive(pid)).toBe(true)

      const stop: StopWorkerCommand = { ...cmd, graceful: false }
      const stopped = await host.stopWorker(stop)
      expect(stopped.state).toBe('exited')

      const allDead = await waitFor(() => members.every(pid => !alive(pid)), 10000)
      expect(allDead).toBe(true)
      await host.dispose()
    },
  )

  it(
    'P2: stop/stale-lease/forged-id/dispose never touch an unrelated control process',
    { timeout: 45000 },
    async () => {
      const host = makeHost()
      // Control process lives OUTSIDE the WorkerHost (plain Node spawn, own process).
      const control = nodeSpawn(COMSPEC, ['/c', 'ping -n 60 127.0.0.1'], { stdio: 'ignore' })
      const controlPid = control.pid
      if (controlPid === undefined) throw new Error('control spawn failed')
      try {
        expect(alive(controlPid)).toBe(true)
        const spawned = await host.spawnWorker({
          workerId: brandString<WorkerId>('pending'),
          attemptId,
          leaseGeneration: brandNumber<LeaseGeneration>(0),
          taskId,
          commandLine: COMSPEC,
          args: ['/c', 'ping -n 60 127.0.0.1'],
          capabilities: ['force-terminate'],
        })
        const cmd: WorkerCommand = {
          workerId: spawned.workerId,
          attemptId,
          leaseGeneration: spawned.identity.leaseGeneration,
        }
        // Stale lease must be rejected and must not signal anything.
        expect(() => host.getStatus({ ...cmd, leaseGeneration: brandNumber<LeaseGeneration>(999) })).toThrow(StaleLeaseError)
        // Forged worker id must be rejected.
        await expect(host.stopWorker({
          workerId: brandString<WorkerId>('w-forged'),
          attemptId,
          leaseGeneration: cmd.leaseGeneration,
          graceful: false,
        })).rejects.toThrow(UnknownWorkerError)
        // Real stop of the owned worker.
        const stopped = await host.stopWorker({ ...cmd, graceful: false })
        expect(stopped.state).toBe('exited')
        expect(alive(controlPid)).toBe(true)
        expect(control.exitCode).toBeNull()
        // Dispose must not touch the control either.
        await host.dispose()
        expect(alive(controlPid)).toBe(true)
        expect(control.exitCode).toBeNull()
      } finally {
        control.kill()
      }
    },
  )
})
