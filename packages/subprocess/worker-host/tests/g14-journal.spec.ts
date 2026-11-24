// G1.4 canonical journal integration: real JSONL journal file + real worker processes.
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
import type { WorkerJournalEvent } from '../src/index.ts'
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

function host(journalPath: string, hostId: string): Win32ProcessWorkerHost {
  return new Win32ProcessWorkerHost({
    hostInstanceId: brandString<HostInstanceId>(hostId),
    runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
    cwd: process.cwd(),
    journalPath,
  })
}

function spawnCmd(task: string, attempt: string): SpawnWorkerCommand {
  return {
    workerId: brandString<WorkerId>('cmd-w'),
    attemptId: brandString<AttemptId>(attempt),
    leaseGeneration: brandNumber<LeaseGeneration>(1),
    taskId: brandString<TaskId>(task),
    commandLine: COMSPEC,
    args: ['/c', 'exit', '0'],
  }
}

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

describeWin('G1.4 canonical journal', () => {
  it('A01/A03: real spawn -> running -> exited appended durably with seq/schema', async () => {
    const path = tmpJournal()
    const h = host(path, 'host-a')
    const cmd = spawnCmd('task-1', 'att-1')
    const record = await h.spawnWorker(cmd)
    const stop = await h.stopWorker(stopCmd(record, 'att-1'))
    expect(stop.state).toBe('exited')
    await h.dispose()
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

  it('A05: duplicate eventId append is a no-op, no double line', async () => {
    const path = tmpJournal()
    const journal = new WorkerJournal(path)
    const base = {
      workerId: brandString<WorkerId>('w-dup'),
      attemptId: brandString<AttemptId>('att-dup'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      hostInstanceId: brandString<HostInstanceId>('host-a'),
      eventId: 'dup-1',
    }
    const first = await journal.append({ type: 'worker.running', ...base })
    const second = await journal.append({ type: 'worker.running', ...base })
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
    })
    await journal.append({ type: 'worker.running', ...mk(5) })
    expect(() => journal.append({ type: 'worker.stopping', ...mk(3) })).toThrow(WorkerJournalStaleLease)
    // equal lease is allowed (idempotent command events)
    await journal.append({ type: 'worker.stopping', ...mk(5) })
    expect(typeList(readLines(path))).toEqual(['worker.running', 'worker.stopping'])
    journal.close()
  })

  it('A04: projection rebuild from journal is deterministic across restart', async () => {
    const path = tmpJournal()
    const h = host(path, 'host-a')
    const record = await h.spawnWorker(spawnCmd('task-r', 'att-r'))
    await h.stopWorker(stopCmd(record, 'att-r'))
    await h.dispose()
    const events = readLines(path)
    const p1 = WorkerLifecycleProjection.rebuild(events)
    const p2 = WorkerLifecycleProjection.rebuild(readLines(path))
    const e1 = p1.get(record.workerId)
    const e2 = p2.get(record.workerId)
    expect(e1?.state).toBe('exited')
    expect(e2).toEqual(e1)
    expect(p1.pendingReconciliation()).toHaveLength(0)
  }, 60_000)

  it('A07: crash after spawn-intent replays as reconciliation-required -> lost, NO respawn', async () => {
    const path = tmpJournal()
    // Simulate a host that died right after persisting the intent (before create).
    const journal = new WorkerJournal(path)
    await journal.append({
      type: 'worker.spawn-requested',
      workerId: brandString<WorkerId>('pending-intent-crash-1'),
      attemptId: brandString<AttemptId>('att-crash'),
      leaseGeneration: brandNumber<LeaseGeneration>(1),
      hostInstanceId: brandString<HostInstanceId>('host-dead'),
      taskId: brandString<TaskId>('task-crash'),
      eventId: 'intent-crash-1',
      causationId: 'intent-crash-1',
      reason: 'spawn-intent',
    })
    journal.close()
    // New host instance recovers from the journal only.
    const h = host(path, 'host-restarted')
    const results = await h.recoverFromJournal()
    expect(results).toHaveLength(1)
    expect(results[0].state).toBe('lost')
    await h.dispose()
    const types = typeList(readLines(path))
    expect(types).toContain('worker.reconciliation-required')
    expect(types).toContain('worker.lost')
    // No worker.running was journalled for the crashed intent, and recovery never spawns.
    expect(types).not.toContain('worker.running')
    const proj = WorkerLifecycleProjection.rebuild(readLines(path))
    const entry = proj.get(brandString<WorkerId>('pending-intent-crash-1'))
    expect(entry?.state).toBe('lost')
  }, 60_000)

  it('A08: pruned terminal worker stays a journal tombstone, no resurrection on replay', async () => {
    const path = tmpJournal()
    const h = host(path, 'host-a')
    const record = await h.spawnWorker(spawnCmd('task-t', 'att-t'))
    await h.stopWorker(stopCmd(record, 'att-t'))
    expect(h.pruneTerminal()).toBe(1)
    expect(h.activeWorkerCount).toBe(0)
    await h.dispose()
    const proj = WorkerLifecycleProjection.rebuild(readLines(path))
    expect(proj.get(record.workerId)?.state).toBe('exited')
    const proj2 = WorkerLifecycleProjection.rebuild(readLines(path))
    expect(proj2.get(record.workerId)?.state).toBe('exited')
  }, 60_000)

  it('A09: persisted identity never adopts a foreign live process', async () => {
    const path = tmpJournal()
    const h = host(path, 'host-new')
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
    expect(typeList(readLines(path))).toContain('worker.lost')
  }, 60_000)

  it('A13: without journalPath the host behaves as before and writes no journal', async () => {
    const h = new Win32ProcessWorkerHost({
      hostInstanceId: brandString<HostInstanceId>('host-nojournal'),
      runtimeAdapterId: brandString<RuntimeAdapterId>('win32-job'),
      cwd: process.cwd(),
    })
    const record = await h.spawnWorker(spawnCmd('task-n', 'att-n'))
    expect(record.state).toBe('running')
    expect(h.events.length).toBeGreaterThan(0)
    await h.stopWorker(stopCmd(record, 'att-n'))
    await h.dispose()
  }, 60_000)
})
