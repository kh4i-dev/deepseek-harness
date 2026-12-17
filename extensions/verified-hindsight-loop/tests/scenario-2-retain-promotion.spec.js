/**
 * MANDATORY SCENARIO 2 — FAIL→PASS promotion & secret filtering.
 *
 * Simulates a failure whose error log contains a fake API key
 * (`sk-test-fake-1234567890`), then a fix that passes verification:
 * (a) the secret must be redacted COMPLETELY before leaving the machine, and
 * (b) the verified lesson must reach the Hindsight sandbox bank and be
 *     recallable.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { VerifiedLoopController } from '../src/loop.js'
import { baseConfig, execCall, failResult, fakeAgent, fakeSpawn, okResult, startStubHindsight, userMessages } from './helpers.js'

const SECRET = 'sk-test-fake-1234567890'

describe('Scenario 2 — FAIL→PASS promotion & secret filtering', () => {
  let stub
  let traceDir

  beforeAll(async () => {
    stub = await startStubHindsight({ recallItems: [{ content: 'When vitest related fails on config, check the tsconfig paths first.' }] })
    traceDir = mkdtempSync(path.join(tmpdir(), 'vloop-s2-'))
  })

  afterAll(async () => {
    await stub.close()
    rmSync(traceDir, { recursive: true, force: true })
  })

  function controller(overrides = {}) {
    return new VerifiedLoopController(baseConfig({
      traceDir,
      apiUrl: stub.url,
      recallEnabled: true,
      ...overrides,
    }))
  }

  it('(a)+(b) promotes exactly one verified lesson with the secret redacted, and recall works', async () => {
    const spawn = fakeSpawn(0, 'Tests passed')
    const ctrl = controller({
      verifyMode: 'on-edit',
      verifyCommand: 'test-cmd {files}',
      spawnImpl: spawn.impl,
    })
    const agent = fakeAgent('s2-a')
    const edit = () => execCall({ name: 'edit-file', args: { file_path: 'src/a.js' }, agent })

    // FAIL with a secret inside the error log.
    await ctrl.onPostExecute(edit(), failResult(`TypeError: env dump leaked ${SECRET} into log at src/a.js:12:5`))
    expect(ctrl.status().pendingPromotions).toBe(1)
    expect(stub.retainCalls().length).toBe(0) // nothing retained while unverified

    // Edit + PASS → promotion fires exactly once.
    const after = await ctrl.onPostExecute(edit(), okResult('edited'))
    expect(after).toBeUndefined()

    expect(stub.retainCalls().length).toBe(1)
    const body = stub.retainPayloads[0]
    expect(body.async).toBe(true)
    expect(body.items.length).toBe(1)
    const item = body.items[0]
    // Wire contract: the daemon requires STRING metadata values (HTTP 422
    // otherwise), so the client coerces at the transport boundary.
    expect(item.metadata.verified).toBe('true')
    expect(item.metadata.errorSignature).toMatch(/^[0-9a-f]{10}$/)
    expect(item.metadata.rootCauseSignal).toBeTruthy()
    expect(item.metadata.verificationCommand).toBe('test-cmd {files}')
    expect(item.tags).toContain('verified-fix')

    const serialized = JSON.stringify(body)
    expect(serialized).not.toContain(SECRET)
    expect(serialized).toContain('[REDACTED:api-key]')
    expect(item.content).toContain('[verified-fix]')

    // Recall: first prompt injects, the same prompt does not repeat, and a
    // compaction re-arms the injection.
    const messages = userMessages('fix the failing test')
    const injected = await ctrl.recallInjection('s2-a', messages)
    expect(injected).not.toBeNull()
    expect(injected.source.kind).toBe('verified-loop-recall')
    expect(injected.content[0].text).toContain('Hindsight sandbox recall')
    expect(injected.content[0].text).toContain('tsconfig paths')

    const repeat = await ctrl.recallInjection('s2-a', messages)
    expect(repeat).toBeNull()

    ctrl.noteCompaction('s2-a')
    const afterCompact = await ctrl.recallInjection('s2-a', userMessages('a different prompt after compaction'))
    expect(afterCompact).not.toBeNull()

    const recallBody = stub.recallPayloads[0]
    expect(recallBody.query).toBe('fix the failing test')
    expect(recallBody.limit).toBe(3)
    expect(stub.recallCalls().every(call => call.url.includes(encodeURIComponent('coding-agent::sandbox-test')))).toBe(true)
  })

  it('a FAILED verification blocks the result with pruned feedback and retains nothing', async () => {
    // The stub server is shared across tests in this file: assert the DELTA,
    // not the absolute count (the promotion test above already retained once).
    const retainsBefore = stub.retainCalls().length
    const noisy = [
      '\u001b[31mFAIL src/x.spec.js\u001b[39m',
      '    at Foo (node:internal/process/task_queues)',
      'TypeError: boom',
      'src/a.js:12:5 TypeError: boom',
      'node_modules/jest-worker error line',
      'x'.repeat(6000),
    ].join('\n')
    const spawn = fakeSpawn(1, noisy)
    const ctrl = controller({
      verifyMode: 'on-edit',
      verifyCommand: 'test-cmd {files}',
      maxFeedbackChars: 1500,
      spawnImpl: spawn.impl,
    })
    const agent = fakeAgent('s2-b')
    const edit = () => execCall({ name: 'edit-file', args: { file_path: 'src/a.js' }, agent })

    await ctrl.onPostExecute(edit(), failResult('Error: first attempt fails'))
    const decision = await ctrl.onPostExecute(edit(), okResult('edited'))

    expect(decision).toBeDefined()
    expect(decision.kind).toBe('block')
    expect(decision.info.code).toBe('CHECK_FAILED')
    const feedback = decision.feedback[0].text
    expect(feedback).toContain('VerificationGate')
    expect(feedback).toContain('src/a.js:12:5')
    expect(feedback).toContain('FAIL src/x.spec.js')
    expect(feedback).not.toContain('node_modules')
    expect(feedback).not.toContain('at Foo')
    expect(feedback).not.toContain('\u001b')
    expect(feedback.length).toBeLessThanOrEqual(1500 + 400)
    expect(stub.retainCalls().length).toBe(retainsBefore)

    const records = ctrl.trace.read('s2-b')
    expect(records.some(record => record.phase === 'verify-fail' && record.checkStatus === 'FAIL')).toBe(true)
    expect(spawn.commands[0].command).toContain('test-cmd')
    expect(spawn.commands[0].command).toContain('"src/a.js"')
  })
})
