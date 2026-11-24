// G1.3 P4: host-crash matrix on REAL processes.
// (a) forced host kill (TerminateProcess) post-resume → kill-on-close Job must
//     kill the worker at OS level → a restarted host reconciles the persisted
//     record as lost. (b) PID-reuse guard: same pid, wrong creation time → lost.
// (c) live foreign process is never adopted by a new host. Native win32 only.
import { spawn as nodeSpawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { loadWin32ProcessBindings, probeProcessIdentity } from '@deepseek-ai/dsh-win32-process'
import type { WorkerRecord, HostInstanceId, RuntimeAdapterId, WorkerId } from '../src/types.ts'
import { Win32ProcessWorkerHost } from '../src/win32-host.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')
const here = path.dirname(fileURLToPath(import.meta.url))
const CHILD = path.join(here, 'p4-child.ts')

async function waitFor(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (cond()) return true
    await new Promise(r => setTimeout(r, 200))
  }
  return cond()
}

function readRecord(stateFile: string): WorkerRecord {
  const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as { record: WorkerRecord & { identity: { processCreationTime: string } } }
  return {
    ...raw.record,
    identity: { ...raw.record.identity, processCreationTime: BigInt(raw.record.identity.processCreationTime) },
  }
}

describeWin('G1.3 P4 host-crash matrix (real processes)', () => {
  it(
    'forced host kill → kill-on-close kills worker → restarted host reconciles lost; PID-reuse and foreign-live guards hold',
    { timeout: 90000 },
    async () => {
      const api = loadWin32ProcessBindings()
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axioren-p4-'))
      const stateFile = path.join(dir, 'state.json')
      const child = nodeSpawn(process.execPath, ['--import', 'tsx/esm', CHILD, stateFile], { stdio: ['ignore', 'pipe', 'pipe'] })
      let childErr = ''
      child.stderr?.on('data', (d: Buffer) => { childErr += d.toString() })
      try {
        const ready = await waitFor(() => fs.existsSync(stateFile), 20000)
        expect(ready).toBe(true)
        const record = readRecord(stateFile)
        const pid = record.identity.pid

        // Worker alive with matching OS identity while host is alive.
        const before = probeProcessIdentity(api, pid)
        expect(before.alive).toBe(true)
        expect(before.creationTime).toBe(record.identity.processCreationTime)

        // (a) Forced host crash: TerminateProcess on the host (Node kill on win32).
        child.kill()
        await new Promise(resolve => child.once('exit', resolve))

        // Kill-on-close: the last Job handle closed with the host → worker dies.
        const died = await waitFor(() => !probeProcessIdentity(api, pid).alive, 15000)
        expect(died).toBe(true)

        // Restarted host reconciles the persisted record → lost, OS says gone.
        const host2 = new Win32ProcessWorkerHost({
          hostInstanceId: brandString<HostInstanceId>('p4-host-2'),
          runtimeAdapterId: brandString<RuntimeAdapterId>('win32-adapter'),
          cwd: process.cwd(),
          env: { ...process.env } as Record<string, string>,
        })
        const r1 = host2.reconcilePersisted(record)
        expect(r1.record.state).toBe('lost')
        expect(r1.osAlive).toBe(false)
        expect(r1.identityMatch).toBe(false)

        // (b) PID-reuse guard: claim a bogus creation time for a live pid → not a match.
        const selfProbe = probeProcessIdentity(api, process.pid)
        expect(selfProbe.alive).toBe(true)
        const r2 = host2.reconcilePersisted({
          ...record,
          workerId: brandString<WorkerId>('w-pid-reuse'),
          identity: { ...record.identity, pid: process.pid, processCreationTime: (selfProbe.creationTime ?? 0n) + 1n },
        })
        expect(r2.record.state).toBe('lost')
        expect(r2.osAlive).toBe(true)
        expect(r2.identityMatch).toBe(false)

        // (c) Live foreign process with MATCHING identity is still lost (no Job handle).
        const r3 = host2.reconcilePersisted({
          ...record,
          workerId: brandString<WorkerId>('w-foreign-live'),
          identity: { ...record.identity, pid: process.pid, processCreationTime: selfProbe.creationTime ?? 0n },
        })
        expect(r3.record.state).toBe('lost')
        expect(r3.osAlive).toBe(true)
        expect(r3.identityMatch).toBe(true)

        // Terminal after reconcile: resurrection rejected.
        expect(() => host2.reconcilePersisted({ ...record, workerId: brandString<WorkerId>('w-pid-reuse') })).toThrow()
        await host2.dispose()
      } finally {
        try { child.kill() } catch { /* already dead */ }
        fs.rmSync(dir, { recursive: true, force: true })
        if (!fs.existsSync(stateFile) && childErr !== '') console.log('child stderr:', childErr.slice(0, 400))
      }
    },
  )

  it(
    'P0-A03: host crashing IMMEDIATELY after atomic spawn leaves no orphan (creation-time Job)',
    { timeout: 60000 },
    async () => {
      const api = loadWin32ProcessBindings()
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axioren-p0-'))
      const stateFile = path.join(dir, 'state.json')
      const child = nodeSpawn(process.execPath, ['--import', 'tsx/esm', CHILD, stateFile], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, P4_CRASH_FAST: '1' },
      })
      const exited = new Promise(resolve => child.once('exit', resolve))
      try {
        const ready = await waitFor(() => fs.existsSync(stateFile), 20000)
        expect(ready).toBe(true)
        const record = readRecord(stateFile)
        await exited
        // The host died without dispose; kill-on-close must have reaped the worker.
        const died = await waitFor(() => !probeProcessIdentity(api, record.identity.pid).alive, 15000)
        expect(died).toBe(true)
      } finally {
        try { child.kill() } catch { /* already dead */ }
        fs.rmSync(dir, { recursive: true, force: true })
      }
    },
  )
})
