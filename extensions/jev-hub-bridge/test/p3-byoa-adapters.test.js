import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CliAgentAdapter } from '../src/executors/cli-agent-adapter.js'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'
import { CodexAdapter } from '../src/executors/adapters/codex.js'
import { OpenCodeAdapter } from '../src/executors/adapters/opencode.js'
import { GeminiCliAdapter } from '../src/executors/adapters/gemini-cli.js'
import { AntigravityAdapter } from '../src/executors/adapters/antigravity.js'
import { ExecutorRegistry, createDefaultRegistry } from '../src/executors/registry.js'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p3-byoa-'))

test.after(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

function writeFakeCli(name, source) {
  const filePath = path.join(tempRoot, name)
  fs.writeFileSync(filePath, source, 'utf8')
  return filePath
}

const fakeClaude = writeFakeCli('fake-claude.mjs', `
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('2.1.12 (Claude Code)')
  process.exit(0)
}
const mode = process.env.FAKE_MODE || 'ok'
if (mode === 'fail') {
  console.error('claude fatal error: bad token')
  process.exit(2)
}
if (mode === 'hang') {
  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'working...' }] } }))
  setInterval(() => {}, 1000)
} else if (mode === 'chunked') {
  const line1 = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'split-ok' }] } })
  const mid = Math.floor(line1.length / 2)
  process.stdout.write(line1.slice(0, mid))
  setTimeout(() => {
    process.stdout.write(line1.slice(mid) + '\\n')
    console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'done', usage: { input_tokens: 4, output_tokens: 6 } }))
    process.exit(0)
  }, 40)
} else {
  fs.writeFileSync(path.join(process.cwd(), 'cwd-proof.txt'), process.cwd(), 'utf8')
  console.log(JSON.stringify({ type: 'system', subtype: 'init', cwd: process.cwd() }))
  console.log(JSON.stringify({
    type: 'assistant',
    message: {
      content: [
        { type: 'text', text: 'Creating file now' },
        { type: 'tool_use', id: 'tu_1', name: 'Write', input: { file_path: 'src/hello.js', content: 'export const x = 1' } },
      ],
    },
  }))
  console.log(JSON.stringify({
    type: 'user',
    message: {
      content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: 'wrote src/hello.js', is_error: false }],
    },
  }))
  console.log(JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'All done',
    total_cost_usd: 0.0042,
    usage: { input_tokens: 120, output_tokens: 45, cache_read_input_tokens: 10 },
  }))
}
`)

const fakeCodex = writeFakeCli('fake-codex.mjs', `
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('codex-cli 0.24.0')
  process.exit(0)
}
if (args[0] !== 'exec' || !args.includes('--json')) {
  console.error('expected codex exec --json')
  process.exit(3)
}
fs.writeFileSync(path.join(process.cwd(), 'codex-cwd.txt'), process.cwd(), 'utf8')
console.log(JSON.stringify({ type: 'thread.started', thread_id: 'th-1' }))
console.log(JSON.stringify({ type: 'turn.started' }))
console.log(JSON.stringify({ type: 'item.started', item: { id: 'cmd_1', type: 'command_execution', command: 'npm test' } }))
console.log(JSON.stringify({ type: 'item.completed', item: { id: 'cmd_1', type: 'command_execution', command: 'npm test', exit_code: 0, aggregated_output: 'ok' } }))
console.log(JSON.stringify({ type: 'item.completed', item: { id: 'fc_1', type: 'file_change', status: 'completed', changes: [{ path: 'lib/app.js', kind: 'add' }] } }))
console.log(JSON.stringify({ type: 'item.completed', item: { id: 'msg_1', type: 'agent_message', text: 'Codex finished task' } }))
console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 200, cached_input_tokens: 50, output_tokens: 80 } }))
`)

const fakeOpenCode = writeFakeCli('fake-opencode.mjs', `
const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('opencode 1.3.0')
  process.exit(0)
}
if (process.env.FAKE_MODE === 'text') {
  console.log('OpenCode plain line 1')
  console.log('OpenCode plain line 2')
  process.exit(0)
}
console.log(JSON.stringify({ type: 'text', part: { type: 'text', text: 'Editing module' } }))
console.log(JSON.stringify({
  type: 'tool_use',
  part: {
    tool: 'edit',
    callID: 'oc_1',
    state: { status: 'completed', input: { filePath: 'src/mod.js' }, output: 'patched' },
  },
}))
console.log(JSON.stringify({
  type: 'step_finish',
  part: { reason: 'stop', cost: 0.002, tokens: { input: 90, output: 30, cache: { read: 15, write: 0 } } },
}))
`)

const fakeGemini = writeFakeCli('fake-gemini.mjs', `
const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('gemini 0.9.5')
  process.exit(0)
}
console.log(JSON.stringify({ type: 'init', session_id: 'g-1', model: 'gemini-2.5-pro' }))
console.log(JSON.stringify({ type: 'message', role: 'user', content: 'echoed prompt' }))
console.log(JSON.stringify({ type: 'message', role: 'assistant', content: 'Applying patch via Gemini' }))
console.log(JSON.stringify({ type: 'tool_use', tool_name: 'write_file', tool_id: 'gm_1', parameters: { file_path: 'docs/notes.md', content: 'hi' } }))
console.log(JSON.stringify({ type: 'tool_result', tool_name: 'write_file', tool_id: 'gm_1', status: 'success', output: 'ok' }))
console.log(JSON.stringify({
  type: 'result',
  status: 'success',
  response: 'Gemini completed',
  stats: { input_tokens: 150, output_tokens: 60, total_tokens: 210, cached: 25 },
}))
`)

const fakeAntigravity = writeFakeCli('fake-agy.mjs', `
const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('agy 2.0.0')
  process.exit(0)
}
if (args[0] !== '-p' || args[2] !== '--output-format' || args[3] !== 'stream-json') {
  console.error('unexpected arguments ' + JSON.stringify(args))
  process.exit(1)
}
const usage = { input_tokens: 80, output_tokens: 25, thinking_tokens: 0, cache_read_tokens: 10, total_tokens: 105 }
const ok = args[1] !== 'Fail'
console.log(JSON.stringify({ event: 'init', init: { cwd: process.cwd(), tools: ['write_to_file'], permission_mode: 'request-review' } }))
console.log(JSON.stringify({ event: 'step_update', step_update: { step_index: 0, state: 'DONE', step_type: 'user_input' } }))
console.log(JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'Antigravity patching app', usage } }))
console.log(JSON.stringify({ event: 'step_update', step_update: { step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'echo hi' }, output: 'hi' } } }))
console.log(JSON.stringify({ event: 'result', result: { status: ok ? 'SUCCESS' : 'ERROR', ...(ok ? {} : { error: 'model refused' }), usage } }))
`)

test('ExecutorRegistry registers 5 adapters, declares hardCap=false, and supports detectAll()', async () => {
  const registry = createDefaultRegistry({
    'claude-code': { binary: fakeClaude },
    codex: { command: [process.execPath, fakeCodex] },
    opencode: { binary: fakeOpenCode },
    'gemini-cli': { binary: 'nonexistent-gemini-binary-for-test-xyz' },
    antigravity: { binary: fakeAntigravity },
  })

  assert.equal(registry.has('claude-code'), true)
  assert.equal(registry.has('codex'), true)
  assert.equal(registry.has('opencode'), true)
  assert.equal(registry.has('gemini-cli'), true)
  assert.equal(registry.has('antigravity'), true)
  assert.equal(registry.has('unknown-agent'), false)
  assert.equal(registry.list().length, 5)

  for (const adapter of registry.list()) {
    const cap = registry.budgetCapability(adapter.id)
    assert.equal(cap.hardCap, false, `${adapter.id} must declare hardCap: false`)
    assert.equal(cap.usageSignal, true, `${adapter.id} supports usageSignal`)
    assert.ok(typeof cap.reason === 'string' && cap.reason.length > 0)
  }

  const unknownCap = registry.budgetCapability('missing-adapter')
  assert.equal(unknownCap.hardCap, false)
  assert.equal(unknownCap.usageSignal, false)

  const detected = await registry.detectAll()
  assert.equal(detected.length, 5)
  const byId = Object.fromEntries(detected.map((d) => [d.id, d]))

  assert.equal(byId['claude-code'].available, true)
  assert.equal(byId['claude-code'].version, '2.1.12 (Claude Code)')
  assert.equal(byId['claude-code'].binaryPath, path.resolve(fakeClaude))

  assert.equal(byId.codex.available, true)
  assert.equal(byId.codex.version, 'codex-cli 0.24.0')
  assert.equal(byId.codex.binaryPath, path.resolve(fakeCodex))

  assert.equal(byId.opencode.available, true)
  assert.equal(byId.opencode.version, 'opencode 1.3.0')

  assert.equal(byId['gemini-cli'].available, false)
  assert.equal(byId['gemini-cli'].version, null)
  assert.equal(byId['gemini-cli'].binaryPath, null)

  assert.equal(byId.antigravity.available, true)
  assert.equal(byId.antigravity.version, 'agy 2.0.0')
})

test('claude-code adapter runs in cwd and normalizes message, tool, file-write, usage, done', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-claude-'))
  const adapter = new ClaudeCodeAdapter({ binary: fakeClaude })
  const streamed = []

  const handle = adapter.start({
    cwd: workDir,
    prompt: 'Write hello.js',
    onEvent: (ev) => streamed.push(ev),
  })
  assert.ok(Number.isInteger(handle.pid) && handle.pid > 0)

  const result = await handle.exitPromise
  assert.equal(result.ok, true)
  assert.equal(result.code, 0)
  assert.equal(result.cancelled, false)
  assert.equal(fs.readFileSync(path.join(workDir, 'cwd-proof.txt'), 'utf8'), workDir)

  assert.equal(streamed.some((e) => e.type === 'message' && e.text === 'Creating file now'), true)
  assert.equal(streamed.some((e) => e.type === 'tool' && e.name === 'Write' && e.status === 'started' && e.callId === 'tu_1'), true)
  assert.equal(streamed.some((e) => e.type === 'tool' && e.status === 'completed' && e.callId === 'tu_1'), true)
  assert.equal(streamed.some((e) => e.type === 'file-write' && e.path === 'src/hello.js' && e.action === 'write'), true)
  assert.equal(streamed.some((e) => e.type === 'usage' && e.inputTokens === 120 && e.outputTokens === 45 && e.totalTokens === 165 && e.costUsd === 0.0042), true)
  assert.equal(streamed.some((e) => e.type === 'done' && e.reason === 'success'), true)
})

test('codex adapter parses exec --json events including file_change and usage', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-codex-'))
  const adapter = new CodexAdapter({ command: [process.execPath, fakeCodex] })
  const events = []

  const handle = adapter.start({ cwd: workDir, prompt: 'Implement app', onEvent: (e) => events.push(e) })
  const result = await handle.exitPromise
  assert.equal(result.ok, true)
  assert.equal(fs.readFileSync(path.join(workDir, 'codex-cwd.txt'), 'utf8'), workDir)

  assert.equal(events.some((e) => e.type === 'tool' && e.name === 'command_execution' && e.status === 'started'), true)
  assert.equal(events.some((e) => e.type === 'tool' && e.name === 'command_execution' && e.status === 'completed'), true)
  assert.equal(events.some((e) => e.type === 'file-write' && e.path === 'lib/app.js' && e.action === 'create'), true)
  assert.equal(events.some((e) => e.type === 'message' && e.text === 'Codex finished task'), true)
  assert.equal(events.some((e) => e.type === 'usage' && e.inputTokens === 200 && e.outputTokens === 80 && e.cacheReadTokens === 50), true)
  assert.equal(events.some((e) => e.type === 'done' && e.reason === 'turn.completed'), true)
})

test('opencode adapter supports both JSON format and plain-text fallback', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-opencode-'))
  const adapter = new OpenCodeAdapter({ binary: fakeOpenCode, allowedModels: null })

  const jsonEvents = []
  const r1 = await adapter.start({ cwd: workDir, prompt: 'Patch mod.js', onEvent: (e) => jsonEvents.push(e) }).exitPromise
  assert.equal(r1.ok, true)
  assert.equal(jsonEvents.some((e) => e.type === 'message' && e.text === 'Editing module'), true)
  assert.equal(jsonEvents.some((e) => e.type === 'tool' && e.name === 'edit' && e.callId === 'oc_1'), true)
  assert.equal(jsonEvents.some((e) => e.type === 'file-write' && e.path === 'src/mod.js' && e.action === 'edit'), true)
  assert.equal(jsonEvents.some((e) => e.type === 'usage' && e.inputTokens === 90 && e.outputTokens === 30 && e.costUsd === 0.002), true)
  assert.equal(jsonEvents.some((e) => e.type === 'done' && e.reason === 'stop'), true)

  const textEvents = []
  const r2 = await adapter.start({
    cwd: workDir,
    prompt: 'Plain text test',
    env: { FAKE_MODE: 'text' },
    onEvent: (e) => textEvents.push(e),
  }).exitPromise
  assert.equal(r2.ok, true)
  assert.deepEqual(
    textEvents.filter((e) => e.type === 'message').map((e) => e.text),
    ['OpenCode plain line 1', 'OpenCode plain line 2'],
  )
  assert.equal(textEvents.some((e) => e.type === 'done' && e.exitCode === 0), true)
})

test('gemini-cli adapter parses stream-json events and filters echoed user prompt', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-gemini-'))
  const adapter = new GeminiCliAdapter({ binary: fakeGemini })
  const events = []

  const det = await adapter.detect()
  assert.equal(det.available, true)
  assert.equal(det.version, 'gemini 0.9.5')

  const result = await adapter.start({ cwd: workDir, prompt: 'Write notes', onEvent: (e) => events.push(e) }).exitPromise
  assert.equal(result.ok, true)
  assert.equal(events.some((e) => e.text === 'echoed prompt'), false)
  assert.equal(events.some((e) => e.type === 'message' && e.text === 'Applying patch via Gemini'), true)
  assert.equal(events.some((e) => e.type === 'tool' && e.name === 'write_file' && e.status === 'started'), true)
  assert.equal(events.some((e) => e.type === 'tool' && e.name === 'write_file' && e.status === 'completed'), true)
  assert.equal(events.some((e) => e.type === 'file-write' && e.path === 'docs/notes.md' && e.action === 'write'), true)
  assert.equal(events.some((e) => e.type === 'usage' && e.inputTokens === 150 && e.outputTokens === 60 && e.totalTokens === 210 && e.cacheReadTokens === 25), true)
  assert.equal(events.some((e) => e.type === 'done' && e.text === 'Gemini completed'), true)
})

test('antigravity adapter detects agy CLI and normalizes message, tool, file-write, usage, done', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-agy-'))
  const adapter = new AntigravityAdapter({ binary: fakeAntigravity })
  const events = []

  const det = await adapter.detect()
  assert.equal(det.available, true)
  assert.equal(det.version, 'agy 2.0.0')

  const result = await adapter.start({ cwd: workDir, prompt: 'Update UI', onEvent: (e) => events.push(e) }).exitPromise
  assert.equal(result.ok, true)
  assert.equal(events.some((e) => e.type === 'message' && e.text === 'Antigravity patching app'), true)
  assert.equal(events.some((e) => e.type === 'tool' && e.name === 'run_command' && e.output === 'hi'), true)
  assert.deepEqual(events.filter((e) => e.type === 'usage').map((e) => e.totalTokens), [105], 'usage is counted once')
  assert.equal(events.some((e) => e.type === 'done' && e.reason === 'completed'), true)

  const failed = []
  await adapter.start({ cwd: workDir, prompt: 'Fail', onEvent: (e) => failed.push(e) }).exitPromise
  assert.equal(failed.some((e) => e.type === 'error' && e.message === 'model refused'), true)
})

test('cancel() terminates running adapter process cleanly and marks cancelled=true', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-cancel-'))
  const adapter = new ClaudeCodeAdapter({ binary: fakeClaude, cancelGraceMs: 200 })
  const events = []

  const handle = adapter.start({
    cwd: workDir,
    prompt: 'Hang until cancelled',
    env: { FAKE_MODE: 'hang' },
    onEvent: (e) => events.push(e),
  })

  await new Promise((resolve) => {
    const check = setInterval(() => {
      if (events.some((e) => e.type === 'message')) {
        clearInterval(check)
        resolve()
      }
    }, 15)
  })

  const result = await handle.cancel()
  assert.equal(result.cancelled, true)
  assert.equal(result.ok, false)
  assert.equal(await handle.exitPromise, result)
})

test('non-zero exit emits normalized error event and resolves ok=false', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-fail-'))
  const adapter = new ClaudeCodeAdapter({ binary: fakeClaude })
  const events = []

  const result = await adapter.start({
    cwd: workDir,
    prompt: 'Fail on purpose',
    env: { FAKE_MODE: 'fail' },
    onEvent: (e) => events.push(e),
  }).exitPromise

  assert.equal(result.ok, false)
  assert.equal(result.code, 2)
  assert.equal(result.cancelled, false)
  assert.match(result.stderrTail, /bad token/)
  const errEv = events.find((e) => e.type === 'error')
  assert.ok(errEv)
  assert.equal(errEv.exitCode, 2)
  assert.match(errEv.message, /bad token/)
})

test('line buffering reconstructs chunked JSON lines and rejects invalid cwd', async () => {
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-chunk-'))
  const adapter = new ClaudeCodeAdapter({ binary: fakeClaude })

  assert.throws(() => adapter.start({ cwd: path.join(tempRoot, 'does-not-exist'), prompt: 'hi' }), (e) => e.code === 'INVALID_CWD')
  assert.throws(() => adapter.start({ cwd: 'relative/path', prompt: 'hi' }), (e) => e.code === 'INVALID_CWD')

  const events = []
  const res = await adapter.start({
    cwd: workDir,
    prompt: 'Chunk test',
    env: { FAKE_MODE: 'chunked' },
    onEvent: (e) => events.push(e),
  }).exitPromise

  assert.equal(res.ok, true)
  assert.equal(events.some((e) => e.type === 'message' && e.text === 'split-ok'), true)
  assert.equal(events.some((e) => e.type === 'done' && e.reason === 'success'), true)

  const base = new CliAgentAdapter({ id: 'base-check', binary: fakeClaude, budgetCapability: { hardCap: true } })
  assert.equal(base.budgetCapability.hardCap, false, 'CliAgentAdapter forces hardCap=false for external CLIs')

  const reg = new ExecutorRegistry()
  assert.throws(() => reg.register({ id: 'bad' }), TypeError)
})

test('Windows .cmd npm shim resolves to Node entrypoint and runs cleanly with shell=false', { skip: process.platform !== 'win32' }, async () => {
  const shimDir = fs.mkdtempSync(path.join(tempRoot, 'win-shim-'))
  const workDir = fs.mkdtempSync(path.join(tempRoot, 'wt-shim-'))
  const jsTarget = path.join(shimDir, 'shim-cli.mjs')
  const cmdShim = path.join(shimDir, 'fake-shim.cmd')

  fs.writeFileSync(jsTarget, `
const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('shim-cli 1.0.0')
  process.exit(0)
}
console.log(JSON.stringify({ type: 'message', text: 'shim executed ok' }))
console.log(JSON.stringify({ type: 'done', reason: 'completed' }))
`, 'utf8')
  fs.writeFileSync(cmdShim, `@ECHO off\r\n"%dp0%\\shim-cli.mjs" %*\r\n`, 'utf8')

  const adapter = new AntigravityAdapter({ binary: cmdShim })
  const det = await adapter.detect()
  assert.equal(det.available, true)
  assert.equal(det.version, 'shim-cli 1.0.0')

  const events = []
  const res = await adapter.start({ cwd: workDir, prompt: 'Run shim', onEvent: (e) => events.push(e) }).exitPromise
  assert.equal(res.ok, true)
  assert.equal(events.some((e) => e.type === 'message' && e.text === 'shim executed ok'), true)
})
