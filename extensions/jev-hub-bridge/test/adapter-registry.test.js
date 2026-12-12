// adapter-registry.test.js — G2 (REVIEW-12): Apps Center điều hành adapter THẬT.
//
//   A1 — describe: 3 adapter, metadata trung thực (capability tự tuyên bố).
//   A2 — probe: dispatcher không model ⇒ UNSUPPORTED; có model ⇒ HEALTHY (config).
//   A3 — disable chặn admission mới: goal route tới adapter disabled ⇒ task
//        blocked với lý do đúng; enable lại ⇒ dispatch hoạt động trở lại.
//   A4 — disable sống sót restart (journal replay, cùng khuôn dispatchGate).
//   A5 — toggle idempotent: disable khi đã disabled ⇒ unchanged, không event mới.
//   A6 — adapter lạ ⇒ UnknownAdapterError (routes trả lỗi, không crash Apps).
//   H1 — qua command plane THẬT (HTTP): surface quảng bá adapter.*, describe/
//        test/disable/enable phản hồi thật, duplicate requestId ⇒ DUPLICATE,
//        adapterId lạ ⇒ INVALID_COMMAND.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { UnknownAdapterError, adapterDisabledState } from '../src/adapter-registry.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from '../src/command-plane/index.js'

const finalTurn = (text = 'xong', tokens = 10) => ({ httpStatus: 200, id: 'm-final', message: { content: text }, usage: { total_tokens: tokens }, elapsedMs: 3 })

const DISPATCH_PART = {
  name: 'loop',
  kind: 'analysis-dag',
  complexity: 'focused',
  spec: {
    description: 'adapter gate probe',
    dispatcher: true,
    writes: [{ path: 'note.md', content: 'adapter gate baseline' }],
    verifyChecks: [{ type: 'contains', path: 'note.md', text: 'adapter gate baseline' }],
  },
}

function fixture({ callModel = () => finalTurn(), withDispatcher = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-adapter-'))
  const store = new BridgeStore(root)
  store.load()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
  const dsh = { cliEntry: 'controlled', calls: 0, spawn() { this.calls++; return { pid: 800001, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
  const dispatcherExecutor = withDispatcher
    ? new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel })
    : null
  const engine = new BridgeEngine({
    store, dshExecutor: dsh, dispatcherExecutor, dirs, env: {}, // env rỗng: không thừa kế NENE_KEY_NVIDIA thật của máy
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root }, scratchRoot: root,
  })
  return { root, store, engine, dirs, dsh, policy, callModel, withDispatcher }
}

async function settle(engine) {
  for (let i = 0; i < 100; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('A1 — describe: 8 adapter với metadata trung thực từ executor tự tuyên bố', () => {
  const f = fixture()
  const adapters = f.engine.describeAdapters()
  assert.deepEqual(
    adapters.map((a) => a.id).sort(),
    ['antigravity', 'axio-core', 'axio-dispatcher', 'claude-code', 'codex', 'dsh-agent-loop', 'gemini-cli', 'opencode'],
  )
  const axioCore = adapters.find((a) => a.id === 'axio-core')
  assert.equal(axioCore.kind, 'in-process-model-loop')
  assert.equal(axioCore.available, false, 'fixture không có NIM key ⇒ axio-core unavailable (trung thực, không faux)')
  const dispatcher = adapters.find((a) => a.id === 'axio-dispatcher')
  assert.equal(dispatcher.available, true)
  assert.equal(dispatcher.configured, true)
  assert.equal(dispatcher.disabled, false)
  assert.equal(dispatcher.budget.hardCap, false, 'budget capability tự tuyên bố, không bịa hardCap')
  assert.equal(dispatcher.capabilities.length, 8, 'đủ 8 capability từ describeCapabilities')
  const dsh = adapters.find((a) => a.id === 'dsh-agent-loop')
  assert.equal(dsh.kind, 'coding-cli')
  assert.equal(dsh.configured, true)
})

test('A2 — probe: dispatcher không model ⇒ UNSUPPORTED (trung thực, không HEALTHY ảo)', async () => {
  const bare = fixture({ withDispatcher: false })
  const unsupported = await bare.engine.adapterProbe('axio-dispatcher')
  assert.equal(unsupported.state, 'UNSUPPORTED')
  assert.match(unsupported.detail, /không có model key/)

  const withModel = fixture()
  const healthy = await withModel.engine.adapterProbe('axio-dispatcher')
  assert.equal(healthy.state, 'HEALTHY')
  assert.match(healthy.source, /dispatcher model config/)
})

test('A3 — disable chặn admission mới; enable lại ⇒ dispatch chạy bình thường', async () => {
  const f = fixture()
  // Disable TRƯỚC khi accept goal — routing vẫn ghi executor được chọn nhưng
  // task bị blocked với lý do operator-disable (G2-A03), không fallback mù.
  f.engine.setAdapterEnabled('axio-dispatcher', { disabled: true, reason: 'apps center test' })
  const accepted = f.engine.acceptGoal({ goalId: 'gate-1', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  const task = accepted.tasks[0]
  // Router từ chối adapter disabled với lý do đúng (cùng khuôn availability):
  // executor null + reason ghi vào statusReason — không fallback mù.
  assert.equal(task.executor, null, 'adapter disabled ⇒ router không chọn, không fallback')
  await settle(f.engine)
  assert.equal(task.status, 'blocked', `status: ${task.status}`)
  assert.match(String(task.statusReason), /operator disable/)
  const events = f.store.eventsSince(0, 100000)
  assert.ok(events.some((e) => e.type === 'axio.adapter.disabled' && e.payload?.adapterId === 'axio-dispatcher'))

  // Enable lại ⇒ task MỚI đi qua gate và chạy thật (verify fail vì fake không
  // ghi file — nhưng KHÔNG phải blocked-by-disable nữa).
  f.engine.setAdapterEnabled('axio-dispatcher', { disabled: false })
  const again = f.engine.acceptGoal({ goalId: 'gate-2', text: 'probe', parts: [structuredClone(DISPATCH_PART)] })
  await settle(f.engine)
  assert.ok(!/operator disable/.test(String(again.tasks[0].statusReason ?? '')), 'không còn blocked-by-disable')
  assert.notEqual(again.tasks[0].status, 'blocked')
})

test('A4 — disable sống sót restart: engine mới trên cùng journal vẫn thấy disabled', () => {
  const f = fixture()
  f.engine.setAdapterEnabled('axio-dispatcher', { disabled: true, reason: 'survive restart' })
  const events = f.store.eventsSince(0, 100000)
  const replayed = adapterDisabledState(events)
  assert.equal(replayed.get('axio-dispatcher')?.disabled, true)
  // Engine mới dựng lại từ cùng store — khuôn constructor dispatchGate.
  const engine2 = new BridgeEngine({
    store: f.store, dshExecutor: f.dsh, dispatcherExecutor: null, dirs: f.dirs,
    isolation: { ok: true, scratchRoot: f.root, dshHome: f.root, agentsHome: f.root }, scratchRoot: f.root,
  })
  assert.equal(engine2.adapterDisabled('axio-dispatcher'), true, 'journal replay khôi phục trạng thái disable')
  const described = engine2.describeAdapters().find((a) => a.id === 'axio-dispatcher')
  assert.equal(described.disabled, true)
  assert.equal(described.disabledReason, 'survive restart')
})

test('A5 — toggle idempotent: disable khi đã disabled ⇒ unchanged, không event mới', () => {
  const f = fixture()
  f.engine.setAdapterEnabled('axio-dispatcher', { disabled: true, reason: 'first' })
  const before = f.store.eventsSince(0, 100000).filter((e) => e.type.startsWith('axio.adapter.')).length
  const out = f.engine.setAdapterEnabled('axio-dispatcher', { disabled: true, reason: 'second' })
  assert.equal(out.unchanged, true)
  const after = f.store.eventsSince(0, 100000).filter((e) => e.type.startsWith('axio.adapter.')).length
  assert.equal(after, before, 'không ghi event trùng — journal không nhiễu')
})

test('A6 — adapter lạ ⇒ UnknownAdapterError ở mọi operation', async () => {
  const f = fixture()
  assert.throws(() => f.engine.setAdapterEnabled('telepathy', { disabled: true }), (e) => e instanceof UnknownAdapterError)
  await assert.rejects(() => f.engine.adapterProbe('telepathy'), (e) => e instanceof UnknownAdapterError)
})

test('H1 — qua command plane thật: surface + describe/test/disable/enable + duplicate', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-adapter-cmd-'))
  const store = new BridgeStore(root)
  store.load()
  store.acquireWriter()
  const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
  const dsh = { cliEntry: 'controlled', spawn() { return { pid: 800002, exitPromise: new Promise(() => {}) } }, isAlive: () => false, dispose() {} }
  const dispatcherExecutor = new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel: () => finalTurn() })
  const engine = new BridgeEngine({
    store, dshExecutor: dsh, dispatcherExecutor, dirs,
    isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root }, scratchRoot: root,
  })
  const commandPlane = createCommandPlane({
    ...createBridgeStorePorts(store, { logger: () => {} }),
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor: dsh }),
    ...createHandoffPorts(store, () => false),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'adapter-registry-test',
    logger: () => {},
  })
  const surface = commandPlane.surface()
  assert.ok(surface.commands.includes('adapter.describe'))
  assert.ok(surface.commands.includes('adapter.test'))
  assert.ok(surface.commands.includes('adapter.disable'))
  assert.ok(surface.commands.includes('adapter.enable'))

  const described = await commandPlane.execute({ command: 'adapter.describe', payload: { requestId: 'adapter-desc-0001' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(described.ok, true)
  assert.equal(described.data?.adapters?.length, 8, 'catalog: dsh + axio-dispatcher + axio-core + 5 BYOA (Pha 2)')

  const probe = await commandPlane.execute({ command: 'adapter.test', payload: { requestId: 'adapter-test-0001', adapterId: 'dsh-agent-loop' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(probe.ok, true)
  assert.equal(probe.data?.state, 'HEALTHY', 'dsh spawn gate ok ⇒ probe HEALTHY')

  const disable = await commandPlane.execute({ command: 'adapter.disable', payload: { requestId: 'adapter-dis-000001', adapterId: 'axio-dispatcher', reason: 'plane test' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(disable.ok, true)
  assert.equal(disable.data?.disabled, true)
  assert.equal(disable.data?.evidence?.journalled, true)
  assert.equal(engine.adapterDisabled('axio-dispatcher'), true)

  const duplicate = await commandPlane.execute({ command: 'adapter.disable', payload: { requestId: 'adapter-dis-000001', adapterId: 'axio-dispatcher', reason: 'plane test' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(duplicate.code, 'DUPLICATE', 'requestId replay ⇒ DUPLICATE, không ghi lần hai')

  const unknown = await commandPlane.execute({ command: 'adapter.test', payload: { requestId: 'adapter-test-0002', adapterId: 'telepathy' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.code, 'INVALID_COMMAND')

  const reEnable = await commandPlane.execute({ command: 'adapter.enable', payload: { requestId: 'adapter-ena-000001', adapterId: 'axio-dispatcher' }, principal: { authenticated: true, role: 'supervisor', id: 'sup-test' } })
  assert.equal(reEnable.ok, true)
  assert.equal(engine.adapterDisabled('axio-dispatcher'), false)
  store.close()
})
