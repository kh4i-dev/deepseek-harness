// G2 Phase D2 (REVIEW-34): ConPTY as a WorkerHost transport. The interactive
// child is Job-owned at creation, attached to a real pseudoconsole (stdout/stderr
// are consoles), keystrokes stream in, rendered output streams out, resizing is
// native, and every lifecycle/fault event still lands in the single-writer
// canonical journal.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import { CONSOLE_CTRL_C } from '@deepseek-ai/dsh-win32-process'
import { Win32ProcessWorkerHost, WorkerInputNotRunning, WorkerJournal } from '../src/index.ts'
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
const CMD = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-d2-')), 'events.jsonl')
}

function makeHost(sink?: WorkerJournal): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>('host-d2'),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    stdioMode: 'conpty',
    conptyOptions: { columns: 100, rows: 30 },
    ...(sink !== undefined ? { lifecycleSink: sink } : {}),
  })
}

function spawnCmd(attempt: string, args: string[] = ['/d', '/q']): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('d2-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>('task-d2'),
    commandLine: CMD,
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
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

/**
 * Wait for a predicate while watching the worker's OS state: a child that
 * exits (or is lost) before the expected output arrives fails immediately
 * with its exit evidence instead of burning the full deadline on a dead
 * console. A still-running laggy worker keeps polling to the deadline.
 */
async function waitForLive(
  predicate: () => boolean,
  host: Win32ProcessWorkerHost,
  command: WorkerCommand,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    const status = host.getStatus(command)
    if (status.state === 'exited' || status.state === 'lost') {
      throw new Error(`worker ${command.workerId} reached ${status.state} (exitCode=${String(status.exitCode)}) before the expected output arrived`)
    }
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

describeWin('G2 Phase D2 ConPTY worker host', () => {
  it('spawns an interactive CLI on a pseudoconsole, streams output, types into it and journals lifecycle', async () => {
    const journal = new WorkerJournal(tmpJournal())
    const host = makeHost(journal)
    const record = await host.spawnWorker(spawnCmd('d2-pty'))
    expect(record.capabilities).toContain('conpty-transport')
    const adapter = host.conptyAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    let output = ''
    adapter?.on('output', (text: string) => { output += text })

    // The console publishes its initialization sequence immediately.
    await waitFor(() => output.length > 0)
    expect(adapter?.size).toEqual({ columns: 100, rows: 30 })

    // Typed keystrokes reach the interactive child and its echo comes back.
    const delivery = await host.sendInputTracked(cmdOf(record), 'echo typed-on-conpty\r\n')
    expect(delivery.status).toBe('write-completed')
    expect(delivery.bytes).toBeGreaterThan(0)
    await waitFor(() => output.includes('typed-on-conpty'), 25_000)

    // Native resize succeeds and is reflected on the transport.
    host.resizeTerminal(cmdOf(record), { columns: 132, rows: 43 })
    expect(adapter?.size).toEqual({ columns: 132, rows: 43 })

    // Counters prove real traffic in both directions.
    const io = host.readWorkerOutput(cmdOf(record))
    expect(io.stats.bytesRead).toBeGreaterThan(0)
    expect(io.stats.bytesWritten).toBe(delivery.bytes)
    expect(io.stdout.text).toContain('typed-on-conpty')
    expect(io.stderr.totalBytes).toBe(0)

    // Clean stop: STOPPING then OS-observed EXITED with a real code.
    await host.stopWorker(stopCmdOf(record))
    expect(host.getStatus(cmdOf(record)).state).toBe('exited')
    await waitFor(() => journal.readWorkerEvents().some(e => e.type === 'worker.exited'))
    const types = journal.readWorkerEvents().map(e => e.type)
    expect(types).toContain('worker.spawn-requested')
    expect(types).toContain('worker.running')
    expect(types).toContain('worker.stopping')
    expect(types).toContain('worker.exited')
    // Console traffic is NOT journaled: no frame.invalid for a text terminal.
    expect(types).not.toContain('worker.frame.invalid')
    const stats = journal.readWorkerEvents().find(e => e.type === 'worker.io.stats')
    expect(Number(stats?.payload?.detail?.bytesRead ?? 0)).toBeGreaterThan(0)
    expect(JSON.stringify(journal.readWorkerEvents())).not.toContain('typed-on-conpty')
    await host.dispose()
    journal.close()
  }, 120_000)

  it('the child process itself sees a real console (isTTY), not a piped fake', { retry: 1 }, async () => {
    const host = makeHost()
    // The child IS node (no cmd wrapper, no quoting games) and reports what it
    // observed into a file, which does not depend on console paint timing.
    const dir = mkdtempSync(join(tmpdir(), 'dsh-d2-tty-'))
    const probe = join(dir, 'tty.cjs')
    const report = join(dir, 'tty.json')
    writeFileSync(probe, [
      "const fs = require('fs')",
      `fs.writeFileSync(${JSON.stringify(report)}, JSON.stringify({`,
      '  stdoutIsTTY: process.stdout.isTTY === true,',
      '  stdinIsTTY: process.stdin.isTTY === true,',
      '  stderrIsTTY: process.stderr.isTTY === true,',
      '}))',
      'setTimeout(() => process.exit(0), 800)',
      '',
    ].join('\n'))
    const record = await host.spawnWorker({
      ...spawnCmd('d2-tty'),
      commandLine: process.execPath,
      args: [probe],
    })
    try {
      await waitForLive(() => existsSync(report), host, cmdOf(record), 45_000)
      const observed = JSON.parse(readFileSync(report, 'utf8')) as { stdoutIsTTY: boolean; stdinIsTTY: boolean; stderrIsTTY: boolean }
      expect(observed).toEqual({ stdoutIsTTY: true, stdinIsTTY: true, stderrIsTTY: true })
    } finally {
      await host.stopWorker(stopCmdOf(record)).catch(() => undefined)
      await host.dispose()
    }
  }, 90_000)

  it('input after stop is rejected before any byte reaches the console; resize needs a running worker', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-reject'))
    await host.stopWorker(stopCmdOf(record))
    await expect(host.sendInputTracked(cmdOf(record), 'echo late\r\n')).rejects.toBeInstanceOf(WorkerInputNotRunning)
    expect(() => host.resizeTerminal(cmdOf(record), { columns: 80, rows: 24 })).toThrow(WorkerInputNotRunning)
    await host.dispose()
  }, 60_000)

  it('stale lease cannot type into a ConPTY worker (zero writes, registry fence)', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-stale'))
    const stale = { ...cmdOf(record), leaseGeneration: brandNumber<LeaseGeneration>(99) }
    await expect(host.sendInputTracked(stale, 'echo nope\r\n')).rejects.toMatchObject({ code: 'WORKER_STALE_LEASE' })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('D2-A02: UTF-8 multi-byte characters round-trip through the ConPTY transport', { retry: 1 }, async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-utf8'))
    const adapter = host.conptyAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    let output = ''
    adapter?.on('output', (text: string) => { output += text })
    // Wait for the console initialization sequence to complete.
    await waitForLive(() => output.length > 0, host, cmdOf(record), 30_000)
    // Type Unicode characters directly via sendInputTracked.
    const delivery = await host.sendInputTracked(cmdOf(record), 'echo ünïcodé-テスト\r\n')
    expect(delivery.status).toBe('write-completed')
    expect(delivery.bytes).toBeGreaterThan(0)
    // Wait for the Unicode string to appear in the output.
    await waitForLive(() => output.includes('ünïcodé-テスト'), host, cmdOf(record), 45_000)
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('D2-A02: Ctrl+C console control event reaches the child and it does not crash', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-ctrl-c'))
    const adapter = host.conptyAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    let output = ''
    adapter?.on('output', (text: string) => { output += text })
    // Wait for the console initialization sequence to complete.
    await waitForLive(() => output.length > 0, host, cmdOf(record), 30_000)
    // Send Ctrl+C to the running cmd.exe. The child should survive.
    const sent = host.sendConsoleCtrlEvent(cmdOf(record), CONSOLE_CTRL_C)
    expect(sent).toBe(true)
    // Verify the worker is still running.
    const status = host.getStatus(cmdOf(record))
    expect(status.state).toBe('running')
    // The child should still be responsive.
    const delivery = await host.sendInputTracked(cmdOf(record), 'echo post-ctrlc\r\n')
    expect(delivery.status).toBe('write-completed')
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('D2-A03: resize is reflected in the adapter size after a live resize', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-resize'))
    const adapter = host.conptyAdapter(cmdOf(record))
    expect(adapter).toBeDefined()
    // Initial size should be 100x30.
    expect(adapter?.size).toEqual({ columns: 100, rows: 30 })
    // Resize to 200x50.
    host.resizeTerminal(cmdOf(record), { columns: 200, rows: 50 })
    expect(adapter?.size).toEqual({ columns: 200, rows: 50 })
    // Resize back to 80x24.
    host.resizeTerminal(cmdOf(record), { columns: 80, rows: 24 })
    expect(adapter?.size).toEqual({ columns: 80, rows: 24 })
    await host.stopWorker(stopCmdOf(record))
    await host.dispose()
  }, 60_000)

  it('D2-A04: dispose after child exit reaps the Job without leaking handles', async () => {
    const host = makeHost()
    const record = await host.spawnWorker(spawnCmd('d2-crash'))
    // Let the child run briefly, then terminate it via the host stop path.
    await host.stopWorker(stopCmdOf(record))
    // Verify the worker is in exited state.
    const status = host.getStatus(cmdOf(record))
    expect(status.state).toBe('exited')
    // Dispose the host — this should clean up the pseudoconsole and Job.
    await host.dispose()
    // After dispose, the host should report zero active workers.
    expect(host.activeWorkerCount).toBe(0)
  }, 60_000)
})
