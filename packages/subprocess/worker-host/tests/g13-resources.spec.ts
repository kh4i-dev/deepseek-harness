// G1.3 P3: handle/resource lifecycle over >=100 real spawn/stop cycles.
// Measures GetProcessHandleCount of the host process: baseline, per-10-cycle
// samples, peak, final. Mixes success and failure paths. Native win32 only.
import koffi from 'koffi'
import { describe, expect, it } from 'vitest'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { Win32ProcessWorkerHost } from '../src/win32-host.ts'
import type { WorkerCommand, HostInstanceId, RuntimeAdapterId, AttemptId, TaskId, WorkerId, LeaseGeneration } from '../src/types.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')
const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

const kernel32 = koffi.load('kernel32.dll')
const GetCurrentProcess = kernel32.func('void* GetCurrentProcess()')
const GetProcessHandleCount = kernel32.func('int GetProcessHandleCount(void*, uint32*)')
const handleOut = koffi.alloc('uint32', 1)
function hostHandleCount(): number {
  if (GetProcessHandleCount(GetCurrentProcess(), handleOut) === 0) throw new Error('GetProcessHandleCount failed')
  return koffi.decode(handleOut, 'uint32') as number
}

const CYCLES = 100

describeWin('G1.3 P3 resource lifecycle (100 real cycles)', () => {
  it(
    'handle count and active worker count stay flat across 100 spawn/stop cycles',
    { timeout: 120000 },
    async () => {
      const host = new Win32ProcessWorkerHost({
        hostInstanceId: brandString<HostInstanceId>('p3-host'),
        runtimeAdapterId: brandString<RuntimeAdapterId>('win32-adapter'),
        cwd: process.cwd(),
        env: { ...process.env } as Record<string, string>,
      })
      // Warmup: one-time costs (koffi lib load, JIT, caches) must not count as leak.
      for (let i = 0; i < 20; i += 1) {
        const w = await host.spawnWorker({
          workerId: brandString<WorkerId>('pending'),
          attemptId: brandString<AttemptId>(`warm-${i}`),
          leaseGeneration: brandNumber<LeaseGeneration>(0),
          taskId: brandString<TaskId>(`warm-${i}`),
          commandLine: COMSPEC,
          args: ['/c', 'exit', '0'],
          capabilities: ['force-terminate'],
        })
        await host.stopWorker({
          workerId: w.workerId,
          attemptId: w.attemptId,
          leaseGeneration: w.identity.leaseGeneration,
          graceful: false,
        })
        host.pruneTerminal()
      }
      const baseline = hostHandleCount()
      const rssBaseline = process.memoryUsage().rss
      const samples: number[] = [baseline]
      let peak = baseline
      let failures = 0
      for (let i = 0; i < CYCLES; i += 1) {
        if (i % 10 === 9) {
          await host.spawnWorker({
            workerId: brandString<WorkerId>('pending'),
            attemptId: brandString<AttemptId>(`a-${i}`),
            leaseGeneration: brandNumber<LeaseGeneration>(0),
            taskId: brandString<TaskId>(`t-${i}`),
            commandLine: 'C:\\no-such-axioren-worker\\missing.exe',
            args: [],
          }).then(
            () => { throw new Error('expected spawn failure') },
            () => { failures += 1 },
          )
          continue
        }
        const spawned = await host.spawnWorker({
          workerId: brandString<WorkerId>('pending'),
          attemptId: brandString<AttemptId>(`a-${i}`),
          leaseGeneration: brandNumber<LeaseGeneration>(0),
          taskId: brandString<TaskId>(`t-${i}`),
          commandLine: COMSPEC,
          args: ['/c', 'exit', '0'],
          capabilities: ['force-terminate'],
        })
        const cmd: WorkerCommand = {
          workerId: spawned.workerId,
          attemptId: spawned.attemptId,
          leaseGeneration: spawned.identity.leaseGeneration,
        }
        await host.stopWorker({ ...cmd, graceful: false })
        host.pruneTerminal()
        const h = hostHandleCount()
        peak = Math.max(peak, h)
        if (i % 10 === 0) samples.push(h)
        expect(host.activeWorkerCount).toBe(0)
      }
      const final = hostHandleCount()
      const rssFinal = process.memoryUsage().rss
      const report = {
        cycles: CYCLES,
        failureCycles: failures,
        handleBaseline: baseline,
        handleFinal: final,
        handlePeak: peak,
        handleDelta: final - baseline,
        samples,
        rssDeltaMB: Math.round((rssFinal - rssBaseline) / 1048576),
        activeWorkersFinal: host.activeWorkerCount,
      }
      console.log('P3-REPORT', JSON.stringify(report))
      expect(failures).toBe(10)
      expect(host.activeWorkerCount).toBe(0)
      // No unbounded growth: after the warmup plateau the samples must be flat
      // (a per-cycle leak would grow linearly; a plateau proves steady state).
      const tail = samples.slice(2)
      expect(Math.max(...tail) - Math.min(...tail)).toBeLessThanOrEqual(4)
      expect(final).toBeLessThanOrEqual(peak)
      expect(final - baseline).toBeLessThanOrEqual(32)
      await host.dispose()
    },
  )
})
