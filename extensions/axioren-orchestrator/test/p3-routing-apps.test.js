import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  BYOA_EXECUTORS,
  EXECUTORS,
  STATUSES,
  canTransition,
  routeGoal,
  verificationBlock,
} from '../src/contract.js'
import {
  ADAPTER_IDS,
  UnknownAdapterError,
  describeAdapter,
  probeAdapter,
} from '../src/adapter-registry.js'
import { ExecutorRegistry, createDefaultRegistry } from '../src/executors/registry.js'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'
import { CodexAdapter } from '../src/executors/adapters/codex.js'
import {
  COMMAND_NAMES,
  commandSurface,
  createBridgeEnginePorts,
  createCommandPlane,
  createRolePolicy,
  validateCommand,
} from '../src/command-plane/index.js'
import { createFakes } from '../src/command-plane/test/fakes.js'

const SUPERVISOR = Object.freeze({ authenticated: true, role: 'supervisor', id: 'sup-p3' })

function buildPlane({ fakesOverrides = {}, engineMethods = {} } = {}) {
  const fakes = createFakes(fakesOverrides)
  Object.assign(fakes.ports.engine, engineMethods)
  const plane = createCommandPlane({
    ...fakes.ports,
    policy: createRolePolicy({ roles: ['supervisor'] }),
    clock: () => fakes.now.value,
    ownerId: 'test-p3-plane',
    leaseTtlMs: 60000,
  })
  return { fakes, plane }
}

test('contract: BYOA executors, merge_conflict transitions, and verificationBlock', () => {
  for (const id of BYOA_EXECUTORS) {
    assert.ok(EXECUTORS[id], `${id} exists in EXECUTORS`)
    assert.equal(verificationBlock({}, id).verifySource, 'bridge-node')
  }
  assert.equal(verificationBlock({}, 'dsh-agent-loop').verifySource, 'bridge-node')
  assert.equal(verificationBlock({}, 'hub-orchestrator').verifySource, null)
  assert.equal(verificationBlock({}, 'axio-dispatcher').verifySource, 'bridge-node')
  assert.equal(verificationBlock({}, 'axio-core').verifySource, 'bridge-node')

  assert.ok(STATUSES.includes('merge_conflict'))
  assert.equal(canTransition('done', 'merge_conflict'), true)
  assert.equal(canTransition('merge_conflict', 'done'), true)
  assert.equal(canTransition('merge_conflict', 'failed'), true)
  assert.equal(canTransition('merge_conflict', 'running'), false)
})

test('routeGoal: preferredAgent available via Set, object map, and ExecutorRegistry', () => {
  const partTop = { name: 'a', kind: 'code', complexity: 'focused', preferredAgent: 'claude-code', spec: {} }
  const partSpec = { name: 'b', kind: 'code', complexity: 'multi-step', needsIndependentVerify: true, spec: { preferredAgent: 'codex' } }

  const resSet = routeGoal(
    { goalId: 'g-pref-1', text: 'test', parts: [partTop, partSpec] },
    { hubAvailable: true, dshAvailable: true, availableAgents: new Set(['claude-code', 'codex']) },
  )
  assert.equal(resSet.tasks[0].executor, 'claude-code')
  assert.equal(resSet.tasks[0].status, 'accepted')
  assert.equal(resSet.routeDecisions[0].ruleId, 'R-preferred-agent')
  assert.equal(resSet.routeDecisions[0].verification.verifySource, 'bridge-node')
  assert.equal(resSet.tasks[1].executor, 'codex')
  assert.equal(resSet.routeDecisions[1].ruleId, 'R-preferred-agent')

  const resMap = routeGoal(
    { goalId: 'g-pref-2', text: 'test', parts: [{ name: 'c', complexity: 'focused', preferredAgent: 'gemini-cli', spec: {} }] },
    { availableAgents: { 'gemini-cli': true } },
  )
  assert.equal(resMap.tasks[0].executor, 'gemini-cli')
  assert.equal(resMap.tasks[0].status, 'accepted')

  const registry = new ExecutorRegistry()
  registry.register({ id: 'opencode', detect: async () => ({ available: true }), start: () => ({}) })
  const resReg = routeGoal(
    { goalId: 'g-pref-3', text: 'test', parts: [{ name: 'd', complexity: 'focused', spec: { preferredAgent: 'opencode' } }] },
    { executorRegistry: registry },
  )
  assert.equal(resReg.tasks[0].executor, 'opencode')
  assert.equal(resReg.tasks[0].status, 'accepted')
})

test('routeGoal: preferredAgent unavailable or disabled fails closed with no blind fallback', () => {
  const part = { name: 'p', kind: 'code', complexity: 'focused', preferredAgent: 'claude-code', spec: {} }

  // Even when dshAvailable & hubAvailable are true, unavailable preferredAgent MUST NOT fallback to dsh-agent-loop.
  const unavailable = routeGoal(
    { goalId: 'g-unavail', text: 'test', parts: [part] },
    { hubAvailable: true, dshAvailable: true, availableAgents: { 'claude-code': false, 'dsh-agent-loop': true } },
  )
  assert.equal(unavailable.tasks[0].executor, null)
  assert.equal(unavailable.tasks[0].status, 'blocked')
  assert.equal(unavailable.routeDecisions[0].chosen, null)
  assert.equal(unavailable.routeDecisions[0].ruleId, 'R-preferred-agent')
  assert.match(unavailable.tasks[0].statusReason, /claude-code/)

  const disabled = routeGoal(
    { goalId: 'g-dis', text: 'test', parts: [part] },
    { availableAgents: new Set(['claude-code']), disabledAdapters: new Set(['claude-code']), dshAvailable: true },
  )
  assert.equal(disabled.tasks[0].executor, null)
  assert.equal(disabled.tasks[0].status, 'blocked')
  assert.match(disabled.tasks[0].statusReason, /operator disable/)

  const unknown = routeGoal(
    { goalId: 'g-unk', text: 'test', parts: [{ name: 'u', complexity: 'focused', preferredAgent: 'unknown-cli', spec: {} }] },
    { dshAvailable: true, availableAgents: new Set(['unknown-cli']) },
  )
  assert.equal(unknown.tasks[0].executor, null)
  assert.equal(unknown.tasks[0].status, 'blocked')
  assert.match(unknown.tasks[0].statusReason, /unknown-cli/)
})

test('adapter-registry: BYOA describeAdapter and real probeAdapter (HEALTHY vs OFFLINE)', async () => {
  for (const id of BYOA_EXECUTORS) {
    assert.ok(ADAPTER_IDS.includes(id), `${id} in ADAPTER_IDS`)
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p3-byoa-probe-'))
  try {
    const fakeClaudeScript = path.join(tmpDir, 'fake-claude.mjs')
    fs.writeFileSync(
      fakeClaudeScript,
      "if (process.argv.includes('--version')) { console.log('2.1.0-fake'); process.exit(0) }\nprocess.exit(0)\n",
      'utf8',
    )

    const registry = createDefaultRegistry({
      'claude-code': new ClaudeCodeAdapter({ command: [process.execPath, fakeClaudeScript], binary: fakeClaudeScript }),
      codex: new CodexAdapter({ binary: path.join(tmpDir, 'does-not-exist-codex-bin') }),
    })

    const engineStub = { executors: registry }

    const describedClaude = describeAdapter({ id: 'claude-code', engine: engineStub, disabled: false, disabledMeta: null })
    assert.equal(describedClaude.id, 'claude-code')
    assert.equal(describedClaude.kind, 'coding-cli')
    assert.equal(describedClaude.configured, true)
    assert.equal(describedClaude.budget.hardCap, false)
    assert.equal(describedClaude.budget.usageSignal, true)

    const healthy = await probeAdapter(engineStub, 'claude-code')
    assert.equal(healthy.ok, true)
    assert.equal(healthy.state, 'HEALTHY')
    assert.equal(healthy.version, '2.1.0-fake')
    assert.equal(healthy.binaryPath, path.resolve(fakeClaudeScript))

    const offline = await probeAdapter(engineStub, 'codex')
    assert.equal(offline.ok, false)
    assert.equal(offline.state, 'OFFLINE')
    assert.equal(offline.version, null)

    const missingEngine = await probeAdapter({}, 'gemini-cli')
    assert.equal(missingEngine.ok, false)
    assert.equal(missingEngine.state, 'OFFLINE')

    await assert.rejects(() => probeAdapter(engineStub, 'telepathy'), (e) => e instanceof UnknownAdapterError)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('command-plane: surface, BYOA ids, and fail-closed UNSUPPORTED when engine methods are absent', async () => {
  const surface = commandSurface()
  for (const cmd of ['task.checkpoint', 'task.rollback', 'task.merge', 'task.pr', 'sandbox.toggleFullAccess']) {
    assert.ok(COMMAND_NAMES.includes(cmd))
    assert.ok(surface.commands.includes(cmd))
  }
  for (const id of BYOA_EXECUTORS) {
    assert.ok(surface.executors.includes(id))
    const validAssign = validateCommand('task.assign', { requestId: 'req-byoa-0001', taskId: 't1', executor: id })
    assert.equal(validAssign.ok, true)
  }

  const { plane } = buildPlane()
  const cp = await plane.execute({ command: 'task.checkpoint', payload: { requestId: 'req-unsup-0001', taskId: 't1' }, principal: SUPERVISOR })
  assert.equal(cp.code, 'UNSUPPORTED')

  const rb = await plane.execute({ command: 'task.rollback', payload: { requestId: 'req-unsup-0002', taskId: 't1', expectedFence: 1, toCheckpoint: 0 }, principal: SUPERVISOR })
  assert.equal(rb.code, 'UNSUPPORTED')

  const mg = await plane.execute({ command: 'task.merge', payload: { requestId: 'req-unsup-0003', taskId: 't1' }, principal: SUPERVISOR })
  assert.equal(mg.code, 'UNSUPPORTED')

  const pr = await plane.execute({ command: 'task.pr', payload: { requestId: 'req-unsup-0004', taskId: 't1' }, principal: SUPERVISOR })
  assert.equal(pr.code, 'UNSUPPORTED')

  const fa = await plane.execute({ command: 'sandbox.toggleFullAccess', payload: { requestId: 'req-unsup-0005', enabled: true, reason: 'enable for test' }, principal: SUPERVISOR })
  assert.equal(fa.code, 'UNSUPPORTED')
})

test('command-plane: task.checkpoint, task.rollback, task.merge, task.pr, sandbox.toggleFullAccess', async () => {
  const calls = []
  const { plane } = buildPlane({
    engineMethods: {
      checkpointTask: async (taskId, opts) => {
        calls.push(['checkpoint', taskId, opts])
        return { ok: true, sha: 'abc1234', ref: `refs/axio/checkpoints/${taskId}/1`, turn: 1, changed: true }
      },
      rollbackTask: async (taskId, opts) => {
        calls.push(['rollback', taskId, opts])
        return { ok: true, sha: opts.sha ?? 'abc1234' }
      },
      mergeTask: async (taskId, opts) => {
        calls.push(['merge', taskId, opts])
        if (opts.targetBranch === 'conflict-branch') {
          return { ok: false, code: 'MERGE_CONFLICT', conflicts: ['src/app.js'], branch: 'axio/t1', targetBranch: 'conflict-branch' }
        }
        return { ok: true, sha: 'deadbeef', branch: 'axio/t1', targetBranch: opts.targetBranch ?? 'main' }
      },
      createTaskPullRequest: async (taskId, opts) => {
        calls.push(['pr', taskId, opts])
        return { ok: true, url: 'https://github.com/org/repo/pull/42', branch: 'axio/t1', base: opts.base ?? 'main', title: opts.title ?? 'PR' }
      },
      setFullAccessMode: async (opts) => {
        calls.push(['fullAccess', opts])
        return { ok: true, enabled: opts.enabled, evidence: { event: 'axio.sandbox.full_access.toggled' } }
      },
    },
  })

  // Claim a lease first (fence = 1) via task.assign on t1
  const assigned = await plane.execute({ command: 'task.assign', payload: { requestId: 'req-p3-assign-01', taskId: 't1' }, principal: SUPERVISOR })
  assert.equal(assigned.code, 'OK')
  assert.equal(assigned.data.lease.fence, 1)

  // task.checkpoint with valid fence
  const cpOk = await plane.execute({ command: 'task.checkpoint', payload: { requestId: 'req-p3-cp-0001', taskId: 't1', expectedFence: 1, message: 'turn 1 checkpoint' }, principal: SUPERVISOR })
  assert.equal(cpOk.code, 'OK')
  assert.equal(cpOk.data.sha, 'abc1234')
  assert.equal(cpOk.data.turn, 1)

  // task.checkpoint with stale fence fails closed
  const cpStale = await plane.execute({ command: 'task.checkpoint', payload: { requestId: 'req-p3-cp-0002', taskId: 't1', expectedFence: 99 }, principal: SUPERVISOR })
  assert.equal(cpStale.code, 'STALE_FENCE')

  // task.rollback requires toCheckpoint or sha
  const rbMissingTarget = await plane.execute({ command: 'task.rollback', payload: { requestId: 'req-p3-rb-0000', taskId: 't1', expectedFence: 1 }, principal: SUPERVISOR })
  assert.equal(rbMissingTarget.code, 'INVALID_COMMAND')

  // task.rollback stale fence fails closed
  const rbStale = await plane.execute({ command: 'task.rollback', payload: { requestId: 'req-p3-rb-0001', taskId: 't1', expectedFence: 2, toCheckpoint: 1 }, principal: SUPERVISOR })
  assert.equal(rbStale.code, 'STALE_FENCE')

  // task.rollback valid fence succeeds + duplicate replays
  const rbOk = await plane.execute({ command: 'task.rollback', payload: { requestId: 'req-p3-rb-0002', taskId: 't1', expectedFence: 1, toCheckpoint: 1 }, principal: SUPERVISOR })
  assert.equal(rbOk.code, 'OK')
  assert.equal(rbOk.data.sha, 'abc1234')
  const rbDup = await plane.execute({ command: 'task.rollback', payload: { requestId: 'req-p3-rb-0002', taskId: 't1', expectedFence: 1, toCheckpoint: 1 }, principal: SUPERVISOR })
  assert.equal(rbDup.code, 'DUPLICATE')

  // task.merge clean vs MERGE_CONFLICT
  const mgConflict = await plane.execute({ command: 'task.merge', payload: { requestId: 'req-p3-mg-0001', taskId: 't1', targetBranch: 'conflict-branch' }, principal: SUPERVISOR })
  assert.equal(mgConflict.code, 'CONFLICT')
  assert.equal(mgConflict.mergeCode, 'MERGE_CONFLICT')
  assert.deepEqual(mgConflict.conflicts, ['src/app.js'])

  const mgOk = await plane.execute({ command: 'task.merge', payload: { requestId: 'req-p3-mg-0002', taskId: 't1', expectedFence: 1, targetBranch: 'main' }, principal: SUPERVISOR })
  assert.equal(mgOk.code, 'OK')
  assert.equal(mgOk.data.sha, 'deadbeef')

  // task.pr
  const prOk = await plane.execute({ command: 'task.pr', payload: { requestId: 'req-p3-pr-0001', taskId: 't1', title: 'Feat P3', body: 'Summary', base: 'main' }, principal: SUPERVISOR })
  assert.equal(prOk.code, 'OK')
  assert.equal(prOk.data.url, 'https://github.com/org/repo/pull/42')

  // sandbox.toggleFullAccess validation + execution
  const faInvalid = await plane.execute({ command: 'sandbox.toggleFullAccess', payload: { requestId: 'req-p3-fa-0000', enabled: 'yes', reason: 'bad type' }, principal: SUPERVISOR })
  assert.equal(faInvalid.code, 'INVALID_COMMAND')

  const faOk = await plane.execute({ command: 'sandbox.toggleFullAccess', payload: { requestId: 'req-p3-fa-0001', enabled: true, reason: 'operator approved unrestricted build' }, principal: SUPERVISOR })
  assert.equal(faOk.code, 'OK')
  assert.equal(faOk.data.enabled, true)
  assert.equal(calls.filter(([k]) => k === 'rollback').length, 1, 'duplicate rollback did not re-execute')
})

test('bridge-engine ports: BYOA capability probe and conditional checkpoint/merge port forwarding', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p3-bridge-ports-'))
  try {
    const fakeClaude = path.join(tmpDir, 'fake-claude.mjs')
    fs.writeFileSync(fakeClaude, "console.log('1.0.0-port-test')\n", 'utf8')
    const registry = createDefaultRegistry({
      'claude-code': new ClaudeCodeAdapter({ command: [process.execPath, fakeClaude], binary: fakeClaude }),
      codex: new CodexAdapter({ binary: path.join(tmpDir, 'missing-codex') }),
    })
    const engine = {
      executors: registry,
      dispatchTask: async () => {},
      describeAdapters: () => [],
      adapterProbe: async () => ({}),
      setAdapterEnabled: () => ({}),
      checkpointTask: async (taskId) => ({ ok: true, sha: '1111111', ref: `refs/axio/checkpoints/${taskId}/1`, turn: 1, changed: true }),
    }
    const store = { eventSeq: 0, eventsSince: () => [] }
    const hubExecutor = { health: async () => ({ ok: true }) }
    const ports = createBridgeEnginePorts({ engine, store, hubExecutor })

    const capOk = await ports.adapters.capability('claude-code')
    assert.equal(capOk.available, true)
    assert.equal(capOk.evidence.version, '1.0.0-port-test')

    const capOffline = await ports.adapters.capability('codex')
    assert.equal(capOffline.available, false)

    assert.equal(typeof ports.engine.checkpointTask, 'function')
    assert.equal(ports.engine.rollbackTask, undefined, 'absent engine method is not faked on ports')
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
