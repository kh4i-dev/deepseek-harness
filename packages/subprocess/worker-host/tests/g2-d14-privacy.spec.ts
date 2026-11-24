// G2 Phase D1.4 (REVIEW-32): privacy and redaction negative tests with real
// piped workers. Secrets must never reach the canonical journal, telemetry, or
// diagnostics — including across chunk splits and without newlines.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import { Win32ProcessWorkerHost, WorkerJournal } from '../src/index.ts'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StopWorkerCommand,
  StdioFrame,
  TaskId,
  WorkerCommand,
  WorkerId,
  WorkerRecord,
} from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')

const SECRET = 'AXIO_D14_SECRET_VALUE'
const CRED = 'sk-live-D14CREDENTIAL0000000000'

// "split"   -> stderr writes the secret split across two chunks, then a
//              multibyte char split across chunks, then a newline.
// "nonl"    -> stderr writes the secret with NO newline and exits.
// "credout" -> stdout carries a credential fixture inside a valid frame.
const CHILD = `
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
const rl = require('readline').createInterface({ input: process.stdin })
rl.on('line', (line) => {
  let f
  try { f = JSON.parse(line) } catch { return }
  const text = String(f.payload?.text ?? '')
  if (text === 'split') {
    const secret = '${SECRET}'
    const buf = Buffer.from('lead ' + secret + ' héllo→ tail\\n', 'utf8')
    process.stderr.write(buf.subarray(0, 4 + 6))            // splits the secret
    setTimeout(() => process.stderr.write(buf.subarray(4 + 6)), 100)
    send({ type: 'ack', id: f.id })
  } else if (text === 'nonl') {
    process.stderr.write('no-newline ' + '${CRED}')
    setTimeout(() => process.exit(0), 150)
  } else if (text === 'big') {
    // A single unterminated stdout line far beyond the frame cap.
    process.stdout.write('a'.repeat(50000))
    setTimeout(() => process.exit(0), 200)
  } else if (text === 'credout') {
    send({ type: 'response', id: f.id, payload: { token: '${CRED}', note: 'fixture' } })
  }
})
`

type Sink = ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['lifecycleSink']

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-d14-')), 'events.jsonl')
}

function makeHost(sink?: Sink, stdioOptions?: ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['stdioOptions']): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-d14'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    ...(sink !== undefined ? { lifecycleSink: sink } : {}),
    ...(stdioOptions !== undefined ? { stdioOptions } : {}),
  })
}

function spawnCmd(attempt: string, args: string[] = ['-e', CHILD]): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('d14-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-d14'),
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

async function waitFor(predicate: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describeWin('G2 Phase D1.4 privacy & redaction', () => {
  it('redacts a secret split across chunks and keeps multibyte text intact', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { redactSecrets: [SECRET] })
    const record = await host.spawnWorker(spawnCmd('d14-split'))
    const lines: string[] = []
    host.stdioAdapter(cmdOf(record))?.on('stderr', (l: string) => lines.push(l))
    await host.sendInput(cmdOf(record), 'split')
    await waitFor(() => lines.length >= 1)
    expect(lines[0]).not.toContain(SECRET)
    expect(lines[0]).toContain('[redacted]')
    expect(lines[0]).toContain('héllo→')
    expect(lines[0]).not.toContain('\uFFFD')
    // No secret anywhere in the canonical journal (payloads or event ids).
    await host.stopWorker(stopCmdOf(record))
    expect(JSON.stringify(journal.readWorkerEvents())).not.toContain(SECRET)
    await host.dispose()
    journal.close()
  }, 60_000)

  it('redacts a secret in an unterminated stderr line at EOF', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { redactSecrets: [CRED] })
    const record = await host.spawnWorker(spawnCmd('d14-nonl'))
    const lines: string[] = []
    host.stdioAdapter(cmdOf(record))?.on('stderr', (l: string) => lines.push(l))
    await host.sendInput(cmdOf(record), 'nonl')
    await waitFor(() => lines.some(l => l.includes('no-newline')))
    expect(lines.join('\n')).not.toContain(CRED)
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited')
    expect(JSON.stringify(journal.readWorkerEvents())).not.toContain(CRED)
    await host.dispose()
    journal.close()
  }, 60_000)

  it('stdout credential fixtures reach the frame consumer but never the journal', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal)
    const record = await host.spawnWorker(spawnCmd('d14-credout'))
    const frames: StdioFrame[] = []
    host.stdioAdapter(cmdOf(record))?.on('frame', (f: StdioFrame) => frames.push(f))
    await host.sendInput(cmdOf(record), 'credout')
    await waitFor(() => frames.length >= 1)
    // The frame consumer (in-process) sees it; the journal must not.
    expect(JSON.stringify(frames)).toContain(CRED)
    await host.stopWorker(stopCmdOf(record))
    expect(JSON.stringify(journal.readWorkerEvents())).not.toContain(CRED)
    // Retained raw output is bounded and in-memory only, never journaled.
    expect(JSON.stringify(journal.readWorkerEvents())).not.toContain('fixture')
    await host.dispose()
    journal.close()
  }, 60_000)

  it('line length is bounded: a huge unterminated stdout line is rejected, not buffered forever', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { maxFrameBytes: 2048 })
    const record = await host.spawnWorker(spawnCmd('d14-long'))
    // Wait until the adapter is live before the child floods (no racy startup).
    await waitFor(() => host.stdioAdapter(cmdOf(record)) !== undefined)
    await host.sendInput(cmdOf(record), 'big')
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.frame.invalid'), 30_000)
    const events = JSON.stringify(journal.readWorkerEvents())
    expect(events).not.toContain('aaaa')
    expect(host.readWorkerOutput(cmdOf(record)).stats.droppedFrames).toBeGreaterThanOrEqual(1)
    await host.dispose()
    journal.close()
  }, 60_000)
})
