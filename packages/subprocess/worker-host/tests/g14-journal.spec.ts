// G1.4 canonical journal integration: real JSONL journal (owner-side WorkerJournal
// used as the injected sink) + real worker processes.
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import { describe, expect, it } from 'vitest'
import {
  WORKER_JOURNAL_SCHEMA_VERSION,
  Win32ProcessWorkerHost,
  WorkerJournal,
  WorkerJournalStaleLease,
  WorkerLifecycleProjection,
} from '../src/index.ts'
import type { WorkerJournalEvent, WorkerLifecycleSink } from '../src/index.ts'
import type {
  AttemptId,
  HostInstanceId,
  LeaseGeneration,
  RuntimeAdapterId,
  SpawnWorkerCommand,
  StopWorkerCommand,
  TaskId,
  WorkerId,
  WorkerRecord,
} from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')
const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-g14-journal-')), 'events.jsonl')
}

interface Hosted {
  host: Win32ProcessWorkerHost
  journal: WorkerJournal
}

function host(path: string, hostId: string): Hosted {
  const journal = new WorkerJournal(path)
  const h = new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>(hostId),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    lifecycleSink: journal,
  })
  return { host: h, journal }
}

function spawnCmd(task: string, attempt: string, args: readonly string[] = ['/c', 'exit', '0']): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('cmd-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>(task),
    commandLine: COMSPEC,
    args: [...args],
  }
}

/**
 * A child that OUTLIVES a stop issued right after spawn. Instant-exit commands
 * race the Job termination, so the OS-reported code may be the child's own 0
 * instead of the termination code; tests asserting the kill code use this.
 */
const LONG_LIVED_ARGS = ['/c', 'ping', '-n', '20', '127.0.0.1']

function stopCmd(record: WorkerRecord, attempt: string): StopWorkerCommand {
  return {
    workerId: record.workerId,
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: record.identity.leaseGeneration,
    graceful: false,
  }
}

function readLines(path: string): WorkerJournalEvent[] {
  if (!existsSync(path)) return []
  const raw = readFileSync(path, 'utf8')
  return raw
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => JSON.parse(line) as WorkerJournalEvent)
}

function typeList(events: readonly WorkerJournalEvent[]): string[] {
  return events.map(event => event.type)
}

describeWin('G1.4 canonical journal (single-writer sink)', () => {
  it('A01/A03: real spawn -> running -> exited journalled durably with seq/schema', async () => {
    const path = tmpJournal()
    const { host: h, journal } = host(path, 'host-a')
    const cmd = spawnCmd('task-1', 'att-1', LONG_LIVED_ARGS)
    const record = await h.spawnWorker(cmd)
    const stop = await h.stopWorker(stopCmd(record, 'att-1'))
    expect(stop.state).toBe('exited')
    await h.dispose()
    journal.close()
    const events = readLines(path)
    const types = typeList(events)
    expect(types).toContain('worker.spawn-requested')
    expect(types).toContain('worker.running')
    expect(types).toContain('worker.stopping')
    expect(types).toContain('worker.exited')
    for (const e of events) {
      expect(e.schemaVersion).toBe(WORKER_JOURNAL_SCHEMA_VERSION)
      expect(e.seq).toBeGreaterThan(0)
      expect(typeof e.eventId).toBe('string')
      expect(e.payload.hostInstanceId).toBe('host-a')
      if (e.payload.workerId.startsWith('w-')) expect(e.payload.pid).toBe(record.identity.pid)
    }
    const seqs = events.map(e => e.seq)
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs)
    expect(new Set(seqs).size).toBe(seqs.length)
    const exited = events.find(e => e.type === 'worker.exited')
    // stopWorker terminates the Job, so the OS-observed exit code is 1 (G1.2 A05).
    expect(exited?.payload.exitCode).toBe(1)
  }, 60_000)

  it('P0: the host never opens the journal file; only the owner-side sink appends', async () => {
    const path = tmpJournal()
    // Host WITHOUT a sink: no file is created by the host at all.
    const bare = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-bare'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
    })
    const record = await bare.spawnWorker(spawnCmd('task-bare', 'att-bare'))
    await bare.stopWorker(stopCmd(record, 'att-bare'))
    await bare.dispose()
    expect(existsSync(path)).toBe(false)
    // Owner-side sink alone writes the file.
    const journal = new WorkerJournal(path)
    await journal.emit({
      type: 'worker.running',
      workerId: brandString<WorkerId>('w-owner'),
      attemptId: brandString<AttemptId>('att-owner'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      at: new Date().toISOString(),
      hostInstanceId: brandString<HostInstanceId>('owner'),
    })
    expect(readLines(path)).toHaveLength(1)
    journal.close()
  }, 60_000)

  it('A05/P1: duplicate eventId (repeated request) is deduped, no double line', async () => {
    const path = tmpJournal()
    const journal = new WorkerJournal(path)
    const base = {
      workerId: brandString<WorkerId>('w-dup'),
      attemptId: brandString<AttemptId>('att-dup'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      eventId: 'dup-1',
      at: '2026-11-24T00:00:00.000Z',
    }
    const first = await journal.emit({ type: 'worker.running', ...base })
    const second = await journal.emit({ type: 'worker.running', ...base })
    expect(second.seq).toBe(first.seq)
    expect(readLines(path)).toHaveLength(1)
    journal.close()
  })

  it('A06: stale lease below the worker watermark is rejected', async () => {
    const path = tmpJournal()
    const journal = new WorkerJournal(path)
    const mk = (lease: number) => ({
      workerId: brandString<WorkerId>('w-fence'),
      attemptId: brandString<AttemptId>('att-fence'),
      leaseGeneration: brandNumber<LeaseGeneration>(lease),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      at: new Date().toISOString(),
    })
    await journal.emit({ type: 'worker.running', ...mk(5) })
    expect(() => journal.emit({ type: 'worker.stopping', ...mk(3) })).toThrow(WorkerJournalStaleLease)
    await journal.emit({ type: 'worker.stopping', ...mk(5) })
    expect(typeList(readLines(path))).toEqual(['worker.running', 'worker.stopping'])
    journal.close()
  })

  it('P1: FILETIME creationTime round-trips losslessly as 64-bit (no float loss)', async () => {
    const path = tmpJournal()
    const journal = new WorkerJournal(path)
    // Full 64-bit FILETIME, far above 2^53 to prove no double conversion.
    const filetime = 134_567_890_123_456_789n
    await journal.emit({
      type: 'worker.spawn-requested',
      workerId: brandString<WorkerId>('w-ft'),
      attemptId: brandString<AttemptId>('att-ft'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      at: new Date().toISOString(),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      eventId: 'ft-intent',
    })
    await journal.emit({
      type: 'worker.running',
      workerId: brandString<WorkerId>('w-ft'),
      attemptId: brandString<AttemptId>('att-ft'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      at: new Date().toISOString(),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      pid: 4242,
      processCreationTime: filetime,
    })
    journal.close()
    const events = readLines(path)
    const running = events.find(e => e.type === 'worker.running')
    expect(running?.payload.processCreationTime).toBe(filetime.toString())
    expect(BigInt(running?.payload.processCreationTime as string)).toBe(filetime)
    const proj = WorkerLifecycleProjection.rebuild(events)
    expect(proj.get(brandString<WorkerId>('w-ft'))?.processCreationTime).toBe(filetime)
  })

  it('P1: journal sink failure is reported honestly (spawnWorker rejects, no orphan)', async () => {
    const path = tmpJournal()
    const good = new WorkerJournal(path)
    let failNext = false
    const flaky: WorkerLifecycleSink = {
      emit: (n) => {
        if (failNext && n.type === 'worker.running') return Promise.reject(new Error('journal down'))
        return good.emit(n)
      },
    }
    const h = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-flaky'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
      lifecycleSink: flaky,
    })
    failNext = true
    const cmd = spawnCmd('task-flaky', 'att-flaky')
    await expect(h.spawnWorker(cmd)).rejects.toThrow('journal down')
    expect(h.activeWorkerCount).toBe(0)
    await h.dispose()
    good.close()
  }, 60_000)

  it('A04: projection rebuild from journal is deterministic across restart', async () => {
    const path = tmpJournal()
    const { host: h, journal } = host(path, 'host-a')
    const record = await h.spawnWorker(spawnCmd('task-r', 'att-r'))
    await h.stopWorker(stopCmd(record, 'att-r'))
    await h.dispose()
    const events = journal.readAll()
    journal.close()
    const p1 = WorkerLifecycleProjection.rebuild(events)
    const p2 = WorkerLifecycleProjection.rebuild(readLines(path))
    const e1 = p1.get(record.workerId)
    expect(e1?.state).toBe('exited')
    expect(p2.get(record.workerId)).toEqual(e1)
    expect(p1.pendingReconciliation()).toHaveLength(0)
  }, 60_000)

  it('A07: crash after spawn-intent -> reconciliation-required -> lost, NO respawn, idempotent replay', async () => {
    const path = tmpJournal()
    const journal = new WorkerJournal(path)
    await journal.emit({
      type: 'worker.spawn-requested',
      workerId: brandString<WorkerId>('pending-intent-crash-1'),
      attemptId: brandString<AttemptId>('att-crash'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      at: new Date().toISOString(),
      hostInstanceId: brandString<HostInstanceId>('host-dead'),
      taskId: brandString<TaskId>('task-crash'),
      eventId: 'intent-crash-1',
      reason: 'spawn-intent',
    })
    journal.close()
    const { host: h, journal: j2 } = host(path, 'host-restarted')
    const events = j2.readAll()
    const results = await h.recoverFromJournal(events)
    expect(results).toHaveLength(1)
    expect(results[0]?.state).toBe('lost')
    // Repeating recovery with the same journal (command replay) is idempotent:
    // the entry is terminal now, nothing new is reconciled, no duplicate verdict.
    const again = await h.recoverFromJournal(j2.readAll())
    expect(again).toHaveLength(0)
    await h.dispose()
    j2.close()
    const types = typeList(readLines(path))
    expect(types).toContain('worker.reconciliation-required')
    expect(types).toContain('worker.lost')
    expect(types).not.toContain('worker.running')
    const proj = WorkerLifecycleProjection.rebuild(readLines(path))
    expect(proj.get(brandString<WorkerId>('pending-intent-crash-1'))?.state).toBe('lost')
  }, 60_000)

  it('A08: pruned terminal worker stays a journal tombstone, no resurrection on replay', async () => {
    const path = tmpJournal()
    const { host: h, journal } = host(path, 'host-a')
    const record = await h.spawnWorker(spawnCmd('task-t', 'att-t'))
    await h.stopWorker(stopCmd(record, 'att-t'))
    expect(h.pruneTerminal()).toBe(1)
    expect(h.activeWorkerCount).toBe(0)
    await h.dispose()
    const events = journal.readAll()
    journal.close()
    expect(WorkerLifecycleProjection.rebuild(events).get(record.workerId)?.state).toBe('exited')
    expect(WorkerLifecycleProjection.rebuild(readLines(path)).get(record.workerId)?.state).toBe('exited')
  }, 60_000)

  it('STEP1: one owner interleaves goal/task + worker events, gap-free seq, deterministic replay', async () => {
    const path = tmpJournal()
    // ONE authoritative owner serializes both planes through one chain/seq.
    const owner = new WorkerJournal(path)
    const w = (type: 'worker.spawn-requested' | 'worker.running', eventId: string) => owner.emit({
      type,
      workerId: brandString<WorkerId>('w-il'),
      attemptId: brandString<AttemptId>('att-il'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      at: new Date().toISOString(),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      taskId: brandString<TaskId>('task-il'),
      eventId,
    })
    await owner.appendCanonical({ type: 'goal.created', payload: { goalId: 'g-1' }, eventId: 'goal-1' })
    await w('worker.spawn-requested', 'il-intent')
    await owner.appendCanonical({ type: 'task.started', payload: { goalId: 'g-1', task: 'task-il' }, taskId: brandString<TaskId>('task-il'), eventId: 'task-1' })
    await w('worker.running', 'il-running')
    // Duplicate request replay: same eventId -> no new line, no side effect.
    const dup = await owner.appendCanonical({ type: 'goal.created', payload: { goalId: 'g-1' }, eventId: 'goal-1' })
    const dupW = await w('worker.running', 'il-running')
    expect(dup.seq).toBe(1)
    expect(dupW.seq).toBe(4)
    owner.close()

    const events = readLines(path)
    expect(typeList(events)).toEqual(['goal.created', 'worker.spawn-requested', 'task.started', 'worker.running'])
    const seqs = events.map(e => e.seq)
    expect(seqs).toEqual([1, 2, 3, 4]) // unique, gap-free across interleaved planes
    expect(new Set(events.map(e => e.eventId)).size).toBe(4)

    // Reload as a fresh owner (restart): seq continues, dedup still holds, replay deterministic.
    const owner2 = new WorkerJournal(path)
    const again = await owner2.appendCanonical({ type: 'goal.created', payload: { goalId: 'g-1' }, eventId: 'goal-1' })
    expect(again.seq).toBe(1)
    const next = await owner2.appendCanonical({ type: 'goal.completed', payload: { goalId: 'g-1' }, eventId: 'goal-2' })
    expect(next.seq).toBe(5)
    const p1 = WorkerLifecycleProjection.rebuild(events)
    const p2 = WorkerLifecycleProjection.rebuild(owner2.readAll())
    expect(p2.get(brandString<WorkerId>('w-il'))).toEqual(p1.get(brandString<WorkerId>('w-il')))
    expect(p2.get(brandString<WorkerId>('w-il'))?.state).toBe('running')
    owner2.close()
  })

  it('STEP1: requireLifecycleSink fails closed before any OS spawn', async () => {
    const h = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-closed'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
      requireLifecycleSink: true,
    })
    await expect(h.spawnWorker(spawnCmd('task-closed', 'att-closed'))).rejects.toMatchObject({ code: 'WORKER_LIFECYCLE_SINK_REQUIRED' })
    expect(h.activeWorkerCount).toBe(0)
    await h.dispose()
  }, 60_000)

  it('A09: persisted identity never adopts a foreign live process', async () => {
    const path = tmpJournal()
    const { host: h, journal } = host(path, 'host-new')
    // This test runner's own pid is alive but the creation time is deliberately
    // wrong, so the identity probe must report a mismatch and mark the worker lost.
    const foreign = {
      workerId: brandString<WorkerId>('w-foreign'),
      taskId: brandString<TaskId>('task-f'),
      attemptId: brandString<AttemptId>('att-f'),
      identity: {
        pid: process.pid,
        processCreationTime: 1n,
        hostInstanceId: brandString<HostInstanceId>('host-dead'),
        leaseGeneration: brandNumber<LeaseGeneration>(1),
        runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      },
      state: 'running' as const,
      capabilities: ['force-terminate' as const],
      updatedAt: new Date().toISOString(),
    }
    const result = h.reconcilePersisted(foreign)
    expect(result.record.state).toBe('lost')
    expect(result.osAlive).toBe(true)
    expect(result.identityMatch).toBe(false)
    await h.dispose()
    journal.close()
    expect(typeList(readLines(path))).toContain('worker.lost')
  }, 60_000)
})
