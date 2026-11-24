// G2 Phase D1.2 (REVIEW-32): explicit input delivery states with REAL piped
// workers — QUEUED, WRITE_COMPLETED, DELIVERY_UNKNOWN, REJECTED, PROCESS_EXITED.
// A successful pipe write is never reported as delivered.
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import {
  StdioDuplicateInput,
  StdioIoTimeout,
  StdioProcessExited,
  Win32ProcessWorkerHost,
  WorkerInputNotRunning,
} from '../src/index.ts'
import type {
  AttemptId,
  HostInstanceId,
  InputDelivery,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StopWorkerCommand,
  TaskId,
  WorkerCommand,
  WorkerId,
  WorkerRecord,
} from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')

const ECHO = `
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
const rl = require('readline').createInterface({ input: process.stdin })
rl.on('line', (line) => {
  let f
  try { f = JSON.parse(line) } catch { return }
  send({ type: 'response', id: f.id, payload: { echo: String(f.payload?.text ?? '') } })
})
`
// Never reads stdin: writes block in the OS pipe until CancelIoEx.
const HANG = 'setTimeout(() => process.exit(0), 20000)'

function makeHost(stdioOptions?: ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['stdioOptions']): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-d12'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    ...(stdioOptions !== undefined ? { stdioOptions } : {}),
  })
}

function spawnCmd(attempt: string, args: string[] = ['-e', ECHO]): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('d12-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-d12'),
    commandLine: process.execPath,
    args,
  }
}

function cmdOf(record: WorkerRecord): WorkerCommand {
  return { workerId: record.workerId, attemptId: record.attemptId, leaseGeneration: record.identity.leaseGeneration }
}

function stopCmdOf(record: WorkerRecord): StopWorkerCommand {
  return { ...cmdOf(record), graceful: false }
}

async function waitFor(predicate: () => boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describeWin('G2 Phase D1.2 input delivery states', () => {
  it('reports written-then-queued ordering and never claims delivery', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d12-ok'))
    const adapter = host.stdioAdapter(cmdOf(record))
    const events: string[] = []
    adapter?.on('input.accepted', () => events.push('queued'))
    adapter?.on('input.written', () => events.push('write-completed'))
    const delivery: InputDelivery = await host.sendInputTracked(cmdOf(record), 'echo hi')
    expect(delivery.status).toBe('write-completed')
    expect(delivery.bytes).toBeGreaterThan(0)
    expect(delivery.id).toMatch(/[0-9a-f-]{36}/)
    expect(events).toEqual(['queued', 'write-completed'])
    // The echo proves the worker APPLIED it, yet the status never said delivered.
    const frames: unknown[] = []
    adapter?.on('frame', (f: unknown) => frames.push(f))
    await waitFor(() => frames.length >= 1)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('rejects a duplicate frame id without a second write', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d12-dup'))
    const adapter = host.stdioAdapter(cmdOf(record))
    await adapter?.sendInput({ type: 'input', id: 'same-id', payload: { text: 'echo one' } })
    await expect(adapter?.sendInput({ type: 'input', id: 'same-id', payload: { text: 'echo two' } })).rejects.toBeInstanceOf(StdioDuplicateInput)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('rejects with PROCESS_EXITED once the worker is gone (zero bytes)', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d12-exited'))
    const adapter = host.stdioAdapter(cmdOf(record)) // hold it: the host drops it on exit
    await host.stopWorker(stopCmdOf(record))
    await expect(host.sendInputTracked(cmdOf(record), 'echo late')).rejects.toBeInstanceOf(WorkerInputNotRunning)
    // The adapter itself also refuses after close: distinct PROCESS_EXITED code.
    await expect(adapter?.sendInput({ type: 'input', payload: { text: 'x' } })).rejects.toBeInstanceOf(StdioProcessExited)
    await host.dispose()
  }, 60_000)

  it('in-flight write timeout reports DELIVERY_UNKNOWN, not written', async () => {
    const host = makeHost({ inputTimeoutMs: 400 })
    const record = await host.spawnWorker(spawnCmd('d12-unknown', ['-e', HANG]))
    const adapter = host.stdioAdapter(cmdOf(record))
    const unknown: unknown[] = []
    adapter?.on('input.delivery-unknown', (d: unknown) => unknown.push(d))
    const error = await host.sendInputTracked(cmdOf(record), `echo ${'x'.repeat(200 * 1024)}`).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(StdioIoTimeout)
    expect((error as StdioIoTimeout).sideEffect).toBe('unknown')
    await host.stopWorker(stopCmdOf(record)) // CancelIoEx settles the in-flight write
    await waitFor(() => unknown.length >= 1)
    await host.dispose()
  }, 60_000)
})
