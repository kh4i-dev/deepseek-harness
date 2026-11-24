// G2 Phase C (REVIEW-31): selective I/O telemetry & hybrid persistence.
// C2 bounded retained output (quota eviction counted, never silent; raw bytes
//    never in the journal) · C3 backpressure fault tests with real workers ·
// C4 adapter counters. Raw output stays out of the canonical journal.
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
  TaskId,
  WorkerCommand,
  WorkerId,
  WorkerRecord,
} from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')

// "flood N"    -> N stdout frames as fast as possible
// "big N"      -> one stdout line of N bytes (oversized vs small maxFrameBytes)
// "noeol"      -> one stderr line WITHOUT trailing newline, then exit 0
// "spam N"     -> N bytes of stdout payload across frames (retention pressure)
const CHILD = `
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
const rl = require('readline').createInterface({ input: process.stdin })
rl.on('line', (line) => {
  const f = JSON.parse(line)
  const text = String(f.payload?.text ?? '')
  if (text.startsWith('flood ')) { const n = Number(text.slice(6)); for (let i = 0; i < n; i++) send({ type: 'response', seq: i }) }
  else if (text.startsWith('big ')) { process.stdout.write('x'.repeat(Number(text.slice(4))) + '\\n') }
  else if (text.startsWith('spam ')) { const n = Number(text.slice(5)); for (let i = 0; i < n; i++) send({ type: 'response', seq: i, pad: 'y'.repeat(512) }) }
  else if (text === 'noeol') { process.stderr.write('trailing-no-newline-line'); process.exit(0) }
})
`

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-g2c-')), 'events.jsonl')
}

function makeHost(
  sink?: WorkerJournal,
  stdioOptions?: ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['stdioOptions'],
): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-g2c'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    ...(sink !== undefined ? { lifecycleSink: sink } : {}),
    ...(stdioOptions !== undefined ? { stdioOptions } : {}),
  })
}

function spawnCmd(attempt: string, args: string[] = ['-e', CHILD]): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('g2c-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-g2c'),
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

async function waitFor(predicate: () => boolean, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describeWin('G2 Phase C telemetry (real piped workers)', () => {
  it('C3: flood 5000 frames with a small queue cap — overflow event, dropped counter, worker stays controllable, journal has metadata only', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { maxBufferedFrames: 100 })
    const record = await host.spawnWorker(spawnCmd('c3-flood'))
    const overflows: Array<{ droppedFrames?: number }> = []
    host.stdioAdapter(cmdOf(record))?.on('output.overflow', (o: { droppedFrames?: number }) => overflows.push(o))
    await host.sendInput(cmdOf(record), 'flood 5000')
    await waitFor(() => overflows.length >= 1)
    await waitFor(() => host.readWorkerOutput(cmdOf(record)).stats.droppedFrames >= 1)
    const stats = host.readWorkerOutput(cmdOf(record)).stats
    expect(stats.framesReceived).toBeGreaterThanOrEqual(100)
    expect(stats.droppedFrames).toBeGreaterThan(0)
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.output.overflow'))
    const ev = journal.readWorkerEvents().find(e => e.type === 'worker.output.overflow')
    expect(Number(ev?.payload?.detail?.droppedFrames ?? 0)).toBeGreaterThan(0)
    expect(JSON.stringify(ev?.payload ?? {})).not.toContain('"seq"')
    // Worker is still controllable after overflow (stop path intact).
    await host.stopWorker(stopCmdOf(record))
    expect(host.getStatus(cmdOf(record)).state).toBe('exited')
    // Restart after overflow: a fresh attempt works normally.
    const record2 = await host.spawnWorker({ ...spawnCmd('c3-flood'), attemptId: brandString<AttemptId>('c3-flood-2'), leaseGeneration: brandNumber<LeaseGeneration>(2) })
    const frames2: unknown[] = []
    host.stdioAdapter(cmdOf(record2))?.on('frame', (f: unknown) => frames2.push(f))
    await host.sendInput(cmdOf(record2), 'flood 5')
    await waitFor(() => frames2.length >= 5)
    await host.stopWorker(stopCmdOf(record2))
    await host.dispose()
    journal.close()
  }, 90_000)

  it('C3: oversized stdout frame -> frame.invalid + dropped counter, no raw bytes in journal', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { maxFrameBytes: 1024 })
    const record = await host.spawnWorker(spawnCmd('c3-big'))
    await host.sendInput(cmdOf(record), 'big 5000')
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.frame.invalid'))
    const ev = journal.readWorkerEvents().find(e => e.type === 'worker.frame.invalid')
    expect(JSON.stringify(ev?.payload ?? {})).not.toContain('xxxx')
    expect(host.readWorkerOutput(cmdOf(record)).stats.droppedFrames).toBeGreaterThanOrEqual(1)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
    journal.close()
  }, 60_000)

  it('C3: stderr line without trailing newline is flushed at EOF (redacted)', async () => {
    const host = makeHost(undefined, { redactSecrets: ['hunter2'] })
    const record = await host.spawnWorker(spawnCmd('c3-noeol'))
    const lines: string[] = []
    host.stdioAdapter(cmdOf(record))?.on('stderr', (l: string) => lines.push(l))
    await host.sendInput(cmdOf(record), 'noeol')
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited')
    await waitFor(() => lines.some(l => l.includes('trailing-no-newline-line')))
    await host.dispose()
  }, 60_000)

  it('C2: retention quota evicts oldest bytes with counted gaps; raw output never enters the journal', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { maxRetainedOutputBytes: 64 * 1024 })
    const record = await host.spawnWorker(spawnCmd('c2-spam'))
    await host.sendInput(cmdOf(record), 'spam 400') // ~400 frames * ~560B ≈ 220KB > 64KB quota
    await waitFor(() => host.readWorkerOutput(cmdOf(record)).stats.framesReceived >= 400, 60_000)
    await waitFor(() => host.readWorkerOutput(cmdOf(record)).stdout.droppedBytes > 0, 60_000)
    const snap = host.readWorkerOutput(cmdOf(record)).stdout
    expect(snap.complete).toBe(false)
    expect(snap.retainedBytes).toBeLessThanOrEqual(64 * 1024 + 4096)
    expect(snap.droppedBytes).toBe(snap.totalBytes - snap.retainedBytes)
    expect(snap.text).not.toContain('"seq":0') // oldest frames evicted from the front
    expect(snap.text).toContain('"seq":399') // newest frame retained
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.output.overflow' && e.payload?.detail?.channel === 'stdout'))
    const ev = journal.readWorkerEvents().find(e => e.type === 'worker.output.overflow' && e.payload?.detail?.channel === 'stdout')
    expect(Number(ev?.payload?.detail?.droppedBytes ?? 0)).toBeGreaterThan(0)
    expect(JSON.stringify(ev?.payload ?? {})).not.toContain('"pad"') // no raw frame payload
    const stats = host.readWorkerOutput(cmdOf(record)).stats
    expect(stats.bytesWritten).toBeGreaterThan(0)
    expect(stats.bytesRead).toBeGreaterThanOrEqual(snap.totalBytes)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
    journal.close()
  }, 90_000)

  it('D1.1: retention cap is byte-accurate (retained ≤ quota exactly, dropped = total - retained)', async () => {
    const host = makeHost(undefined, { maxRetainedOutputBytes: 1000 })
    const record = await host.spawnWorker(spawnCmd('d11-byte'))
    await host.sendInput(cmdOf(record), 'spam 20') // ~20 frames * ~560B ≈ 11KB >> 1000B quota
    await waitFor(() => host.readWorkerOutput(cmdOf(record)).stats.framesReceived >= 20, 30_000)
    const snap = host.readWorkerOutput(cmdOf(record)).stdout
    expect(snap.retainedBytes).toBeLessThanOrEqual(1000)
    expect(snap.retainedBytes).toBe(1000) // byte-accurate: fills the quota exactly
    expect(snap.droppedBytes).toBe(snap.totalBytes - snap.retainedBytes)
    expect(snap.complete).toBe(false)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('D1.1: stderr line without newline is capped at the frame cap (bounded memory, counted loss)', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal, { maxFrameBytes: 512 })
    const record = await host.spawnWorker(spawnCmd('d11-stderr', ['-e', `
      const rl = require('readline').createInterface({ input: process.stdin })
      rl.on('line', (line) => {
        const f = JSON.parse(line)
        if (String(f.payload?.text ?? '') === 'spamline') {
          // one 100KB stderr line with NO newline
          process.stderr.write('z'.repeat(100 * 1024))
          setTimeout(() => process.exit(0), 200)
        }
      })
    `]))
    const lines: string[] = []
    host.stdioAdapter(cmdOf(record))?.on('stderr', (l: string) => lines.push(l))
    await host.sendInput(cmdOf(record), 'spamline')
    // Wait for BOTH chunks to be capped (the 100 KiB line arrives in >1 read).
    await waitFor(() => host.readWorkerOutput(cmdOf(record)).stats.droppedBytes >= 100 * 1024 - 2048, 30_000)
    const snap = host.readWorkerOutput(cmdOf(record)).stderr
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited', 30_000)
    expect(snap.droppedBytes).toBeGreaterThanOrEqual(100 * 1024 - 512)
    expect(lines.some(l => l.includes('truncated'))).toBe(true)
    expect(JSON.stringify(journal.readWorkerEvents().map(e => e.payload))).not.toContain('zzz')
    await host.dispose()
    journal.close()
  }, 60_000)

  it('C3: stop while telemetry is still arriving completes cleanly (no hang, no throw)', async () => {
    const host = makeHost(undefined, { maxBufferedFrames: 50 })
    const record = await host.spawnWorker(spawnCmd('c3-stopflush'))
    await host.sendInput(cmdOf(record), 'flood 20000')
    await new Promise(resolve => setTimeout(resolve, 150)) // telemetry mid-flight
    await host.stopWorker(stopCmdOf(record))
    expect(host.getStatus(cmdOf(record)).state).toBe('exited')
    await host.dispose()
  }, 60_000)
})
