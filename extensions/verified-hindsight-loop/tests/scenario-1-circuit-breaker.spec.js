/**
 * MANDATORY SCENARIO 1 — Circuit Breaker & memory-noise prevention.
 *
 * Simulates three consecutive fixes failing with ONE error signature:
 * (a) the 4th call must be denied by the breaker hook, and
 * (b) NOT ONE unverified record may reach Hindsight retain.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { VerifiedLoopController } from '../src/loop.js'
import { baseConfig, execCall, failResult, fakeAgent, fakeSpawn, okResult, startStubHindsight } from './helpers.js'

describe('Scenario 1 — Circuit Breaker & memory-noise prevention', () => {
  let stub
  let traceDir

  beforeAll(async () => {
    stub = await startStubHindsight()
    traceDir = mkdtempSync(path.join(tmpdir(), 'vloop-s1-'))
  })

  afterAll(async () => {
    await stub.close()
    rmSync(traceDir, { recursive: true, force: true })
  })

  function controller(overrides = {}) {
    return new VerifiedLoopController(baseConfig({
      traceDir,
      apiUrl: stub.url,
      ...overrides,
    }))
  }

  it('(a) denies the 4th call after 3 consecutive FAILs with the same signature', async () => {
    const ctrl = controller()
    const agent = fakeAgent('s1-a')
    for (let attempt = 1; attempt <= 3; attempt++) {
      const decision = await ctrl.onPostExecute(
        execCall({ callId: `c${attempt}`, name: 'flake-tool', agent }),
        failResult(`Error: assertion failed — expected 1 received ${attempt} (run #${attempt})`),
      )
      expect(decision).toBeUndefined()
    }
    let nextCalled = false
    const denied = await ctrl.onPreExecute(execCall({ callId: 'c4', name: 'flake-tool', agent }))
    expect(denied).toBeDefined()
    expect(denied.kind).toBe('deny')
    expect(denied.info.name).toBe('VerifiedLoopBreaker')
    expect(denied.info.code).toBe('REPEAT_FAILURE')
    expect(denied.reason).toContain('CircuitBreaker')
    expect(denied.reason).toContain('root-cause')
    expect(denied.reason).toContain('DIFFERENT')
    expect(nextCalled).toBe(false)
  })

  it('(b) retains NOTHING from unverified failures', async () => {
    // The controller above already ran 3 FAILs + 1 denied call against this stub;
    // scenario isolation: a fresh controller re-runs the sequence and we assert
    // the stub saw zero POST /memories for the whole run.
    const ctrl = controller()
    const agent = fakeAgent('s1-b')
    for (let attempt = 1; attempt <= 3; attempt++) {
      await ctrl.onPostExecute(
        execCall({ callId: `d${attempt}`, name: 'flake-tool', agent }),
        failResult(`Error: same failing kind, attempt ${attempt}, value ${attempt * 7}`),
      )
    }
    await ctrl.onPreExecute(execCall({ callId: 'd4', name: 'flake-tool', agent }))
    expect(stub.retainCalls().length).toBe(0)
    const records = ctrl.trace.read('s1-b')
    const fails = records.filter(record => record.phase === 'tool-fail')
    expect(fails.length).toBe(3)
    expect(new Set(fails.map(record => record.errorSignature)).size).toBe(1)
    expect(fails[0].checkStatus).toBe('FAIL')
  })

  it('trigger B: denies after 3 consecutive writes to the same file without a PASS', async () => {
    const ctrl = controller()
    const agent = fakeAgent('s1-c')
    const texts = ['alpha failure one', 'bravo failure two', 'charlie failure three']
    for (let index = 0; index < 3; index++) {
      await ctrl.onPostExecute(
        execCall({ callId: `w${index}`, name: 'write-file', args: { file_path: 'src/b.js' }, agent }),
        failResult(`Error: ${texts[index]}`),
      )
    }
    const denied = await ctrl.onPreExecute(execCall({ callId: 'w3', name: 'write-file', args: { file_path: 'src/b.js' }, agent }))
    expect(denied?.kind).toBe('deny')
    expect(denied.info.code).toBe('REPEAT_FAILURE')
    expect(denied.reason).toContain('src/b.js')
    expect(stub.retainCalls().length).toBe(0)
  })

  it('a PASS verification resets breaker state and unblocks the next call', async () => {
    const spawn = fakeSpawn(0, 'Tests passed')
    const ctrl = controller({ verifyMode: 'on-edit', verifyCommand: 'test-cmd {files}', spawnImpl: spawn.impl })
    const agent = fakeAgent('s1-d')
    const exec = () => execCall({ name: 'edit-file', args: { file_path: 'src/a.js' }, agent })
    await ctrl.onPostExecute(exec(), failResult('Error: transient compile hiccup 42'))
    expect(ctrl.status().pendingPromotions).toBe(1)
    const blocked = await ctrl.onPostExecute(exec(), okResult('edited'))
    expect(blocked).toBeUndefined()
    const status = ctrl.status()
    expect(status.signatureStreaks).toBe(0)
    expect(status.writeStreaks).toBe(0)
    expect(status.pendingPromotions).toBe(0)
    expect(await ctrl.onPreExecute(exec())).toBeUndefined()
  })

  it('verification failures feed the breaker counters (hook-adapter FAIL signal)', async () => {
    // Hosts without visible tool results (Antigravity hooks) rely on the
    // deterministic verification gate: 3 identical verify-failures on one file
    // must trip the breaker like 3 tool failures would.
    const retainsBefore = stub.retainCalls().length // the stub is shared across tests
    const spawn = fakeSpawn(1, 'src/a.js:12:5 VerifyError: deterministic failure')
    const ctrl = controller({ verifyMode: 'on-edit', verifyCommand: 'v {files}', spawnImpl: spawn.impl })
    const agent = fakeAgent('s1-f')
    const edit = () => execCall({ name: 'edit-file', args: { file_path: 'src/a.js' }, agent })
    for (let attempt = 1; attempt <= 3; attempt++) {
      const decision = await ctrl.onPostExecute(edit(), okResult('edited'))
      expect(decision?.kind).toBe('block')
      expect(decision.info.code).toBe('CHECK_FAILED')
    }
    const denied = await ctrl.onPreExecute(edit())
    expect(denied?.kind).toBe('deny')
    expect(denied.info.code).toBe('REPEAT_FAILURE')
    expect(denied.reason).toContain('CircuitBreaker')
    expect(stub.retainCalls().length).toBe(retainsBefore) // verify failures never retain
  })

  it('reset() clears counters and keeps traces', async () => {
    const ctrl = controller()
    const agent = fakeAgent('s1-e')
    for (let attempt = 1; attempt <= 3; attempt++) {
      await ctrl.onPostExecute(
        execCall({ callId: `r${attempt}`, name: 'flake-tool', agent }),
        failResult(`Error: reset-test failure ${attempt}`),
      )
    }
    expect(await ctrl.onPreExecute(execCall({ name: 'flake-tool', agent }))).toBeDefined()
    ctrl.reset()
    expect(ctrl.status().signatureStreaks).toBe(0)
    expect(await ctrl.onPreExecute(execCall({ name: 'flake-tool', agent }))).toBeUndefined()
    expect(ctrl.trace.read('s1-e').length).toBe(3)
  })
})
