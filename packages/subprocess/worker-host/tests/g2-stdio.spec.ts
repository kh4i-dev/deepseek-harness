// G2 structured stdio: real Windows subprocess (node JSONL echo protocol)
// spawned through the atomic Job + piped stdio path.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import {
  StaleLeaseError,
  Win32ProcessWorkerHost,
  WorkerJournal,
  WorkerLifecycleSinkRequired,
} from '../src/index.ts'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StdioFrame,
  StopWorkerCommand,
  TaskId,
  WorkerCommand,
  WorkerId,
  WorkerRecord,
} from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')

// Child protocol: one JSONL frame per stdin line.
//  {"type":"input","id":...,"payload":{"text":"echo X"}} -> {"type":"response","id":...,"payload":{"echo":"X"}}
//  text "partial"   -> response frame written in two chunks with a gap
//  text "invalid"   -> writes a non-JSON line
//  text "flood N"   -> writes N response frames
//  text "crash"     -> writes half a frame then exits with code 3
const CHILD = `
const rl = require('readline').createInterface({ input: process.stdin })
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
rl.on('line', (line) => {
  let f
  try { f = JSON.parse(line) } catch { return }
  const text = String(f.payload?.text ?? '')
  if (text.startsWith('echo ')) send({ type: 'response', id: f.id, payload: { echo: text.slice(5) } })
  else if (text === 'partial') {
    const full = JSON.stringify({ type: 'response', id: f.id, payload: { echo: 'split' } }) + '\\n'
    process.stdout.write(full.slice(0, 10))
    setTimeout(() => process.stdout.write(full.slice(10)), 150)
  } else if (text === 'invalid') {
    process.stdout.write('this is not json\\n')
  } else if (text.startsWith('flood ')) {
    const n = Number(text.slice(6))
    for (let i = 0; i < n; i++) send({ type: 'response', id: f.id, payload: { index: i } })
  } else if (text === 'crash') {
    process.stdout.write('{"type":"response","id":"' + f.id + '","paylo')
    process.exit(3)
  }
})
`

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-g2-')), 'events.jsonl')
}

function makeHost(sink?: WorkerJournal, stdioOptions?: ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['stdioOptions']): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-g2'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    ...(sink !== undefined ? { lifecycleSink: sink } : {}),
    ...(stdioOptions !== undefined ? { stdioOptions } : {}),
  })
}

function spawnCmd(attempt: string): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('g2-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-g2'),
    commandLine: process.execPath,
    args: ['-e', CHILD],
  }
}

function cmdOf(record: WorkerRecord): WorkerCommand {
  return {
    workerId: record.workerId,
    attemptId: record.attemptId,
    leaseGeneration: record.identity.leaseGeneration,
  }
}

function stopCmdOf(record: WorkerRecord): StopWorkerCommand {
  return { ...cmdOf(record), graceful: false }
}

function collectFrames(record: WorkerRecord, host: Win32ProcessWorkerHost): StdioFrame[] {
  const frames: StdioFrame[] = []
  host.stdioAdapter(cmdOf(record))?.on('frame', (frame: StdioFrame) => frames.push(frame))
  return frames
}

async function waitFor(predicate: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describeWin('G2 structured stdio (real piped worker)', () => {
  it('A01/A02/A03: spawn real CLI, lease-checked sendInput, framed response', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('a1'))
    expect(record.capabilities).toContain('structured-stdio')
    const frames = collectFrames(record, host)
    await host.sendInput(cmdOf(record), 'echo hello-g2')
    await waitFor(() => frames.some(f => f.type === 'response'))
    const response = frames.find(f => f.type === 'response')
    expect(response?.payload).toEqual({ echo: 'hello-g2' })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('A04: partial frame across chunk boundaries is assembled', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('a4'))
    const frames = collectFrames(record, host)
    await host.sendInput(cmdOf(record), 'partial')
    await waitFor(() => frames.some(f => f.type === 'response'))
    expect(frames.find(f => f.type === 'response')?.payload).toEqual({ echo: 'split' })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('A05: invalid JSON on stdout yields a structured error frame', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('a5'))
    const frames = collectFrames(record, host)
    await host.sendInput(cmdOf(record), 'invalid')
    await waitFor(() => frames.some(f => f.type === 'error'))
    expect(frames.find(f => f.type === 'error')?.error?.code).toBe('STDIO_FRAME_INVALID')
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('A08: stale lease is rejected with ZERO writes to the worker', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('a8'))
    const frames = collectFrames(record, host)
    const stale: WorkerCommand = {
      workerId: record.workerId,
      attemptId: record.attemptId,
      leaseGeneration: brandNumber<LeaseGeneration>(record.identity.leaseGeneration + 99),
    }
    await expect(host.sendInput(stale, 'echo should-not-arrive')).rejects.toThrow(StaleLeaseError)
    // The only response that can ever arrive is from a valid-lease write; none was sent.
    await host.sendInput(cmdOf(record), 'echo count-check')
    await waitFor(() => frames.some(f => f.type === 'response'))
    const responses = frames.filter(f => f.type === 'response')
    expect(responses).toHaveLength(1)
    expect(responses[0]?.payload).toEqual({ echo: 'count-check' })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('A06: high-volume output stays bounded (backpressure + overflow, no OOM)', async () => {
    const host = makeHost(undefined, { maxBufferedFrames: 16 })
    const record = await host.spawnWorker(spawnCmd('a6'))
    const adapter = host.stdioAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    const frames = collectFrames(record, host)
    let overflows = 0
    adapter?.on('overflow', () => { overflows += 1 })
    await host.sendInput(cmdOf(record), 'flood 5000')
    await waitFor(() => overflows > 0, 15_000)
    // Bounded: the listener saw at most the cap plus in-flight frames.
    expect(frames.length).toBeLessThanOrEqual(64)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('A07: stopWorker closes streams safely; input after stop rejects', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('a7'))
    await host.sendInput(cmdOf(record), 'echo before-stop')
    const stopped = await host.stopWorker(stopCmdOf(record))
    expect(stopped.state).toBe('exited')
    await expect(host.sendInput(cmdOf(record), 'echo after-stop')).rejects.toThrow()
    await host.dispose()
  }, 60_000)

  it('A09: crash mid-frame -> OS exit code propagates to status and journal', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal)
    const record = await host.spawnWorker(spawnCmd('a9'))
    await host.sendInput(cmdOf(record), 'crash')
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited')
    const status = host.getStatus(cmdOf(record))
    expect(status.state).toBe('exited')
    expect(status.exitCode).toBe(3)
    await host.dispose()
    const types = journal.readWorkerEvents().map(e => e.type)
    expect(types).toContain('worker.exited')
    const exited = journal.readWorkerEvents().find(e => e.type === 'worker.exited')
    expect(exited?.payload.exitCode).toBe(3)
    journal.close()
  }, 60_000)

  it('A13: inherit-mode worker still rejects sendInput (no regression)', async () => {
    const host = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-inherit'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
    })
    const record = await host.spawnWorker({
      ...spawnCmd('a13'),
      args: [process.execPath, '-e', 'setTimeout(() => {}, 5000)'],
    })
    await expect(host.sendInput(cmdOf(record), 'x')).rejects.toMatchObject({ code: 'WORKER_INPUT_UNSUPPORTED' })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('fail-closed still guards piped spawn without sink when required', async () => {
    const host = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-fc'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
      stdioMode: 'pipe',
      requireLifecycleSink: true,
    })
    await expect(host.spawnWorker(spawnCmd('fc'))).rejects.toThrow(WorkerLifecycleSinkRequired)
    expect(host.activeWorkerCount).toBe(0)
    await host.dispose()
  }, 60_000)
})
