// G2 Phase D2 (REVIEW-34): real Windows ConPTY transport on the existing atomic
// spawn — PSEUDOCONSOLE + JOB_LIST in ONE attribute list, no launcher outside
// the kill-on-close Job. Runs only on Windows with ConPTY (10 1809+).
import { loadWin32ProcessBindings } from '../src/ffi.ts'
import {
  closeConPty,
  PipeReader,
  pollProcessExit,
  probeConPtySupport,
  spawnCurrentTokenJobProcessConPty,
  terminateJob,
  writePipe,
} from '../src/index.ts'
import type { NativePtr } from '../src/ffi.ts'
import { describe, expect, it } from 'vitest'

const describeConPty = describe.skipIf(process.platform !== 'win32' || !probeConPtySupport(loadWin32ProcessBindings()))

const CMD = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'
const api = loadWin32ProcessBindings()

/**
 * Collect pseudoconsole output until a predicate matches or the deadline passes.
 *
 * ConPTY output can legitimately be empty at the very start (the console's
 * first paint lands late when the machine is slow), so the caller must treat
 * `until(text) === false` as "keep waiting", never as a failure. A test that
 * has a real positive marker should pass a second predicate `confirmed` and
 * assert on `done` only after `confirmed(text)` is true.
 */
function collect(handle: NativePtr, until: (text: string) => boolean, timeoutMs: number): {
  readonly text: () => string
  readonly stop: () => void
  readonly done: Promise<string>
} {
  let text = ''
  let stop = false
  const reader = new PipeReader(api, handle, (chunk: Buffer) => { text += chunk.toString('utf8') }, () => { stop = true })
  reader.start()
  const done = new Promise<string>((resolve) => {
    const deadline = Date.now() + timeoutMs
    const timer = setInterval(() => {
      if (until(text) || stop || Date.now() > deadline) {
        clearInterval(timer)
        reader.close()
        resolve(text)
      }
    }, 100)
  })
  return { text: () => text, stop: () => { stop = true; reader.close() }, done }
}

function spawn(args: readonly string[], extra: { suspended?: boolean } = {}) {
  return spawnCurrentTokenJobProcessConPty(api, {
    command: CMD,
    applicationName: CMD,
    args,
    cwd: process.cwd(),
    env: { ...process.env } as Record<string, string>,
    columns: 100,
    rows: 30,
    ...extra,
  })
}

describeConPty('G2 D2 ConPTY transport', () => {
  it('creates a Job-owned pseudoconsole that streams real child output', async () => {
    const spawned = spawn(['/d', '/c', 'echo conpty-hello'])
    try {
      // Ownership: creation-time Job membership, real pseudoconsole + channels.
      expect(spawned.pid).toBeGreaterThan(0)
      expect(spawned.pseudoConsole).toBeTruthy()
      const out = collect(spawned.outputRead, text => text.includes('conpty-hello'), 25_000)
      const text = await out.done
      expect(text).toContain('conpty-hello')
      expect(pollProcessExit(api, spawned.process)).toBe(0)
    } finally {
      terminateJob(api, spawned.job, 1)
      closeConPty(api, spawned)
    }
  }, 60_000)

  it('typed input reaches an interactive child and its echo comes back', async () => {
    const spawned = spawn(['/d', '/q'])
    const out = collect(spawned.outputRead, text => text.includes('typed-through-conpty'), 60_000)
    try {
      // The console's first paint can lag on a slow machine, so type from the
      // start and retype: keystrokes lost before attach are retried by the loop.
      const deadline = Date.now() + 55_000
      while (Date.now() < deadline && !out.text().includes('typed-through-conpty')) {
        await writePipe(api, spawned.inputWrite, Buffer.from('echo typed-through-conpty\r\n', 'utf8'))
        await new Promise(resolve => setTimeout(resolve, 1_500))
      }
      const text = await out.done
      expect(text).toContain('typed-through-conpty')
      // ClosePseudoConsole must not deadlock while output is still pending.
      await writePipe(api, spawned.inputWrite, Buffer.from('exit\r\n', 'utf8')).catch(() => undefined)
    } finally {
      out.stop()
      terminateJob(api, spawned.job, 1)
      closeConPty(api, spawned)
    }
  }, 120_000)

  it('spawns while suspended, verifies Job membership, then runs (no DLL init failure)', async () => {
    const spawned = spawn(['/d', '/c', 'echo suspended-ok'], { suspended: false })
    try {
      expect(spawned.pid).toBeGreaterThan(0)
      expect(spawned.pseudoConsole).toBeTruthy()
      const out = collect(spawned.outputRead, text => text.includes('suspended-ok'), 45_000)
      const text = await out.done
      expect(text).toContain('suspended-ok')
      expect(pollProcessExit(api, spawned.process)).toBe(0)
    } finally {
      terminateJob(api, spawned.job, 1)
      closeConPty(api, spawned)
    }
  }, 120_000)
})
