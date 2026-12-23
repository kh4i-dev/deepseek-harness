import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { startRustSidecar } from '../src/rust-runtime.js'
import { requestSidecar } from '../src/sidecar-client.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

async function settle(engine) {
  for (let i = 0; i < 120; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('G3-1: crash mid-dispatch with written artifact recovers via Rust Sidecar with zero duplicate writes', async (t) => {
  const home = mkTempDir(path.join(os.tmpdir(), 'axio-g3-recover-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })
  fs.mkdirSync(dirs.hubWork, { recursive: true })

  let spawns = 0
  let runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  let engine1 = null
  let engine2 = null
  let store1 = null
  let store2 = null
  t.after(async () => {
    await engine1?.stop().catch(() => {})
    await engine2?.stop().catch(() => {})
    store1?.close()
    store2?.close()
    await runtime?.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  const pendingExits = []
  const makeDsh = () => ({
    cliEntry: 'controlled',
    spawn({ cwd }) {
      spawns += 1
      fs.writeFileSync(path.join(cwd, 'g3-note.md'), 'recovered-artifact-ok', 'utf8')
      // Simulate worker disappearing / host crash before exitPromise resolves
      const exitPromise = new Promise((resolve) => pendingExits.push(resolve))
      return { pid: 901000 + spawns, outPath: 'out', errPath: 'err', exitPromise }
    },
    isAlive: () => false,
    dispose() {
      while (pendingExits.length > 0) pendingExits.pop()({ code: null, signal: 'SIGKILL', killed: true, stdoutTail: '' })
    },
  })

  store1 = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store1.load()
  store1.acquireWriter()

  engine1 = new BridgeEngine({
    store: store1,
    hubExecutor: {},
    dshExecutor: makeDsh(),
    dirs,
    isAlive: () => false,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })

  engine1.acceptGoal({
    goalId: 'g3-crash-goal',
    text: 'recover without double write',
    parts: [{
      name: 'note',
      kind: 'cli-write',
      complexity: 'focused', preferredAgent: 'dsh-agent-loop',
      spec: {
        writes: [{ path: 'g3-note.md', content: 'recovered-artifact-ok' }],
        verifyChecks: [{ type: 'contains', path: 'g3-note.md', text: 'recovered-artifact-ok' }],
      },
    }],
  })
  assert.equal(spawns, 1)

  // Simulate process crash + sidecar restart
  await engine1.stop()
  store1.close()
  await runtime.close()

  runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  store2 = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store2.load()
  store2.acquireWriter()

  engine2 = new BridgeEngine({
    store: store2,
    hubExecutor: {},
    dshExecutor: makeDsh(),
    dirs,
    isAlive: () => false,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  await engine2.recoverOnBoot()
  await settle(engine2)

  assert.equal(spawns, 1, 'must NOT re-spawn or duplicate-write when artifact hash already matches')
  assert.equal(store2.getGoal('g3-crash-goal').verdict, 'verified')
  const events = requestSidecar({
    port: runtime.port,
    token: runtime.token,
    request: { op: 'events_since', seq: 0, limit: 200 },
  }).events
  assert.ok(events.some((e) => e.type === 'axio.task.reconciled' && e.payload.doubleWrite === false))
})

test('G3-2: torn tail after crash is dropped cleanly and duplicate goalId admission is idempotent', async (t) => {
  const home = mkTempDir(path.join(os.tmpdir(), 'axio-g3-torn-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })

  let runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  let store = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  let store2 = null
  t.after(async () => {
    store?.close()
    store2?.close()
    await runtime?.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  store.load()
  store.acquireWriter()
  let spawns = 0
  const pendingExits = []
  const dsh = {
    cliEntry: 'controlled',
    spawn() {
      spawns += 1
      const exitPromise = new Promise((resolve) => pendingExits.push(resolve))
      return { pid: 902000 + spawns, outPath: 'out', errPath: 'err', exitPromise }
    },
    isAlive: () => false,
    dispose() {
      while (pendingExits.length > 0) pendingExits.pop()({ code: null, signal: 'SIGKILL', killed: true, stdoutTail: '' })
    },
  }
  const engine1 = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: dsh,
    dirs,
    isAlive: () => false,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  engine1.acceptGoal({
    goalId: 'g3-torn-id',
    text: 'torn tail dedupe',
    parts: [{ name: 'n', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [] } }],
  })
  const headBeforeCrash = store.eventSeq
  await engine1.stop()
  store.close()
  await runtime.close()

  // Append torn tail simulating crash mid-write
  fs.appendFileSync(path.join(home, 'events.jsonl'), '{"seq":999,"at":"broken', 'utf8')

  runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  store2 = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store2.load()
  store2.acquireWriter()
  assert.equal(store2.eventSeq, headBeforeCrash)

  const engine2 = new BridgeEngine({
    store: store2,
    hubExecutor: {},
    dshExecutor: dsh,
    dirs,
    isAlive: () => false,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  const dup = engine2.acceptGoal({
    goalId: 'g3-torn-id',
    text: 'torn tail dedupe',
    parts: [{ name: 'n', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [] } }],
  })
  assert.equal(dup.duplicate, true)
  assert.equal(spawns, 1, 'duplicate admission after restart must not spawn again')

  // Subsequent write continues contiguous sequence
  const next = store2.append('axio.goal.accepted', { goalId: 'g3-after-torn', payload: { text: 'ok' } })
  assert.equal(next.seq, headBeforeCrash + 1)
  await engine2.stop()
})

test('G3-3: evidence-before-completion rejects worker exit 0 when undeclared file is created or artifact missing', async (t) => {
  const home = mkTempDir(path.join(os.tmpdir(), 'axio-g3-failclosed-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: {
      cliEntry: 'controlled',
      spawn({ cwd }) {
        // Worker claims exit 0, writes expected file PLUS an undeclared file
        fs.writeFileSync(path.join(cwd, 'expected.txt'), 'ok', 'utf8')
        fs.writeFileSync(path.join(cwd, 'undeclared.txt'), 'sneaky', 'utf8')
        return {
          pid: 903001,
          outPath: 'out',
          errPath: 'err',
          exitPromise: Promise.resolve({ code: 0, signal: null, killed: false, stdoutTail: 'PASS' }),
        }
      },
      isAlive: () => false,
      dispose() {},
    },
    dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })

  const accepted = engine.acceptGoal({
    goalId: 'g3-undeclared',
    text: 'reject undeclared writes',
    parts: [{
      name: 'w',
      complexity: 'focused', preferredAgent: 'dsh-agent-loop',
      maxAttempts: 1,
      spec: {
        maxReviewerRepairs: 0,
        writes: [{ path: 'expected.txt', content: 'ok' }],
        verifyChecks: [{ type: 'contains', path: 'expected.txt', text: 'ok' }],
      },
    }],
  })
  await settle(engine)

  assert.equal(accepted.tasks[0].status, 'failed')
  assert.equal(accepted.tasks[0].verdict, 'rejected')
  assert.equal(store.getGoal('g3-undeclared').verdict, 'rejected')
  assert.ok(accepted.tasks[0].review.blockers.some((b) => b.code === 'diff-out-of-scope'))
  store.close()
})

test('G3-4: mid-run budget-blocked task stays blocked across sidecar + engine restart', async (t) => {
  const home = mkTempDir(path.join(os.tmpdir(), 'axio-g3-budget-restart-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })

  let runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  let store1 = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  let store2 = null
  let modelCalls = 0
  t.after(async () => {
    store1?.close()
    store2?.close()
    await runtime?.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  store1.load()
  store1.acquireWriter()
  const makeDispatcher = () => new DispatcherExecutor({
    policy,
    workDir: dirs.dshWork,
    callModel: async () => {
      modelCalls += 1
      return {
        httpStatus: 200,
        id: `m-${modelCalls}`,
        message: {
          content: null,
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'b.txt', content: 'hi' }) } }],
        },
        usage: { total_tokens: 50 },
        elapsedMs: 2,
      }
    },
  })

  const engine1 = new BridgeEngine({
    store: store1,
    hubExecutor: {},
    dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
    dispatcherExecutor: makeDispatcher(),
    dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  engine1.acceptGoal({
    goalId: 'g3-budget-stay-blocked',
    text: 'stay blocked',
    parts: [{ name: 'disp', complexity: 'focused', tokenBudget: 50, spec: { dispatcher: true, writes: [{ path: 'b.txt', content: 'hi' }] } }],
  })
  await settle(engine1)
  assert.equal(modelCalls, 1)
  assert.equal(store1.getGoal('g3-budget-stay-blocked').verdict, 'blocked')

  await engine1.stop()
  store1.close()
  await runtime.close()

  runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  store2 = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store2.load()
  store2.acquireWriter()
  const engine2 = new BridgeEngine({
    store: store2,
    hubExecutor: {},
    dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
    dispatcherExecutor: makeDispatcher(),
    dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  await engine2.recoverOnBoot()
  await settle(engine2)

  assert.equal(modelCalls, 1, 'budget-blocked task must NOT re-run after restart')
  assert.equal(store2.getTask('axio-g3-budget-stay-blocked-disp').status, 'blocked')
  await engine2.stop()
})
