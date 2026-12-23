import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { DshExecutor } from '../src/dsh-executor.js'
import { resolvePolicyConfig } from '../src/policy.js'

async function settle(engine) {
  for (let i = 0; i < 100; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('DispatcherExecutor mid-run budget exhaustion emits axio.task.budget.blocked and stops before second model call', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-hardcap-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const store = new BridgeStore(root)
  store.load()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: root })

  let modelCalls = 0
  const callModel = async () => {
    modelCalls += 1
    return {
      httpStatus: 200,
      id: `m-${modelCalls}`,
      message: {
        content: null,
        tool_calls: [{
          id: `call_${modelCalls}`,
          type: 'function',
          function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'out.txt', content: 'turn1' }) },
        }],
      },
      usage: { total_tokens: 100 },
      elapsedMs: 2,
    }
  }

  const dispatcherExecutor = new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel })
  assert.equal(dispatcherExecutor.budgetCapability.usageSignal, true)

  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unexpected') }, isAlive: () => false, dispose() {} },
    dispatcherExecutor,
    dirs,
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root },
    scratchRoot: root,
  })

  const accepted = engine.acceptGoal({
    goalId: 'g-hardcap',
    text: 'hard cap mid-run',
    parts: [{
      name: 'disp',
      kind: 'model',
      complexity: 'focused',
      tokenBudget: 100,
      spec: {
        dispatcher: true,
        writes: [{ path: 'out.txt', content: 'turn1' }],
        verifyChecks: [{ type: 'contains', path: 'out.txt', text: 'turn1' }],
      },
    }],
  })
  await settle(engine)

  assert.equal(modelCalls, 1, 'must stop before the second model call')
  assert.equal(accepted.tasks[0].status, 'blocked')
  assert.equal(accepted.tasks[0].budget.usedTokens, 100)
  assert.equal(accepted.tasks[0].budget.enforced, 'budget-exhausted')
  assert.equal(store.getGoal('g-hardcap').verdict, 'blocked')

  const events = readEventsFile(store.eventsPath)
  assert.ok(events.some((e) => e.type === 'axio.task.budget.used' && e.payload.usedTokens === 100))
  const blockedEv = events.find((e) => e.type === 'axio.task.budget.blocked')
  assert.ok(blockedEv)
  assert.equal(blockedEv.payload.enforced, 'budget-exhausted')
  assert.equal(blockedEv.payload.stage, 'runtime-mid-run')
  store.close()
})

test('DshExecutor keeps honest hardCap=false declaration and admission blocks tokenBudget=0 before spawn', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-dsh-cap-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dsh = new DshExecutor({ cliEntry: 'controlled', dshHome: root, agentsHome: root })
  assert.equal(dsh.budgetCapability.hardCap, false)
  assert.equal(dsh.budgetCapability.usageSignal, true)

  let spawned = 0
  dsh.spawn = () => {
    spawned += 1
    return { pid: 1234, exitPromise: new Promise(() => {}) }
  }

  const store = new BridgeStore(root)
  store.load()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: dsh,
    dirs,
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root },
    scratchRoot: root,
    // The usual default worker is unavailable without a model key, which would block the task first.
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  const accepted = engine.acceptGoal({
    goalId: 'g-zero',
    text: 'zero budget gate',
    parts: [{ name: 'cli', complexity: 'focused', tokenBudget: 0, spec: { writes: [] } }],
  })
  await settle(engine)

  assert.equal(spawned, 0)
  assert.equal(accepted.tasks[0].status, 'blocked')
  assert.equal(accepted.tasks[0].budget.enforced, 'budget-exhausted')
  store.close()
})
