// G1.3 P0: creation-time Job assignment via STARTUPINFOEXW + PROC_THREAD_ATTRIBUTE_JOB_LIST.
// P0-A01 atomic spawn works; P0-A02 worker is inside the Job immediately (IsProcessInJob)
// while a control process is NOT. Native win32 only.
import koffi from 'koffi'
import { describe, expect, it } from 'vitest'
import {
  allocUint32,
  closeHandleChecked,
  decodeUint32,
  loadWin32ProcessBindings,
  probeCreationTimeJobAssignment,
  spawnCurrentTokenJobProcessAtomic,
  spawnPipedProcess,
  terminateJob,
  waitForProcessExit,
} from '../src/index.ts'
import type { NativePtr } from '../src/index.ts'

const describeWin = describe.skipIf(process.platform !== 'win32')
const COMSPEC = process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe'

function isInJob(api: ReturnType<typeof loadWin32ProcessBindings>, process: NativePtr, job: NativePtr): boolean {
  const slot = allocUint32()
  try {
    expect(api.isProcessInJob(process, job, slot)).not.toBe(0)
    return decodeUint32(slot) !== 0
  } finally {
    koffi.free(slot)
  }
}

describeWin('P0 creation-time Job assignment', () => {
  it('probe reports attribute-list support on this OS', () => {
    const api = loadWin32ProcessBindings()
    expect(probeCreationTimeJobAssignment(api)).toBe(true)
  })

  it(
    'atomic spawn is inside the Job at creation; a plain control process is outside',
    { timeout: 30000 },
    async () => {
      const api = loadWin32ProcessBindings()
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
      const spawned = spawnCurrentTokenJobProcessAtomic(api, {
        command: COMSPEC,
        applicationName: COMSPEC,
        args: ['/c', 'ping -n 30 127.0.0.1'],
        cwd: process.cwd(),
        env,
        stdio: { stdin: process.stdin.fd, stdout: process.stdout.fd, stderr: process.stderr.fd },
      })
      try {
        expect(isInJob(api, spawned.process, spawned.job)).toBe(true)
        // Control: same command spawned WITHOUT the Job must not be a member.
        const control = spawnPipedProcess(api, {
          command: COMSPEC,
          args: ['/c', 'ping -n 30 127.0.0.1'],
          cwd: process.cwd(),
          token: 0n as NativePtr,
        })
        try {
          expect(isInJob(api, control.process, spawned.job)).toBe(false)
        } finally {
          api.terminateProcess(control.process, 1)
          waitForProcessExit(api, control.process)
        }
      } finally {
        terminateJob(api, spawned.job, 1)
        waitForProcessExit(api, spawned.process)
        closeHandleChecked(api, spawned.job, 'atomic test job')
      }
    },
  )
})
