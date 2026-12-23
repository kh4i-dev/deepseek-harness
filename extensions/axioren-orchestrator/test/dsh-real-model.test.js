import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine, buildDshPrompt } from '../src/engine.js'
import {
  DshExecutor,
  isValidDshWorkerModel,
  parseHeadlessStream,
  readHeadlessOutput,
  summarizeHeadlessText,
} from '../src/dsh-executor.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'
import { dshAgentLoopAvailability, probeAdapter } from '../src/adapter-registry.js'
import { createBridgeEnginePorts } from '../src/command-plane/bridge-engine.js'
import { buildOrchestrationProjection } from '../src/projection.js'

function mkRoot(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  return root
}

function makeDirs(root) {
  const work = path.join(root, 'work')
  const bridgeHome = path.join(root, 'bridge')
  const workRoot = path.join(root, 'work-root')
  const dshHome = path.join(bridgeHome, 'dsh-worker')
  for (const dir of [work, bridgeHome, workRoot, dshHome]) fs.mkdirSync(dir, { recursive: true })
  const isolation = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: dshHome, AXIO_AGENTS_HOME: path.join(bridgeHome, 'agents') },
    scratchRoot: bridgeHome,
    ensureDir: true,
  }))
  return { work, bridgeHome, workRoot, dshHome, isolation }
}

function writeBasePatch(bridgeHome) {
  const file = path.join(bridgeHome, 'dsh-worker.patch.yml')
  fs.writeFileSync(file, [
    '- id: axioren-orchestrator',
    '  disabled: true',
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      nvidia-nim:',
    '        displayName: NVIDIA NIM',
    '        api: openai-completions',
    '        apiKeyEnv: NENE_KEY_NVIDIA',
    '        models:',
    '          - id: z-ai/glm-5.3-flash',
    '            name: GLM 5.3 Flash',
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    '    provider: nvidia-nim',
    '    model: z-ai/glm-5.3-flash',
    '',
  ].join('\n'), 'utf8')
  return file
}

function writeCli(dir, name, source) {
  const file = path.join(dir, name)
  fs.writeFileSync(file, source, 'utf8')
  return file
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error?.code === 'EPERM' }
}

async function waitUntil(fn, { timeoutMs = 8000, step = 25 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await fn()) return true
    await new Promise((resolve) => setTimeout(resolve, step))
  }
  return fn()
}

async function settle(engine) {
  for (let i = 0; i < 300; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

function makeEngine(root, dsh, { env = {}, isolation = null, dirs = null } = {}) {
  const home = path.join(root, 'store-home')
  fs.mkdirSync(home, { recursive: true })
  const store = new BridgeStore(home)
  store.load()
  const workDir = path.join(root, 'work')
  fs.mkdirSync(workDir, { recursive: true })
  const resolvedIsolation = isolation ?? { ok: true, scratchRoot: root, dshHome: path.join(root, 'dsh'), agentsHome: path.join(root, 'agents') }
  const engine = new BridgeEngine({
    store,
    dshExecutor: dsh,
    dirs: dirs ?? { workRoot: root, dshWork: workDir },
    isolation: resolvedIsolation,
    scratchRoot: root,
    env,
    log: () => {},
  })
  return { store, engine, workDir }
}

test('dsh worker: per-task model overlay lives in bridgeHome, overrides only the run and is removed on exit', async (t) => {
  const root = mkRoot(t, 'axio-dsh-model-')
  const { work, bridgeHome, workRoot, dshHome, isolation } = makeDirs(root)
  const basePatch = writeBasePatch(bridgeHome)
  const baseBefore = fs.readFileSync(basePatch, 'utf8')
  const cli = writeCli(root, 'fake-dsh-cli.mjs', `
import fs from 'node:fs'
const args = process.argv.slice(2)
const index = args.indexOf('--patch')
const patchPath = index >= 0 ? args[index + 1] : null
const patchText = patchPath && fs.existsSync(patchPath) ? fs.readFileSync(patchPath, 'utf8') : null
fs.writeFileSync('cli-observation.json', JSON.stringify({ args, patchPath, patchText, dshHome: process.env.DSH_HOME }))
console.log(JSON.stringify({ type: 'session', sessionId: 'sess-per-task' }))
console.log(JSON.stringify({ type: 'tool_call', callId: 'c1', tool: 'write', input: {} }))
console.log(JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 1, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }))
console.log(JSON.stringify({ type: 'final', text: 'ok', reason: 'stop' }))
`)
  const dsh = new DshExecutor({ cliEntry: cli, patchFile: basePatch, patchDir: bridgeHome, isolation, log: () => {} })
  assert.equal(dsh.modelConfigured, true)
  const run = dsh.spawn({ prompt: 'write it', cwd: work, workRoot, taskId: 't-model', model: 'nvidia/custom-model' })
  assert.equal(run.model, 'nvidia/custom-model')
  assert.equal(Array.isArray([...dsh.runPatches]), true)
  const perRunPatch = [...dsh.runPatches][0]
  assert.ok(perRunPatch.startsWith(bridgeHome), `per-run patch must live in bridgeHome, got ${perRunPatch}`)
  assert.notEqual(perRunPatch, basePatch)
  const exit = await run.exitPromise
  assert.equal(exit.code, 0)
  assert.equal(fs.existsSync(perRunPatch), false, 'per-run patch is deleted when the worker exits')
  assert.equal(dsh.runPatches.size, 0)
  assert.equal(fs.readFileSync(basePatch, 'utf8'), baseBefore, 'base worker patch is never edited')

  const observed = JSON.parse(fs.readFileSync(path.join(work, 'cli-observation.json'), 'utf8'))
  assert.equal(observed.patchPath, perRunPatch)
  assert.equal(observed.dshHome, dsh.isolation.dshHome)
  assert.ok(observed.args.includes('--profile'))
  assert.ok(observed.args.includes('headless'))
  assert.match(observed.patchText, /^    model: nvidia\/custom-model$/m)
  assert.match(observed.patchText, /disabled: true/)
})

test('dsh worker: invalid model ids are rejected before any patch YAML or spawn', async () => {
  assert.equal(isValidDshWorkerModel('nvidia/custom-model'), true)
  assert.equal(isValidDshWorkerModel('z-ai/glm-5.3-flash'), true)
  assert.equal(isValidDshWorkerModel('bad model'), false)
  assert.equal(isValidDshWorkerModel('z-ai/glm\n- id: axioren-orchestrator'), false)
  assert.equal(isValidDshWorkerModel('byoa:claude:opus'), false)

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dsh-invalid-'))
  try {
    const { work, bridgeHome, workRoot, isolation } = makeDirs(root)
    const basePatch = writeBasePatch(bridgeHome)
    const dsh = new DshExecutor({ cliEntry: path.join(root, 'missing-cli.mjs'), patchFile: basePatch, patchDir: bridgeHome, isolation, log: () => {} })
    assert.throws(
      () => dsh.spawn({ prompt: 'x', cwd: work, workRoot, model: 'z-ai/glm\n- id: axioren-orchestrator' }),
      (error) => error?.code === 'DSH_MODEL_INVALID',
    )
    assert.equal(fs.readdirSync(bridgeHome).filter((name) => name.startsWith('dsh-worker-run-')).length, 0)

    const spawns = []
    const engineDsh = {
      cliEntry: 'controlled',
      spawn(opts) { spawns.push(opts); return { pid: 1, exitPromise: new Promise(() => {}) } },
      isAlive: () => false,
      dispose: async () => {},
    }
    const { store, engine } = makeEngine(root, engineDsh, { env: {} })
    try {
      const accepted = engine.acceptGoal({
        goalId: 'g-invalid-model',
        text: 'invalid model task',
        parts: [{
          name: 'bad-model',
          complexity: 'focused',
          preferredAgent: 'dsh-agent-loop',
          spec: {
            description: 'write note',
            writes: [{ path: 'note.md', content: 'ok' }],
            dispatcher: { model: 'z-ai/glm\n- id: axioren-orchestrator\n  disabled: false' },
          },
        }],
      })
      await settle(engine)
      assert.equal(spawns.length, 0)
      assert.equal(accepted.tasks[0].status, 'blocked')
      assert.match(accepted.tasks[0].statusReason, /invalid model for dsh-agent-loop/)
      assert.equal(store.eventsSince(0, 1000).filter((e) => e.type === 'axio.task.dispatched').length, 0)
    } finally {
      await engine.stop()
      store.close()
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('dsh prompt: uses description + allowed writes + repair feedback; exact content only for pinned writes without description', () => {
  const described = buildDshPrompt({
    title: 'fallback title',
    spec: { description: 'Build the cart module using the existing money helper.', writes: [{ path: 'src/cart.js', content: 'export const x = 1', unpinned: true }] },
  })
  assert.match(described, /Build the cart module/)
  assert.match(described, /src\/cart\.js/)
  assert.doesNotMatch(described, /EXACT content/)
  assert.doesNotMatch(described, /===/)

  const pinned = buildDshPrompt({
    title: 'pinned',
    spec: { description: 'Implement it', writes: [{ path: 'out.txt', content: 'must be exact' }] },
  })
  assert.doesNotMatch(pinned, /EXACT content/, 'a description takes precedence over demanding exact content')
  assert.doesNotMatch(pinned, /must be exact/)

  const exact = buildDshPrompt({ title: 'faux task', spec: { writes: [{ path: 'out.txt', content: 'copy me' }] } })
  assert.match(exact, /out\.txt/)
  assert.match(exact, /EXACT content/)
  assert.match(exact, /copy me/)

  const unpinned = buildDshPrompt({ title: 'faux task', spec: { writes: [{ path: 'out.txt', content: 'loose', unpinned: true }] } })
  assert.match(unpinned, /out\.txt/)
  assert.doesNotMatch(unpinned, /EXACT content/)

  const repaired = buildDshPrompt({
    title: 'repair',
    spec: { description: 'Write the module', writes: [{ path: 'a.js', content: 'x' }] },
    verify: { results: [{ type: 'contains', path: 'a.js', ok: false, detail: 'missing export' }] },
  })
  assert.match(repaired, /REPAIR FEEDBACK/)
  assert.match(repaired, /verify:contains/)
  assert.match(repaired, /missing export/)
})

test('dsh dispatch: description prompt is sent, repair attempt gets feedback, model is recorded on dispatch', async (t) => {
  const root = mkRoot(t, 'axio-dsh-dispatch-')
  let attempt = 0
  const calls = []
  const dsh = {
    cliEntry: 'controlled',
    spawn(opts) {
      calls.push({ ...opts, at: Date.now() })
      attempt += 1
      fs.writeFileSync(path.join(opts.cwd, 'answer.md'), attempt === 1 ? 'wrong first' : 'correct answer', 'utf8')
      return { pid: 740000 + attempt, exitPromise: Promise.resolve({ code: 0, killed: false, timeoutMs: null, stdoutTail: '' }) }
    },
    isAlive: () => false,
    dispose: async () => {},
  }
  const { store, engine } = makeEngine(root, dsh, { env: {} })
  try {
    const accepted = engine.acceptGoal({
      goalId: 'g-dsh-prompt',
      text: 'repair flow',
      parts: [{
        name: 'answer',
        complexity: 'focused',
        preferredAgent: 'dsh-agent-loop',
        spec: {
          description: 'Write the final answer to answer.md.',
          model: 'nvidia/custom-model',
          writes: [{ path: 'answer.md', content: 'correct answer' }],
          verifyChecks: [{ type: 'contains', path: 'answer.md', text: 'correct answer' }],
        },
      }],
    })
    const task = accepted.tasks[0]
    const done = await waitUntil(() => task.status === 'done', { timeoutMs: 10000 })
    assert.equal(done, true, `task status=${task.status} reason=${task.statusReason}`)
    assert.equal(calls.length, 2, 'one initial attempt and one repair attempt')
    assert.equal(calls[0].model, 'nvidia/custom-model')
    assert.match(calls[0].prompt, /Write the final answer to answer\.md\./)
    assert.match(calls[0].prompt, /answer\.md/)
    assert.doesNotMatch(calls[0].prompt, /REPAIR FEEDBACK/)
    assert.match(calls[1].prompt, /REPAIR FEEDBACK/)
    assert.match(calls[1].prompt, /verify:contains/)

    const events = store.eventsSince(0, 5000)
    const dispatched = events.filter((e) => e.type === 'axio.task.dispatched' && e.taskId === task.taskId)
    assert.ok(dispatched.length >= 1)
    assert.equal(dispatched[0].payload.model, 'nvidia/custom-model')
    const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
    const projected = projection.tasks.find((x) => x.taskId === task.taskId)
    assert.equal(projected.requestedModel, 'nvidia/custom-model')
  } finally {
    await engine.stop()
    store.close()
  }
})

test('engine dsh repair: failed contains check tells the next attempt the missing text', async (t) => {
  const root = mkRoot(t, 'axio-dsh-contains-repair-')
  const calls = []
  const dsh = {
    cliEntry: 'controlled',
    spawn(opts) {
      calls.push(opts)
      fs.writeFileSync(path.join(opts.cwd, 'answer.txt'), calls.length === 1 ? 'draft-first' : 'contains final-required now', 'utf8')
      return { pid: 745000 + calls.length, outPath: '', exitPromise: Promise.resolve({ code: 0, killed: false, timedOut: false, timeoutMs: null, stdoutTail: '' }) }
    },
    isAlive: () => false,
    dispose: async () => {},
  }
  const { store, engine } = makeEngine(root, dsh, { env: {} })
  try {
    const accepted = engine.acceptGoal({
      goalId: 'g-dsh-contains-repair',
      text: 'repair missing text',
      parts: [{
        name: 'note',
        complexity: 'focused',
        preferredAgent: 'dsh-agent-loop',
        spec: {
          description: "Write answer.txt containing exactly 'draft-first'.",
          writes: [{ path: 'answer.txt', content: '', unpinned: true }],
          verifyChecks: [{ type: 'contains', path: 'answer.txt', text: 'final-required' }],
        },
      }],
    })
    const task = accepted.tasks[0]
    const done = await waitUntil(() => task.status === 'done', { timeoutMs: 10000 })
    assert.equal(done, true, `task status=${task.status} reason=${task.statusReason}`)
    assert.equal(calls.length, 2, 'the failed check triggered exactly one repair attempt')
    assert.match(calls[1].prompt, /REPAIR FEEDBACK/)
    assert.match(calls[1].prompt, /verify:contains/)
    assert.match(calls[1].prompt, /final-required/)
    const fails = store.eventsSince(0, 5000).filter((e) => e.type === 'axio.task.verify' && e.taskId === task.taskId)
      .flatMap((e) => e.payload?.results ?? []).filter((r) => r.ok === false)
    assert.equal(fails.length >= 1, true)
    assert.match(String(fails[0].detail), /final-required/)
  } finally {
    await engine.stop()
    store.close()
  }
})

test('headless output: streaming reader sums every step usage without relying on an 8KB tail', async (t) => {
  const root = mkRoot(t, 'axio-dsh-usage-read-')
  const file = path.join(root, 'dsh-output.log')
  const lines = [
    JSON.stringify({ type: 'session', sessionId: 'sess-usage' }),
    JSON.stringify({ type: 'thinking', text: 'padding '.repeat(2500) }),
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 30, totalTokens: 130 } }),
    JSON.stringify({ type: 'tool_call', callId: 'c1', tool: 'write', input: {} }),
    'not json at all',
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 2, usage: { inputTokens: 50, outputTokens: 10, cacheReadTokens: 5 } }),
    JSON.stringify({ type: 'final', text: 'finished', reason: 'completed' }),
  ]
  fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8')

  const fromFile = await readHeadlessOutput(file)
  assert.equal(fromFile.sessionId, 'sess-usage', 'session row at the start is kept even after >8KB of output')
  assert.equal(fromFile.finalText, 'finished')
  assert.equal(fromFile.reason, 'completed')
  assert.equal(fromFile.toolCalls, 1)
  assert.deepEqual(fromFile.usage, { inputTokens: 150, outputTokens: 40, totalTokens: 190, cacheReadTokens: 5, steps: 2, known: true })

  const fromText = summarizeHeadlessText(lines.join('\n'))
  assert.deepEqual(fromText.usage, fromFile.usage)
  assert.equal(fromText.toolCalls, 1)
  const streamParsed = parseHeadlessStream(lines.join('\n'))
  assert.deepEqual(streamParsed.toolCalls, [{ name: 'write', id: 'c1' }])
  assert.equal(streamParsed.usage.known, true)

  const partial = path.join(root, 'partial.log')
  fs.writeFileSync(partial, [
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 1 }),
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 2, usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 } }),
  ].join('\n'), 'utf8')
  const partialRead = await readHeadlessOutput(partial)
  assert.equal(partialRead.usage.known, false, 'a step without usage keeps the total unknown instead of claiming a partial sum')
})

test('engine dsh settlement: usage file fills budget/projection, dispatch carries model', async (t) => {
  const root = mkRoot(t, 'axio-dsh-engine-usage-')
  const outFile = path.join(root, 'out.log')
  fs.writeFileSync(outFile, [
    JSON.stringify({ type: 'session', sessionId: 'sess-engine' }),
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } }),
    JSON.stringify({ type: 'status', phase: 'step_end', turn: 1, step: 2, usage: { inputTokens: 60, outputTokens: 10, totalTokens: 70 } }),
    JSON.stringify({ type: 'final', text: 'done', reason: 'completed' }),
  ].join('\n'), 'utf8')
  const calls = []
  const dsh = {
    cliEntry: 'controlled',
    spawn(opts) {
      calls.push(opts)
      fs.writeFileSync(path.join(opts.cwd, 'out.md'), 'hello usage', 'utf8')
      return {
        pid: 750001,
        outPath: outFile,
        errPath: '',
        exitPromise: Promise.resolve({ code: 0, killed: false, timedOut: false, outPath: outFile, timeoutMs: 1000, stdoutTail: '' }),
      }
    },
    isAlive: () => false,
    dispose: async () => {},
  }
  const { store, engine } = makeEngine(root, dsh, { env: { AXIO_DSH_TIMEOUT_MS: '1000' } })
  try {
    const accepted = engine.acceptGoal({
      goalId: 'g-dsh-usage',
      text: 'usage flow',
      parts: [{
        name: 'usage-task',
        complexity: 'focused',
        preferredAgent: 'dsh-agent-loop',
        spec: {
          description: 'Create out.md with hello usage',
          dispatcher: { model: 'nvidia/usage-model' },
          writes: [{ path: 'out.md', content: 'hello usage' }],
          verifyChecks: [{ type: 'contains', path: 'out.md', text: 'hello usage' }],
        },
      }],
    })
    const task = accepted.tasks[0]
    const done = await waitUntil(() => task.status === 'done', { timeoutMs: 10000 })
    assert.equal(done, true, `task status=${task.status} reason=${task.statusReason}`)
    assert.equal(calls[0].timeoutMs, 1000)
    assert.equal(calls[0].model, 'nvidia/usage-model')
    assert.equal(task.budget.usedTokens, 190)
    assert.equal(task.budget.tokensUnknown, false)
    assert.equal(task.dsh.final.sessionId, 'sess-engine')
    const events = store.eventsSince(0, 5000)
    const budgetEvents = events.filter((e) => e.type === 'axio.task.budget.used' && e.taskId === task.taskId)
    assert.equal(budgetEvents.length, 1)
    assert.equal(budgetEvents[0].payload.usedTokens, 190)
    assert.equal(budgetEvents[0].payload.tokensUnknown, false)
    const dispatched = events.find((e) => e.type === 'axio.task.dispatched' && e.taskId === task.taskId)
    assert.equal(dispatched.payload.model, 'nvidia/usage-model')
    const projected = buildOrchestrationProjection(events, { generatedAt: 'X' }).tasks.find((x) => x.taskId === task.taskId)
    assert.equal(projected.usage.usedTokens, 190)
    assert.equal(projected.usage.tokensUnknown, false)
    assert.equal(projected.requestedModel, 'nvidia/usage-model')
  } finally {
    await engine.stop()
    store.close()
  }
})

test('engine dsh timeout: timeout is configurable, reported clearly and not retried', async (t) => {
  const root = mkRoot(t, 'axio-dsh-engine-timeout-')
  assert.throws(() => makeEngine(root, { cliEntry: 'x' }, { env: { AXIO_DSH_TIMEOUT_MS: '0' } }), /AXIO_DSH_TIMEOUT_MS invalid/)
  const calls = []
  const dsh = {
    cliEntry: 'controlled',
    spawn(opts) {
      calls.push(opts)
      return {
        pid: 760001,
        outPath: '',
        exitPromise: Promise.resolve({ code: null, killed: true, timedOut: true, timeoutMs: opts.timeoutMs, stdoutTail: '' }),
      }
    },
    isAlive: () => false,
    dispose: async () => {},
  }
  const { store, engine } = makeEngine(root, dsh, { env: { AXIO_DSH_TIMEOUT_MS: '250' } })
  try {
    const accepted = engine.acceptGoal({
      goalId: 'g-dsh-timeout',
      text: 'timeout flow',
      parts: [{
        name: 'slow-task',
        complexity: 'focused',
        preferredAgent: 'dsh-agent-loop',
        spec: { description: 'slow work', writes: [{ path: 'slow.md', content: 'x' }], verifyChecks: [{ type: 'file-exists', path: 'slow.md' }] },
      }],
    })
    const task = accepted.tasks[0]
    const blocked = await waitUntil(() => task.status === 'blocked', { timeoutMs: 5000 })
    assert.equal(blocked, true, `task status=${task.status}`)
    assert.equal(calls.length, 1, 'timeout is terminal, no automatic retry')
    assert.equal(calls[0].timeoutMs, 250)
    assert.match(task.statusReason, /exceeded the 250 ms timeout/)
    assert.match(task.statusReason, /AXIO_DSH_TIMEOUT_MS/)
    const exitEvent = store.eventsSince(0, 5000).find((e) => e.type === 'axio.task.worker.exit' && e.taskId === task.taskId)
    assert.equal(exitEvent.payload.timedOut, true)
    assert.equal(exitEvent.payload.reason, 'timeout after 250 ms')
    const closed = store.eventsSince(0, 5000).filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === task.taskId).at(-1)
    assert.equal(closed.payload.stoppedBy, 'timeout')
  } finally {
    await engine.stop()
    store.close()
  }
})

test('dsh worker process tree: timeout, kill and dispose remove the whole tree and per-run patch', async (t) => {
  const root = mkRoot(t, 'axio-dsh-tree-')
  const { work, bridgeHome, workRoot, dshHome, isolation } = makeDirs(root)
  const basePatch = writeBasePatch(bridgeHome)
  const cli = writeCli(root, 'spawn-tree-cli.mjs', `
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true })
fs.writeFileSync('pids.json', JSON.stringify({ pid: process.pid, child: child.pid }))
console.log(JSON.stringify({ type: 'session', sessionId: 'sess-tree' }))
setInterval(() => {}, 1000)
`)
  const dsh = new DshExecutor({ cliEntry: cli, patchFile: basePatch, patchDir: bridgeHome, isolation, log: () => {} })
  const readPids = async () => {
    await waitUntil(() => fs.existsSync(path.join(work, 'pids.json')), { timeoutMs: 8000 })
    return JSON.parse(fs.readFileSync(path.join(work, 'pids.json'), 'utf8'))
  }
  const workDirFor = (name) => {
    const dir = path.join(root, name)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  try {
    // Timeout kills the root and the spawned descendant.
    const timeoutDir = workDirFor('timeout-work')
    const run = dsh.spawn({ prompt: 'hang', cwd: timeoutDir, workRoot, model: 'nvidia/timeout-model', timeoutMs: 500 })
    const patchPath = [...dsh.runPatches][0]
    assert.ok(patchPath && fs.existsSync(patchPath))
    await waitUntil(() => fs.existsSync(path.join(timeoutDir, 'pids.json')), { timeoutMs: 8000 })
    const pids = JSON.parse(fs.readFileSync(path.join(timeoutDir, 'pids.json'), 'utf8'))
    const exit = await run.exitPromise
    assert.equal(exit.timedOut, true)
    assert.equal(exit.timeoutMs, 500)
    assert.equal(fs.existsSync(patchPath), false, 'timeout also cleans the per-run patch')
    const gone = await waitUntil(() => !pidAlive(pids.pid) && !pidAlive(pids.child), { timeoutMs: 5000 })
    assert.equal(gone, true, `process tree still alive root=${pids.pid} child=${pids.child}`)

    // Kill through the executor kills the tree too.
    const killDir = workDirFor('kill-work')
    const run2 = dsh.spawn({ prompt: 'hang', cwd: killDir, workRoot, model: 'nvidia/kill-model' })
    const patch2 = [...dsh.runPatches].find((p) => fs.existsSync(p))
    await waitUntil(() => fs.existsSync(path.join(killDir, 'pids.json')), { timeoutMs: 8000 })
    const pids2 = JSON.parse(fs.readFileSync(path.join(killDir, 'pids.json'), 'utf8'))
    assert.equal(dsh.kill(run2.pid), true)
    await run2.exitPromise
    assert.equal(await waitUntil(() => !pidAlive(pids2.pid) && !pidAlive(pids2.child), { timeoutMs: 5000 }), true)
    await waitUntil(() => !fs.existsSync(patch2), { timeoutMs: 2000 })

    // Dispose kills all owned workers and removes leftover per-run patch files.
    const disposeDir = workDirFor('dispose-work')
    dsh.spawn({ prompt: 'hang', cwd: disposeDir, workRoot, model: 'nvidia/dispose-model' })
    await waitUntil(() => fs.existsSync(path.join(disposeDir, 'pids.json')), { timeoutMs: 8000 })
    const pids3 = JSON.parse(fs.readFileSync(path.join(disposeDir, 'pids.json'), 'utf8'))
    await dsh.dispose()
    assert.equal(await waitUntil(() => !pidAlive(pids3.pid) && !pidAlive(pids3.child), { timeoutMs: 5000 }), true)
    assert.equal(dsh.runPatches.size, 0)
    assert.equal(fs.readdirSync(bridgeHome).filter((name) => name.startsWith('dsh-worker-run-')).length, 0)
  } finally {
    await dsh.dispose()
  }
})

test('dsh availability: one source for probe, command plane and routing; fork with no model patch is OFFLINE', async (t) => {
  const root = mkRoot(t, 'axio-dsh-availability-')
  const { bridgeHome, isolation, work } = makeDirs(root)
  fs.mkdirSync(path.join(root, 'store-home'), { recursive: true })
  const store = new BridgeStore(path.join(root, 'store-home'))
  store.load()
  try {
    const unconfigured = new DshExecutor({ cliEntry: path.join(root, 'cli.js'), patchFile: '', isolation, log: () => {} })
    const engine = new BridgeEngine({
      store,
      dshExecutor: unconfigured,
      dirs: { workRoot: root, dshWork: work },
      isolation,
      scratchRoot: root,
      env: {},
      log: () => {},
    })
    const status = dshAgentLoopAvailability(engine)
    assert.equal(status.available, false)
    assert.equal(status.state, 'OFFLINE')
    assert.match(status.reason, /missing NIM API key|no real model configured/)
    const probe = await probeAdapter(engine, 'dsh-agent-loop')
    assert.equal(probe.state, 'OFFLINE')
    assert.match(probe.detail, /NENE_KEY_NVIDIA|no real model configured/)
    const capability = await createBridgeEnginePorts({ engine, store }).adapters.capability('dsh-agent-loop')
    assert.equal(capability.available, false)
    assert.equal(capability.reason, status.reason)
    const described = engine.describeAdapters().find((a) => a.id === 'dsh-agent-loop')
    assert.equal(described.available, false)
    assert.equal(described.budget.usageSignal, true)
    assert.equal(described.budget.hardCap, false)

    const accepted = engine.acceptGoal({
      goalId: 'g-no-model',
      text: 'no model',
      parts: [{ name: 'blocked', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { description: 'x', writes: [{ path: 'x.txt', content: 'x' }] } }],
    })
    await settle(engine)
    assert.equal(accepted.tasks[0].executor, null)
    assert.equal(accepted.tasks[0].status, 'blocked')
    assert.match(accepted.tasks[0].statusReason, /unavailable/)
    await engine.stop()

    // A fake/fixture patch file keeps tests usable and makes the adapter ready.
    const patch = writeBasePatch(bridgeHome)
    const fake = new DshExecutor({ cliEntry: path.join(root, 'cli.js'), patchFile: patch, isolation, log: () => {} })
    const engine2 = new BridgeEngine({
      store,
      dshExecutor: fake,
      dirs: { workRoot: root, dshWork: work },
      isolation,
      scratchRoot: root,
      env: {},
      log: () => {},
    })
    assert.equal(dshAgentLoopAvailability(engine2).available, true)
    assert.equal((await probeAdapter(engine2, 'dsh-agent-loop')).state, 'HEALTHY')
    assert.equal((await createBridgeEnginePorts({ engine: engine2, store }).adapters.capability('dsh-agent-loop')).available, true)
    assert.equal(engine2.describeAdapters().find((a) => a.id === 'dsh-agent-loop').available, true)
    await engine2.stop()

    // Isolation failure also takes the same OFFLINE status, even with a model patch.
    const engine3 = new BridgeEngine({
      store,
      dshExecutor: fake,
      dirs: { workRoot: root, dshWork: work },
      isolation: { ok: false, code: 'outside-scratch', message: 'outside' },
      scratchRoot: root,
      env: {},
      log: () => {},
    })
    assert.equal(dshAgentLoopAvailability(engine3).available, false)
    assert.match((await probeAdapter(engine3, 'dsh-agent-loop')).detail, /isolation/)
    await engine3.stop()
  } finally {
    store.close()
  }
})
