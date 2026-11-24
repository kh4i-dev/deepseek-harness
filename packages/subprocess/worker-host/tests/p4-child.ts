// P4 helper: a real host process that spawns one worker, persists its record,
// then idles until the parent kills it (simulating a forced host crash).
// Usage: node --import tsx/esm p4-child.ts <stateFile>
import fs from 'node:fs'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { Win32ProcessWorkerHost } from '../src/win32-host.ts'
import type { HostInstanceId, RuntimeAdapterId, WorkerId, AttemptId, TaskId, LeaseGeneration } from '../src/types.ts'

const stateFile = process.argv[2]
if (stateFile === undefined) throw new Error('stateFile required')
const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

const host = new Win32ProcessWorkerHost({
  hostInstanceId: brandString<HostInstanceId>('p4-child-host'),
  runtimeAdapterId: brandString<RuntimeAdapterId>('win32-adapter'),
  cwd: process.cwd(),
  env: { ...process.env } as Record<string, string>,
})
const spawned = await host.spawnWorker({
  workerId: brandString<WorkerId>('pending'),
  attemptId: brandString<AttemptId>('a-p4'),
  leaseGeneration: brandNumber<LeaseGeneration>(0),
  taskId: brandString<TaskId>('t-p4'),
  commandLine: COMSPEC,
  args: ['/c', 'ping -n 300 127.0.0.1'],
  capabilities: ['force-terminate'],
})
fs.writeFileSync(stateFile, JSON.stringify({
  record: { ...spawned, identity: { ...spawned.identity, processCreationTime: spawned.identity.processCreationTime.toString() } },
}))
process.stdout.write(`P4CHILD READY pid=${process.pid} workerPid=${spawned.identity.pid}\n`)
if (process.env.P4_CRASH_FAST === '1') {
  // Crash immediately after spawn (no dispose): with creation-time Job assignment
  // the kill-on-close Job must still reap the worker when this process dies.
  process.exit(1)
}
setInterval(() => {}, 10000)
