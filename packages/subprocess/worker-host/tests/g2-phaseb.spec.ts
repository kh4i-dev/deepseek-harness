// G2 Phase B (REVIEW-30): native I/O fault-injection hardening.
// B3 write-queue ownership (serialized writes, honest timeout, duplicate id,
//    zero writes unless running) · B4 chunk-boundary-safe redaction ·
// B5 canonical fault events through the single-writer sink.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import {
  StdioDuplicateInput,
  StdioIoTimeout,
  Win32ProcessWorkerHost,
  WorkerInputNotRunning,
  WorkerJournal,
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

// Echo child: one JSONL response per stdin line.
//  "invalid"  -> non-JSON line on stdout
//  "crash"    -> half a frame then exit 3
//  "secret"   -> stderr line with a secret + multibyte char, written in two
//                chunks that split BOTH the secret and the multibyte char
const ECHO_CHILD = `
const rl = require('readline').createInterface({ input: process.stdin })
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
rl.on('line', (line) => {
  let f
  try { f = JSON.parse(line) } catch { return }
  const text = String(f.payload?.text ?? '')
  if (text.startsWith('echo ')) send({ type: 'response', id: f.id, payload: { echo: text.slice(5) } })
  else if (text === 'invalid') process.stdout.write('this is not json\\n')
  else if (text === 'crash') { process.stdout.write('{"type":"response","paylo'); process.exit(3) }
  else if (text === 'secret') {
    const secret = 'AXIO_TEST_SECRET_123'
    const buf = Buffer.from('aa' + secret + ' héllo→ end\\n', 'utf8')
    const cut = 2 + 5 // splits the secret AND sits before the multibyte chars
    process.stderr.write(buf.subarray(0, cut))
    setTimeout(() => process.stderr.write(buf.subarray(cut)), 120)
  }
})
`
// Never reads stdin: a >64KiB write blocks in the OS pipe buffer.
const HANG_CHILD = 'setTimeout(() => process.exit(0), 20000)'

const SECRET = 'AXIO_TEST_SECRET_123'

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-g2b-')), 'events.jsonl')
}

function makeHost(sink?: WorkerJournal, stdioOptions?: ConstructorParameters<typeof Win32ProcessWorkerHost>[0]['stdioOptions']): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-g2b'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'pipe',
    ...(sink !== undefined ? { lifecycleSink: sink } : {}),
    ...(stdioOptions !== undefined ? { stdioOptions } : {}),
  })
}

function spawnCmd(attempt: string, args: string[] = ['-e', ECHO_CHILD]): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('g2b-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-g2b'),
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

describeWin('G2 Phase B fault-injection (real piped workers)', () => {
  it('B3: concurrent sendInput calls are serialized — every response arrives in send order', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('b3-serial'))
    const frames: StdioFrame[] = []
    host.stdioAdapter(cmdOf(record))?.on('frame', (f: StdioFrame) => frames.push(f))
    const n = 25
    await Promise.all(Array.from({ length: n }, (_, i) => host.sendInput(cmdOf(record), `echo n${i}`)))
    await waitFor(() => frames.filter(f => f.type === 'response').length >= n, 20_000)
    const echoes = frames.filter(f => f.type === 'response').map(f => String((f.payload as { echo?: string })?.echo))
    expect(echoes).toEqual(Array.from({ length: n }, (_, i) => `n${i}`))
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('B3: duplicate input frame id is rejected with zero additional writes', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('b3-dup'))
    const adapter = host.stdioAdapter(cmdOf(record))
    const frames: StdioFrame[] = []
    adapter?.on('frame', (f: StdioFrame) => frames.push(f))
    await adapter?.sendInput({ type: 'input', id: 'dup-1', payload: { text: 'echo dup' } })
    await expect(adapter?.sendInput({ type: 'input', id: 'dup-1', payload: { text: 'echo dup' } })).rejects.toThrow(StdioDuplicateInput)
    await waitFor(() => frames.some(f => f.type === 'response'))
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(frames.filter(f => f.type === 'response')).toHaveLength(1)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('B3: in-flight write timeout rejects honestly with sideEffect unknown and emits worker.io.timeout', async () => {
    const host = makeHost(undefined, { inputTimeoutMs: 400 })
    const record = await host.spawnWorker(spawnCmd('b3-t1', ['-e', HANG_CHILD]))
    const adapter = host.stdioAdapter(cmdOf(record))
    const timeouts: Array<{ sideEffect: string }> = []
    adapter?.on('io.timeout', (t: { sideEffect: string }) => timeouts.push(t))
    // 200 KiB into a pipe whose reader never reads: WriteFile blocks in-flight.
    const big = `echo ${'x'.repeat(200 * 1024)}`
    const error = await host.sendInput(cmdOf(record), big).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(StdioIoTimeout)
    expect((error as StdioIoTimeout).sideEffect).toBe('unknown')
    await host.stopWorker(stopCmdOf(record)) // CancelIoEx unblocks the in-flight write
    await waitFor(() => timeouts.some(t => t.sideEffect === 'unknown'))
    await host.dispose()
  }, 60_000)

  it('B3: queued write timeout reports sideEffect not-written (zero bytes)', async () => {
    const host = makeHost(undefined, { inputTimeoutMs: 300 })
    const record = await host.spawnWorker(spawnCmd('b3-t2', ['-e', HANG_CHILD]))
    const adapter = host.stdioAdapter(cmdOf(record))
    const timeouts: Array<{ sideEffect: string }> = []
    adapter?.on('io.timeout', (t: { sideEffect: string }) => timeouts.push(t))
    const big = `echo ${'x'.repeat(200 * 1024)}`
    const first = host.sendInput(cmdOf(record), big).catch((e: unknown) => e) // occupies the pipe
    const secondError = await host.sendInput(cmdOf(record), 'echo small').catch((e: unknown) => e)
    expect(secondError).toBeInstanceOf(StdioIoTimeout)
    expect((secondError as StdioIoTimeout).sideEffect).toBe('not-written')
    await waitFor(() => timeouts.some(t => t.sideEffect === 'not-written'))
    await first
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('B3: sendInput after stop rejects WORKER_INPUT_NOT_RUNNING (no write to a dead process)', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('b3-nr'))
    await host.stopWorker(stopCmdOf(record))
    await expect(host.sendInput(cmdOf(record), 'echo late')).rejects.toMatchObject({ code: 'WORKER_INPUT_NOT_RUNNING' })
    await expect(host.sendInput(cmdOf(record), 'echo late')).rejects.toBeInstanceOf(WorkerInputNotRunning)
    await host.dispose()
  }, 60_000)

  it('B4: secret redaction survives chunk boundaries; multibyte UTF-8 is not corrupted', async () => {
    const host = makeHost(undefined, { redactSecrets: [SECRET] })
    const record = await host.spawnWorker(spawnCmd('b4'))
    const lines: string[] = []
    host.stdioAdapter(cmdOf(record))?.on('stderr', (l: string) => lines.push(l))
    await host.sendInput(cmdOf(record), 'secret')
    await waitFor(() => lines.length >= 1)
    const line = lines[0]
    expect(line).not.toContain(SECRET)
    expect(line).toContain('[redacted]')
    expect(line).toContain('héllo→') // multibyte split across chunks reassembled intact
    expect(line).not.toContain('�')
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('B5: fault events reach the canonical journal via the single writer — metadata only, no raw bytes', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal)
    const record = await host.spawnWorker(spawnCmd('b5'))
    await host.sendInput(cmdOf(record), 'invalid')
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'running' && journal.readWorkerEvents().some(e => e.type === 'worker.frame.invalid'))
    const invalid = journal.readWorkerEvents().find(e => e.type === 'worker.frame.invalid')
    expect(String(invalid?.payload?.detail?.code ?? '')).toBe('STDIO_FRAME_INVALID')
    expect(JSON.stringify(invalid?.payload ?? {})).not.toContain('this is not json')
    // Crash mid-frame: stdout EOF + OS exit both journalled.
    await host.sendInput(cmdOf(record), 'crash')
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.io.eof'))
    await waitFor(() => host.getStatus(cmdOf(record)).state === 'exited')
    const types = journal.readWorkerEvents().map(e => e.type)
    expect(types).toContain('worker.io.eof')
    expect(types).toContain('worker.exited')
    await host.dispose()
    journal.close()
  }, 60_000)
})
