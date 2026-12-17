/**
 * Unit coverage for the sandbox pieces: signature stability, secret scrubbing
 * (patterns + entropy false-positive guards + .env matching), trace store,
 * log pruning, config resolution (fail-loud), and the Cordis listener wiring.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { errorSignature, normalizeFailure } from '../src/signature.js'
import { collectEnvValues, redactSecrets, shannonEntropy } from '../src/scrubber.js'
import { TraceStore } from '../src/trace.js'
import { pruneFailureLog, runVerification } from '../src/verification.js'
import { apply, resolveConfig } from '../src/index.js'
import { VerifiedLoopController } from '../src/loop.js'
import { baseConfig, execCall, failResult, fakeAgent, fakeSpawn, okResult, startStubHindsight, userMessages } from './helpers.js'

describe('signature normalization', () => {
  it('is stable across volatile tokens (numbers, versions, timestamps, hex)', () => {
    const a = normalizeFailure({ content: [{ type: 'text', text: 'Expected 5 received 3 in build 1.2.3 at 2026-12-17T10:00:00Z id abc123def456' }] })
    const b = normalizeFailure({ content: [{ type: 'text', text: 'Expected 9 received 12 in build 4.5.6 at 2026-12-18T11:30:00Z id 00ff11ee2233' }] })
    expect(a).toBe(b)
    expect(errorSignature({ content: a })).toBe(errorSignature({ content: b }))
  })

  it('separates genuinely different failures', () => {
    const a = errorSignature({ error: { name: 'ToolError', code: 'TYPE_ERROR' }, content: [{ text: 'x is not a function' }] })
    const b = errorSignature({ error: { name: 'ToolError', code: 'ENOENT' }, content: [{ text: 'no such file' }] })
    expect(a).not.toBe(b)
  })

  it('falls back to error.reason and stable defaults', () => {
    // name/code keep their case (stable identity); only the volatile line lowercases.
    expect(normalizeFailure({ error: { name: 'HarnessError', code: 'DENIED', reason: 'Policy said no' } })).toContain('HarnessError:DENIED:policy said no')
    expect(normalizeFailure({})).toBe('ToolError:unknown:')
  })
})

describe('secret scrubber', () => {
  it('redacts every supported pattern', () => {
    const samples = [
      ['sk-test-fake-1234567890', '[REDACTED:api-key]'],
      ['ghp_' + 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8', '[REDACTED:github-token]'],
      ['AKIAIOSFODNN7EXAMPLE', '[REDACTED:aws-key]'],
      ['xoxb-123456789012-abcdef', '[REDACTED:slack-token]'],
      ['Bearer abcdefgh.ijklmnop.qrstuv', '[REDACTED:bearer]'],
    ]
    for (const [input, expected] of samples) {
      const { value, redactionCount } = redactSecrets(input)
      expect(value).toContain(expected)
      expect(value).not.toContain(input)
      expect(redactionCount).toBeGreaterThan(0)
    }
  })

  it('redacts credential assignments but keeps the key name', () => {
    const { value } = redactSecrets('password: hunter2cannotguess token = 42')
    expect(value).toContain('password=[REDACTED:credential-assignment]')
    expect(value).toContain('token=[REDACTED:credential-assignment]')
    expect(value).not.toContain('hunter2')
  })

  it('guards against false positives on ordinary text', () => {
    const text = 'the quick brown fox jumps over the lazy dog near the riverbank; internationalization is long but ordinary'
    const { value, redactionCount } = redactSecrets(text)
    expect(value).toBe(text)
    expect(redactionCount).toBe(0)
  })

  it('redacts high-entropy tokens only', () => {
    expect(shannonEntropy('aaaaaaaa')).toBeLessThan(4)
    const { value } = redactSecrets('dump: Zx9Kp2LmQ7Rt4Wv8Ns1BcDe end')
    expect(value).toContain('[REDACTED:high-entropy]')
    expect(value).not.toContain('Zx9Kp2LmQ7Rt4Wv8Ns1BcDe')
  })

  it('matches .env values from a repository root', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'vloop-env-'))
    try {
      writeFileSync(path.join(repo, '.env'), 'API_TOKEN=SUPERSECRETVALUE123\nSHORT=abc\n')
      expect(collectEnvValues(repo)).toEqual(['SUPERSECRETVALUE123'])
      const { value } = redactSecrets('leaked SUPERSECRETVALUE123 here', { repoRoot: repo })
      expect(value).toBe('leaked [REDACTED:env] here')
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })

  it('walks arrays and objects recursively, passes other types through', () => {
    const { value } = redactSecrets({ a: ['sk-live-abcdefgh12345678'], b: 42, c: null })
    expect(value.a[0]).toBe('[REDACTED:api-key]')
    expect(value.b).toBe(42)
    expect(value.c).toBeNull()
  })
})

describe('trace store', () => {
  it('round-trips records and sanitizes session ids', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-tr-'))
    try {
      const store = new TraceStore({ traceDir: dir, retentionDays: 7 })
      store.append('ses/sion:1', { phase: 'tool-fail', n: 1 })
      store.append('ses/sion:1', { phase: 'tool-ok', n: 2 })
      expect(store.fileFor('ses/sion:1')).toBe(path.join(dir, 'ses_sion_1.jsonl'))
      const records = store.read('ses/sion:1')
      expect(records).toHaveLength(2)
      expect(records[0].phase).toBe('tool-fail')
      expect(store.read('missing')).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('purges files older than the retention window', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-pr-'))
    try {
      const store = new TraceStore({ traceDir: dir, retentionDays: 7, now: () => Date.now() })
      store.append('old', { a: 1 })
      store.append('new', { a: 2 })
      const oldFile = store.fileFor('old')
      const past = new Date(Date.now() - 30 * 86_400_000)
      utimesSync(oldFile, past, past)
      expect(store.purgeExpired()).toEqual(['old.jsonl'])
      expect(store.read('new')).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('verification', () => {
  it('prunes stacks, dependency noise, and ANSI while keeping file:line signals', () => {
    const pruned = pruneFailureLog('\u001b[31mFAIL x\u001b[39m\n  at Foo (node:internal)\nsrc/a.js:12:5 TypeError: boom\nnode_modules/jest error\n', 4000)
    expect(pruned).toContain('FAIL x')
    expect(pruned).toContain('src/a.js:12:5')
    expect(pruned).not.toContain('at Foo')
    expect(pruned).not.toContain('node_modules')
    expect(pruned).not.toContain('\u001b')
  })

  it('caps oversized logs head/tail', () => {
    const filler = Array.from({ length: 200 }, (_, index) => `Error: filler line ${index} with padding text`).join('\n')
    const pruned = pruneFailureLog(filler, 500)
    expect(pruned.length).toBeLessThanOrEqual(700)
    expect(pruned).toContain('pruned')
  })

  it('substitutes the {files} template and propagates exit codes', async () => {
    const spawn = fakeSpawn(3, 'boom output')
    const result = await runVerification({
      commandTemplate: 'pnpm vitest related {files} --run',
      files: ['src/a.js', 'src/b.js'],
      cwd: process.cwd(),
      spawnImpl: spawn.impl,
    })
    expect(result.exitCode).toBe(3)
    expect(result.output).toBe('boom output')
    expect(spawn.commands[0].command).toBe('pnpm vitest related "src/a.js" "src/b.js" --run')
  })

  it('resolves a spawn failure to exit code -1 instead of throwing', async () => {
    const result = await runVerification({
      commandTemplate: 'nope {files}',
      files: [],
      cwd: process.cwd(),
      spawnImpl: () => { throw new Error('ENOENT') },
    })
    expect(result.exitCode).toBe(-1)
    expect(result.output).toContain('spawn failed')
  })
})

describe('resolveConfig', () => {
  const savedEnv = { ...process.env }
  afterEach(() => {
    for (const key of Object.keys(process.env)) if (key.startsWith('VLOOP_')) delete process.env[key]
    Object.assign(process.env, savedEnv)
  })

  it('defaults to the sandbox-safe settings', () => {
    const config = resolveConfig({})
    expect(config.verifyMode).toBe('on-edit')
    expect(config.breakerThreshold).toBe(3)
    expect(config.hindsight.bank).toBe('coding-agent::sandbox-test')
    expect(config.hindsight.apiUrl).toBe('http://127.0.0.1:9077')
    expect(config.traceDir).toBe('.dsh/verified-loop/traces')
    // Production callers (hook adapters, OpenCode plugin) do not inject a
    // clock — the resolved config must carry a callable default.
    expect(typeof config.now).toBe('function')
    expect(Number.isFinite(config.now())).toBe(true)
  })

  it('lets VLOOP_* env override the patch config', () => {
    process.env.VLOOP_VERIFY_MODE = 'off'
    process.env.VLOOP_BREAKER_THRESHOLD = '5'
    process.env.VLOOP_SANDBOX_BANK = 'coding-agent::other-sandbox'
    const config = resolveConfig({ verifyMode: 'on-edit', breakerThreshold: 3 })
    expect(config.verifyMode).toBe('off')
    expect(config.breakerThreshold).toBe(5)
    expect(config.hindsight.bank).toBe('coding-agent::other-sandbox')
  })

  it('fails loud on misconfiguration', () => {
    expect(() => resolveConfig({ verifyMode: 'sometimes' })).toThrow(/VLOOP_VERIFY_MODE/)
    expect(() => resolveConfig({ breakerScope: 'whatever' })).toThrow(/VLOOP_BREAKER_SCOPE/)
    process.env.VLOOP_BREAKER_THRESHOLD = 'abc'
    expect(() => resolveConfig({})).toThrow(/positive integer/)
  })
})

describe('controller snapshot/restore', () => {
  it('round-trips breaker and session state through JSON', async () => {
    const stub = await startStubHindsight()
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-snap-'))
    try {
      const config = baseConfig({ traceDir: dir, apiUrl: stub.url, recallEnabled: true, verifyMode: 'on-edit', verifyCommand: 'v {files}', spawnImpl: fakeSpawn(0, 'ok').impl })
      const controller = new VerifiedLoopController(config)
      const agent = fakeAgent('sSnap')
      const edit = () => execCall({ name: 'edit-file', args: { file_path: 'src/a.js' }, agent })
      await controller.onPostExecute(edit(), failResult('Error: snapshot seed failure 1'))
      await controller.recallInjection('sSnap', userMessages('prompt one'))
      const snapshot = JSON.parse(JSON.stringify(controller.snapshot()))
      const restored = new VerifiedLoopController(config)
      restored.restore(snapshot)
      expect(restored.status().pendingPromotions).toBe(controller.status().pendingPromotions)
      // The restored breaker still denies at the threshold.
      for (let attempt = 2; attempt <= 3; attempt++) {
        await restored.onPostExecute(edit(), failResult(`Error: snapshot seed failure ${attempt}`))
      }
      const denied = await restored.onPreExecute(edit())
      expect(denied?.kind).toBe('deny')
      // Session bookkeeping survived: the same prompt does not re-inject.
      expect(await restored.recallInjection('sSnap', userMessages('prompt one'))).toBeNull()
    } finally {
      await stub.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Cordis listener wiring', () => {
  function fakeCtx() {
    const listeners = new Map()
    return {
      listeners,
      logger: { info() {} },
      on(name, listener) {
        listeners.set(name, listener)
        return () => true
      },
    }
  }

  it('registers the four native listeners and passes non-tripped calls through', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-wire-'))
    try {
      const ctx = fakeCtx()
      apply(ctx, baseConfig({ traceDir: dir, recallEnabled: false }))
      expect([...ctx.listeners.keys()].sort()).toEqual(['agent/created', 'agent/pre-step', 'tools/post-execute', 'tools/pre-execute'])

      let nextCalled = 0
      const exec = execCall({ name: 'read-file' })
      await ctx.listeners.get('tools/pre-execute')(exec, async () => { nextCalled++; return { kind: 'allow' } })
      await ctx.listeners.get('tools/post-execute')(exec, okResult(), async () => { nextCalled++; return { kind: 'accept' } })
      expect(nextCalled).toBe(2)

      const stepDecision = { kind: 'enter', messages: userMessages('hello') }
      const stepped = await ctx.listeners.get('agent/pre-step')({ agent: fakeAgent('sW'), messages: stepDecision.messages }, async () => stepDecision)
      expect(stepped).toEqual(stepDecision)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('denies through the pre-execute listener once the breaker trips (next never runs)', async () => {
    const stub = await startStubHindsight()
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-wire2-'))
    try {
      const ctx = fakeCtx()
      apply(ctx, baseConfig({ traceDir: dir, apiUrl: stub.url, recallEnabled: false }))
      const agent = fakeAgent('sWire2')
      const post = ctx.listeners.get('tools/post-execute')
      for (let attempt = 1; attempt <= 3; attempt++) {
        await post(execCall({ name: 'flake-tool', agent }), failResult(`Error: wired failure ${attempt}`), async () => ({ kind: 'accept' }))
      }
      let nextCalled = false
      const denied = await ctx.listeners.get('tools/pre-execute')(execCall({ name: 'flake-tool', agent }), async () => { nextCalled = true; return { kind: 'allow' } })
      expect(denied.kind).toBe('deny')
      expect(denied.info.code).toBe('REPEAT_FAILURE')
      expect(nextCalled).toBe(false)
      expect(stub.retainCalls().length).toBe(0)
    } finally {
      await stub.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('re-injects recall after agent/created source=compact and appends it to the step', async () => {
    const stub = await startStubHindsight({ recallItems: [{ content: 'remembered lesson' }] })
    const dir = mkdtempSync(path.join(tmpdir(), 'vloop-wire3-'))
    try {
      const ctx = fakeCtx()
      apply(ctx, baseConfig({ traceDir: dir, apiUrl: stub.url, recallEnabled: true }))
      const agent = fakeAgent('sWire3')
      ctx.listeners.get('agent/created')({ agent, source: 'compact' })
      const messages = userMessages('post-compaction prompt')
      const decision = await ctx.listeners.get('agent/pre-step')({ agent, messages }, async () => ({ kind: 'enter', messages }))
      expect(decision.kind).toBe('enter')
      expect(decision.messages).toHaveLength(2)
      expect(decision.messages[1].source.kind).toBe('verified-loop-recall')
      expect(decision.messages[1].content[0].text).toContain('remembered lesson')
    } finally {
      await stub.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
