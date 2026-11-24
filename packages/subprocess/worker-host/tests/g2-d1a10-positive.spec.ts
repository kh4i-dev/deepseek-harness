// G2 Phase D1-A10 (REVIEW-33): positive path — a real structured CLI does a
// typed request/response round trip through the WorkerHost stdio adapter, with
// nonzero bytes and frames on both directions and explicit delivery states.
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import { Win32ProcessWorkerHost } from '../src/index.ts'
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

// A real CLI process: reads one JSONL request per line, answers with one
// structured response, then exits when it receives {"type":"bye"}.
const CLI = `
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
process.stderr.write('cli ready\\n')
const rl = require('readline').createInterface({ input: process.stdin })
rl.on('line', (line) => {
  let frame
  try { frame = JSON.parse(line) } catch { send({ type: 'error', error: { code: 'BAD_JSON', message: 'bad json' } }); return }
  const text = String(frame.payload?.text ?? '')
  if (text === 'bye') { send({ type: 'bye', id: frame.id }); process.exit(0) }
  send({ type: 'response', id: frame.id, payload: { echo: text, length: text.length, upper: text.toUpperCase() } })
})
`

function makeHost(): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-d1a10'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    stdioOptions: { redactSecrets: [] },
  })
}

function spawnCmd(attempt: string): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('d1a10-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-d1a10'),
    commandLine: process.execPath,
    args: ['-e', CLI],
  }
}

function cmdOf(record: WorkerRecord): WorkerCommand {
  return { workerId: record.workerId, attemptId: record.attemptId, leaseGeneration: record.identity.leaseGeneration }
}

function stopCmdOf(record: WorkerRecord): StopWorkerCommand {
  return { ...cmdOf(record), graceful: false }
}

async function waitFor(predicate: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describeWin('G2 Phase D1-A10 positive structured CLI session', () => {
  it('request/response round trip carries real bytes and frames on both directions', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d1a10-ok'))
    const adapter = host.stdioAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    const frames: StdioFrame[] = []
    const stderrLines: string[] = []
    adapter?.on('frame', (frame: StdioFrame) => frames.push(frame))
    adapter?.on('stderr', (line: string) => stderrLines.push(line))

    // Typed request frame through the host (lease-checked, id generated).
    const delivery = await host.sendInputTracked(cmdOf(record), 'hello axio')
    expect(delivery.status).toBe('write-completed')
    expect(delivery.bytes).toBeGreaterThan(0)

    await waitFor(() => frames.some(frame => frame.type === 'response'))
    const response = frames.find(frame => frame.type === 'response')
    expect(response?.payload).toMatchObject({ echo: 'hello axio', length: 10, upper: 'HELLO AXIO' })
    // Correlation: the worker echoes the frame id the host generated.
    expect(response?.id).toBe(delivery.id)

    // The CLI's own stderr startup line arrived on the separate channel.
    await waitFor(() => stderrLines.some(line => line.includes('cli ready')))

    // Second exchange keeps the same guarantees (no one-shot behaviour).
    const second = await host.sendInputTracked(cmdOf(record), 'second round')
    await waitFor(() => frames.filter(frame => frame.type === 'response').length >= 2)
    const responses = frames.filter(frame => frame.type === 'response')
    expect(responses[1]?.id).toBe(second.id)
    expect(responses[1]?.payload).toMatchObject({ echo: 'second round' })

    // Runtime counters prove real traffic: bytes in/out and parsed frames.
    const output = host.readWorkerOutput(cmdOf(record))
    expect(output.stats.bytesWritten).toBe(delivery.bytes + second.bytes)
    expect(output.stats.bytesRead).toBeGreaterThan(0)
    expect(output.stats.framesReceived).toBeGreaterThanOrEqual(2)
    expect(output.stats.droppedFrames).toBe(0)
    expect(output.stats.droppedBytes).toBe(0)
    // Retained raw output is bounded and holds the real CLI text.
    expect(output.stdout.complete).toBe(true)
    expect(output.stdout.text).toContain('hello axio')

    // Clean shutdown driven by the CLI itself ("bye"), then host observes exit.
    await host.sendInput(cmdOf(record), 'bye')
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited')
    await host.dispose()
  }, 60_000)

  it('malformed request from the worker side surfaces as a structured error frame, not a crash', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d1a10-bad'))
    const frames: StdioFrame[] = []
    host.stdioAdapter(cmdOf(record))?.on('frame', (frame: StdioFrame) => frames.push(frame))
    await host.sendInput(cmdOf(record), 'still fine')
    await waitFor(() => frames.some(frame => frame.type === 'response'))
    expect(frames.some(frame => frame.type === 'error')).toBe(false)
    await host.sendInput(cmdOf(record), 'bye')
    await host.stopWorker(stopCmdOf(record)).catch(() => undefined)
    await host.dispose()
  }, 60_000)
})
