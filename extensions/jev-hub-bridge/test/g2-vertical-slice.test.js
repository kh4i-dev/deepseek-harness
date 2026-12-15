import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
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

test('G2 Vertical Slice 1: multi-step (R1 -> axio-dispatcher) + focused (R2 -> dsh-agent-loop) via Rust Sidecar reach VERIFIED', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g2-parallel-'))
  const runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })

  let dispCalls = 0
  const dispatcherExecutor = new DispatcherExecutor({
    policy,
    workDir: dirs.dshWork,
    callModel: async () => {
      dispCalls += 1
      if (dispCalls === 1) {
        return {
          httpStatus: 200,
          id: 'm1',
          message: {
            content: null,
            tool_calls: [{
              id: 'call_disp_1',
              type: 'function',
              function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'disp-out.md', content: 'dispatcher-ok' }) },
            }],
          },
          usage: { total_tokens: 45 },
          elapsedMs: 2,
        }
      }
      return { httpStatus: 200, id: 'm2', message: { content: 'done' }, usage: { total_tokens: 15 }, elapsedMs: 2 }
    },
  })

  const dshExecutor = {
    cliEntry: 'controlled',
    budgetCapability: { hardCap: false, usageSignal: false, reason: 'cli headless' },
    spawn({ cwd }) {
      fs.writeFileSync(path.join(cwd, 'cli-plan.md'), 'cli-step-ok', 'utf8')
      return {
        pid: 700009,
        outPath: path.join(home, 'cli1.out'),
        errPath: path.join(home, 'cli1.err'),
        exitPromise: Promise.resolve({ code: 0, signal: null, killed: false, stdoutTail: 'ok' }),
      }
    },
    isAlive: () => false,
    dispose() {},
  }

  const store = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store.load()
  store.acquireWriter()

  const engine = new BridgeEngine({
    store,
    dshExecutor,
    dispatcherExecutor,
    dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
    maxWorkers: 2,
  })
  t.after(async () => {
    await engine.stop().catch(() => {})
    store.close()
    await runtime.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  const admitted = engine.acceptGoal({
    goalId: 'g2-parallel',
    text: 'G2 native multi-step + focused vertical slice',
    parts: [
      {
        name: 'plan-part',
        kind: 'analysis-dag',
        complexity: 'multi-step',
        needsIndependentVerify: true,
        tokenBudget: 500,
        spec: {
          writes: [{ path: 'disp-out.md', content: 'dispatcher-ok' }],
          verifyChecks: [{ type: 'contains', path: 'disp-out.md', text: 'dispatcher-ok' }],
        },
      },
      {
        name: 'cli-part',
        kind: 'cli-write',
        complexity: 'focused', preferredAgent: 'dsh-agent-loop', // R2 mặc định axio-core từ Pha 3a — slice này nhắm dsh-agent-loop
        dependsOn: ['plan-part'],
        spec: {
          writes: [{ path: 'cli-plan.md', content: 'cli-step-ok' }],
          verifyChecks: [{ type: 'contains', path: 'cli-plan.md', text: 'cli-step-ok' }],
        },
      },
    ],
  })
  assert.equal(admitted.duplicate, false)
  assert.equal(admitted.tasks.length, 2)

  await settle(engine)

  const goal = store.getGoal('g2-parallel')
  assert.equal(goal.verdict, 'verified')
  assert.equal(store.getTask('axio-g2-parallel-plan-part').executor, 'axio-dispatcher')
  assert.equal(store.getTask('axio-g2-parallel-cli-part').executor, 'dsh-agent-loop')
  assert.equal(store.getTask('axio-g2-parallel-plan-part').budget.usedTokens, 60)

  const sidecarEvents = requestSidecar({
    port: runtime.port,
    token: runtime.token,
    request: { op: 'events_since', seq: 0, limit: 200 },
  }).events
  const routeEvents = sidecarEvents.filter((e) => e.type === 'axio.route.decided')
  assert.equal(routeEvents.length, 2)
  assert.ok(sidecarEvents.some((e) => e.type === 'axio.task.verify' && e.payload.passed === true))
  assert.ok(sidecarEvents.some((e) => e.type === 'axio.task.review' && e.payload.verdict === 'approved'))
  assert.ok(sidecarEvents.some((e) => e.type === 'axio.task.budget.used' && e.payload.usedTokens === 60))

  const sidecarProj = requestSidecar({
    port: runtime.port,
    token: runtime.token,
    request: { op: 'projection' },
  })
  assert.equal(sidecarProj.state.goals[0].verdict, 'verified')
})

test('G2 Vertical Slice 2: CLI (dsh-agent-loop) + Dispatcher (axio-dispatcher) via Rust Sidecar reach VERIFIED', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g2-cli-disp-'))
  const runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  fs.mkdirSync(dirs.dshWork, { recursive: true })
  fs.mkdirSync(dirs.hubWork, { recursive: true })
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })

  let cliSpawns = 0
  const dshExecutor = {
    cliEntry: 'controlled',
    budgetCapability: { hardCap: false, usageSignal: false, reason: 'cli headless' },
    spawn({ cwd }) {
      cliSpawns += 1
      fs.writeFileSync(path.join(cwd, 'cli-out.txt'), 'from-cli-worker', 'utf8')
      return {
        pid: 700001,
        outPath: path.join(home, 'cli.out'),
        errPath: path.join(home, 'cli.err'),
        exitPromise: Promise.resolve({ code: 0, signal: null, killed: false, stdoutTail: 'ok' }),
      }
    },
    isAlive: () => false,
    dispose() {},
  }

  let dispCalls = 0
  const dispatcherExecutor = new DispatcherExecutor({
    policy,
    workDir: dirs.dshWork,
    callModel: async () => {
      dispCalls += 1
      if (dispCalls === 1) {
        return {
          httpStatus: 200,
          id: 'd1',
          message: {
            content: null,
            tool_calls: [{
              id: 'call_d1',
              type: 'function',
              function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'disp-out.txt', content: 'from-dispatcher-worker' }) },
            }],
          },
          usage: { total_tokens: 45 },
          elapsedMs: 2,
        }
      }
      return { httpStatus: 200, id: 'd2', message: { content: 'done' }, usage: { total_tokens: 10 }, elapsedMs: 2 }
    },
  })

  const store = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store.load()
  store.acquireWriter()

  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor,
    dispatcherExecutor,
    dirs,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
    scratchRoot: home,
  })
  t.after(async () => {
    await engine.stop().catch(() => {})
    store.close()
    await runtime.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  engine.acceptGoal({
    goalId: 'g2-cli-disp',
    text: 'CLI + Dispatcher slice',
    parts: [
      {
        name: 'cli-part',
        kind: 'cli-write',
        complexity: 'focused', preferredAgent: 'dsh-agent-loop', // R2 mặc định axio-core từ Pha 3a — slice này nhắm dsh-agent-loop
        spec: {
          writes: [{ path: 'cli-out.txt', content: 'from-cli-worker' }],
          verifyChecks: [{ type: 'contains', path: 'cli-out.txt', text: 'from-cli-worker' }],
        },
      },
      {
        name: 'disp-part',
        kind: 'model-write',
        complexity: 'focused',
        dependsOn: ['cli-part'],
        tokenBudget: 300,
        spec: {
          dispatcher: true,
          writes: [{ path: 'disp-out.txt', content: 'from-dispatcher-worker' }],
          verifyChecks: [{ type: 'contains', path: 'disp-out.txt', text: 'from-dispatcher-worker' }],
        },
      },
    ],
  })

  await settle(engine)
  assert.equal(cliSpawns, 1, `cliSpawns=${cliSpawns}, tasks=${JSON.stringify(store.state.tasks.map((t) => ({ id: t.taskId, status: t.status, reason: t.statusReason, review: t.review, verify: t.verify })))}`)
  assert.equal(dispCalls, 2)
  assert.equal(store.getGoal('g2-cli-disp').verdict, 'verified', `tasks=${JSON.stringify(store.state.tasks.map((t) => ({ id: t.taskId, status: t.status, reason: t.statusReason, blockers: t.review?.blockers, wsChanges: t.artifact?.workspace?.changes, verify: t.verify })))}`)
  assert.equal(store.getTask('axio-g2-cli-disp-cli-part').status, 'done')
  assert.equal(store.getTask('axio-g2-cli-disp-disp-part').status, 'done')
})
