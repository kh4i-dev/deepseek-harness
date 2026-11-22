/** Command API over the REAL bridge HTTP server, routes and command plane.
 *
 * The UI path is proven end to end: authenticated POST /command -> plane ->
 * engine dispatch -> journal -> projection readback. The same-origin POST path
 * (/goal, /command) is exercised through the same route factory the webServer
 * route mounts, so there is no second route implementation to drift.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { HubExecutor } from '../src/hub-executor.js'
import { DshExecutor } from '../src/dsh-executor.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { createBridgeHttpServer } from '../src/http-server.js'
import { createBridgeHandler } from '../src/routes.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from '../src/command-plane/index.js'

const TOKEN = 'ui-acceptance-token-0123456789abcdef0123456789abcdef'
const SUPERVISOR = { authenticated: true, role: 'supervisor', id: 'sup-http' }

/** Poll until fn() is true or the timeout expires, then report the final value. */
async function waitUntil(fn, { timeoutMs = 4000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((resolve) => setTimeout(resolve, step))
  }
  return fn()
}

function request(base, method, urlPath, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(base + urlPath)
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8')
    const req = http.request(target, {
      method,
      headers: {
        ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        let parsed = null
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = null }
        resolve({ status: res.statusCode, body: parsed })
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

const authed = { Authorization: `Bearer ${TOKEN}` }

async function startHub(projectRoot) {
  const server = http.createServer(async (req, res) => {
    for await (const _ of req) { /* drain */ }
    const j = (status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
    if (req.method === 'GET' && req.url === '/v1/health') return j(200, { ok: true, project_root: projectRoot })
    if (req.method === 'PUT' && req.url === '/v1/config') return j(200, { ok: true })
    if (req.method === 'POST' && req.url === '/v1/orchestrator/run') return j(202, { ok: true, data: { taskId: 'hub-1', runId: 'run-1', state: 'accepted' } })
    return j(404, { error: 'not found' })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, url: `http://127.0.0.1:${server.address().port}` }
}

function seedStore(home) {
  const store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g-ui', payload: { text: 'ui acceptance' } })
  store.append('axio.task.planned', { goalId: 'g-ui', taskId: 't-hub', payload: { taskId: 't-hub', name: 'hub-task', executor: 'hub-orchestrator', idempotencyKey: 'axio:g-ui:hub-task', status: 'accepted', spec: { description: 'd', pool: ['axio-mock/planner'] } } })
  store.append('axio.task.planned', { goalId: 'g-ui', taskId: 't-later', payload: { taskId: 't-later', name: 'later-task', executor: 'hub-orchestrator', idempotencyKey: 'axio:g-ui:later-task', status: 'accepted', spec: { description: 'd', pool: ['axio-mock/planner'] } } })
  return store
}

/** Boot the real bridge stack: store, engine, command plane, HTTP server, routes.
 * Pass an existing home to simulate a restart over the same journal. A
 * dispatcherCallModel wires a real DispatcherExecutor (faux model) so G1
 * dispatcher tasks can be exercised through the plane end to end.
 */
async function bootBridge(existingHome = null, { dispatcherCallModel = null } = {}) {
  const home = existingHome ?? fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cmd-http-'))
  const dirs = { workRoot: path.join(home, 'work'), dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') }
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true })
  let store = new BridgeStore(home)
  if (!existingHome) {
    store = seedStore(home)
  } else {
    store.load()
    store.acquireWriter()
  }
  const hub = await startHub(dirs.hubWork)
  const hubExecutor = new HubExecutor({ hubUrl: hub.url })
  const dshExecutor = new DshExecutor({ cliEntry: path.join(home, 'no-bin.ts'), isolation: null, log: () => {} })
  const dispatcherExecutor = dispatcherCallModel
    ? new DispatcherExecutor({ policy: resolvePolicyConfig({ dirs, scratchRoot: home }), workDir: dirs.dshWork, callModel: dispatcherCallModel })
    : null
  const engine = new BridgeEngine({ store, hubExecutor, dshExecutor, dispatcherExecutor, dirs, maxWorkers: 2, log: () => {} })
  const storePorts = createBridgeStorePorts(store, { logger: () => {} })
  const commandPlane = createCommandPlane({
    ...storePorts,
    ...createBridgeEnginePorts({ engine, store, hubExecutor }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor }),
    ...createHandoffPorts(store, (taskId) => dshExecutor.isAlive(store.getTask(taskId)?.dsh?.pid)),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'bridge-host-ui-test',
    logger: () => {},
  })
  const instanceId = 'bridge-ui-test'
  const surfaceExtras = async () => {
    const stoppable = []
    for (const running of store.state.tasks.filter((t) => t.status === 'running')) {
      const record = await storePorts.leases.get(running.taskId)
      if (record?.lease) stoppable.push({ taskId: running.taskId, expectedFence: record.lease.fence, expectedStateVersion: store.eventSeq, source: 'command-plane' })
      else if (Number(running.attempts ?? 0) >= 1) stoppable.push({ taskId: running.taskId, expectedFence: Number(running.attempts), expectedStateVersion: store.eventSeq, source: 'engine' })
    }
    return { stoppable }
  }
  const handle = createBridgeHandler({ store, engine, commandPlane, instanceId, surfaceExtras })
  const server = createBridgeHttpServer({
    port: 0,
    log: () => {},
    auth: { token: TOKEN, getWebOrigin: () => null },
    handler: async ({ method, pathname, query, body: rawBody }) => {
      let body = {}
      try { body = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {} } catch { /* body rác */ }
      return handle({ method, pathname, query, body })
    },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    base, home, dirs, store, engine, hub, server, handle, dshExecutor,
    /** Stop this host exactly like the plugin disposer does. */
    stop: () => new Promise((resolve) => server.close(resolve)),
    cleanup: async () => { await new Promise((r) => server.close(r)); hub.server.close(); store.close() },
  }
}

test('UI goal creation and command assign reach the real engine through HTTP', async () => {
  const host = await bootBridge()
  try {
    // Surface first — the UI enables buttons from this, not from a guess.
    const surface = await request(host.base, 'GET', '/command/surface', { headers: authed })
    assert.equal(surface.status, 200)
    assert.ok(surface.body.surface.commands.includes('task.assign'))
    assert.ok(surface.body.surface.commands.includes('task.cancel'))
    // A goal created from the UI is admitted through the same POST /goal route.
    const goal = await request(host.base, 'POST', '/goal', { headers: authed, body: { text: 'goal from ui', goalId: 'g-ui-2', parts: [{ name: 'step', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { description: 'd' } }] } })
    assert.equal(goal.status, 202, JSON.stringify(goal.body))
    assert.equal(goal.body.duplicate, false)
    // Admission opens scheduling: the engine auto-dispatches ready tasks, so a
    // UI goal really runs without any further command (acceptance: UI -> engine
    // lease -> worker runs).
    await waitUntil(() => host.store.getTask('t-hub')?.status === 'running', { timeoutMs: 4000 })
    assert.equal(host.store.getTask('t-hub').status, 'running')
    // The third task stays accepted because maxWorkers=2 is saturated; an explicit
    // UI assign takes it through the plane: lease claim, engine dispatch, journal.
    const assigned = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-assign-0001', taskId: goal.body.tasks[0].taskId } } })
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body))
    assert.equal(assigned.body.data.lease.fence, 1)
    assert.equal(assigned.body.data.dispatch.status, 'running')
    assert.ok(Number.isInteger(assigned.body.data.dispatch.eventSeq))
    // Projection readback shows the same state the journal holds.
    const projection = await request(host.base, 'GET', '/projection', { headers: authed })
    const task = projection.body.tasks.find((t) => t.taskId === goal.body.tasks[0].taskId)
    assert.equal(task.status, 'running')
    assert.equal(task.attempts, 1)
    // Duplicate requestId replays the recorded outcome without a second dispatch.
    const replay = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-assign-0001', taskId: goal.body.tasks[0].taskId } } })
    assert.equal(replay.status, 200)
    assert.equal(replay.body.duplicate, true)
    const dispatchEvents = host.store.eventsSince(0, 10000).filter((e) => e.type === 'axio.task.dispatched' && e.taskId === goal.body.tasks[0].taskId)
    assert.equal(dispatchEvents.length, 1, 'the requestId replayed without a second dispatch')
  } finally { await host.cleanup() }
})

test('pause gate and expected state version refuse stale supervisors', async () => {
  const host = await bootBridge()
  try {
    // A stale expectedSeq is refused before any effect.
    const stale = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'dispatch.pause', payload: { requestId: 'ui-pause-stale-01', expectedSeq: 999999, reason: 'stale operator view' } } })
    assert.equal(stale.status, 409)
    assert.match(stale.body.reason, /expected journal seq/)
    // The current head is what the UI reads from the surface; a fresh supervisor
    // using it must succeed even though receipts have advanced the journal.
    const surface = await request(host.base, 'GET', '/command/surface', { headers: authed })
    const head = surface.body.eventSeq
    const paused = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'dispatch.pause', payload: { requestId: 'ui-pause-0001', expectedSeq: head, reason: 'operator pause' } } })
    assert.equal(paused.status, 200, JSON.stringify(paused.body))
    // A closed gate refuses assignment with a structured 409.
    const refused = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-assign-closed', taskId: 't-later' } } })
    assert.equal(refused.status, 409)
    assert.equal(refused.body.code, 'BLOCKED')
    assert.equal(host.store.eventsSince(0, 10000).some((e) => e.type === 'axio.task.dispatched' && e.taskId === 't-later'), false)
    const resumed = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'dispatch.resume', payload: { requestId: 'ui-resume-0001', reason: 'operator resume' } } })
    assert.equal(resumed.status, 200, JSON.stringify(resumed.body))
  } finally { await host.cleanup() }
})

test('cancel removes an accepted task; running tasks refuse with an honest reason', async () => {
  const host = await bootBridge()
  try {
    // Give t-hub a running worker first: an explicit UI assign.
    const assigned = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-cancel-assign', taskId: 't-hub' } } })
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body))
    // An accepted task is cancellable.
    const cancelled = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.cancel', payload: { requestId: 'ui-cancel-0001', taskId: 't-later', reason: 'duplicate of another task' } } })
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body))
    assert.equal(cancelled.body.data.status, 'cancelled')
    // A running task is not cancellable from the plane — the worker must be stopped first.
    const runningRefusal = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.cancel', payload: { requestId: 'ui-cancel-0002', taskId: 't-hub' } } })
    assert.equal(runningRefusal.status, 409)
    assert.match(runningRefusal.body.reason, /running; only an accepted task/)
  } finally { await host.cleanup() }
})

test('P1 live sync: /events?since= returns contiguous events with headSeq for incremental client sync', async () => {
  const host = await bootBridge()
  try {
    // Journal currently has the seeded events; read the head first.
    const head = host.store.eventSeq
    const empty = await request(host.base, 'GET', `/events?since=${head}`, { headers: authed })
    assert.equal(empty.status, 200, JSON.stringify(empty.body))
    assert.equal(empty.body.ok, true)
    assert.deepEqual(empty.body.events, [], 'since=head ⇒ không có event mới (idle polling rẻ)')
    assert.equal(empty.body.headSeq, head, 'headSeq luôn kèm theo để client phát hiện gap')
    // since=0 trả toàn bộ log, contiguous từ 1.
    const all = await request(host.base, 'GET', '/events?since=0', { headers: authed })
    assert.equal(all.status, 200)
    assert.equal(all.body.events.length, head)
    assert.equal(all.body.events[0].seq, 1)
    assert.equal(all.body.headSeq, head)
    // since giữa trời (beyond head) ⇒ rỗng + headSeq — client tự nhận gap qua headSeq.
    const beyond = await request(host.base, 'GET', `/events?since=${head + 100}`, { headers: authed })
    assert.equal(beyond.status, 200)
    assert.deepEqual(beyond.body.events, [])
    assert.equal(beyond.body.headSeq, head)
  } finally { await host.cleanup() }
})

test('G1.4: task.cancel reaches the running dispatcher loop owner end to end', async () => {
  let release
  let markEntered
  const entered = new Promise((resolve) => { markEntered = resolve })
  const gate = new Promise((resolve) => { release = resolve })
  let modelCalls = 0
  const host = await bootBridge(null, { dispatcherCallModel: async () => {
    modelCalls += 1
    markEntered()
    await gate
    return { httpStatus: 200, id: 'm-c1', message: { content: null, tool_calls: [{ id: 'call_c1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'note.md', content: 'dispatcher loop baseline' }) } }] }, usage: { total_tokens: 25 }, elapsedMs: 3 }
  } })
  try {
    // The seeded hub tasks are accepted and the host ticker auto-dispatches them,
    // saturating maxWorkers=2. Operator flow: pause admission, cancel both seeds
    // (also exercises the accepted-cancel path), post the goal, then resume.
    const paused = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'dispatch.pause', payload: { requestId: 'ui-cancel-pause-01', reason: 'free workers for the cancel e2e' } } })
    assert.equal(paused.status, 200, JSON.stringify(paused.body))
    for (const [index, seeded] of ['t-hub', 't-later'].entries()) {
      const drop = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.cancel', payload: { requestId: `ui-cancel-seed-${index}`, taskId: seeded, reason: 'free workers for the cancel e2e' } } })
      assert.equal(drop.status, 200, JSON.stringify(drop.body))
    }
    const goal = await request(host.base, 'POST', '/goal', { headers: authed, body: { text: 'dispatcher cancel e2e', goalId: 'g-disp-cancel', parts: [{ name: 'loop', kind: 'analysis-dag', complexity: 'focused', spec: { description: 'cancel probe', dispatcher: true, writes: [{ path: 'note.md', content: 'dispatcher loop baseline' }], verifyChecks: [{ type: 'contains', path: 'note.md', text: 'dispatcher loop baseline' }] } }] } })
    assert.equal(goal.status, 202, JSON.stringify(goal.body))
    const taskId = goal.body.tasks[0].taskId
    const resumed = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'dispatch.resume', payload: { requestId: 'ui-cancel-resume-01', reason: 'run the cancel e2e target' } } })
    assert.equal(resumed.status, 200, JSON.stringify(resumed.body))
    await waitUntil(() => host.store.getTask(taskId)?.status === 'running', { timeoutMs: 4000 })
    await entered // loop is genuinely mid-flight on the gate
    const cancel = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.cancel', payload: { requestId: 'ui-cancel-loop-01', taskId, reason: 'operator changed mind' } } })
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body))
    assert.equal(cancel.body.data.evidence.source, 'bridge-engine.cancel:dispatcher-loop')
    assert.equal(cancel.body.data.evidence.cooperative, true)
    assert.ok(cancel.body.data.evidence.runId, 'evidence carries the runId of the loop asked to stop')
    release()
    await waitUntil(() => host.store.getTask(taskId)?.status === 'blocked', { timeoutMs: 4000 })
    const task = host.store.getTask(taskId)
    assert.match(String(task.statusReason), /cancelled by operator/, 'operator cancel is terminal — no automatic retry')
    assert.equal(task.dispatcher?.stoppedBy, 'cancelled')
    assert.equal(task.dispatcher?.usedTokens, 25, 'usage of the completed model call is still folded from the real response')
    assert.equal(modelCalls, 1, 'no model call after the cancel request')
    assert.equal(fs.existsSync(path.join(host.dirs.dshWork, 'note.md')), false, 'no side effect after the cancel request')
    const events = host.store.eventsSince(0, 10000)
    assert.equal(events.some((e) => e.type === 'axio.task.cancel.requested' && e.taskId === taskId), true, 'the cancel request is journalled')
    const ownerClose = events.filter((e) => e.type === 'axio.task.loop.owner' && e.taskId === taskId).at(-1)
    assert.equal(ownerClose?.payload?.open, false)
    assert.equal(ownerClose?.payload?.stoppedBy, 'cancelled', 'loop-owner trace closes with the cancelled outcome')
  } finally { await host.cleanup() }
})

test('worker.stop from the UI resolves the worker itself and exposes no process ids', async () => {
  const host = await bootBridge()
  let child = null
  try {
    // Give the task a REAL live child process owned by the executor.
    child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    host.dshExecutor.children.set(child.pid, child)
    const task = host.store.getTask('t-hub')
    task.dsh = { ...(task.dsh ?? {}), pid: child.pid }
    host.store.upsertTask(task)
    const assigned = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-stop-assign-01', taskId: 't-hub' } } })
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body))
    // Surface lists the task as stoppable WITHOUT any pid or handle field.
    const surface = await request(host.base, 'GET', '/command/surface', { headers: authed })
    assert.equal(surface.status, 200, `surface must answer 200: ${JSON.stringify(surface.body)}`)
    const entry = (surface.body.stoppable ?? []).find((s) => s.taskId === 't-hub')
    assert.ok(entry, `t-hub must be stoppable: ${JSON.stringify(surface.body.stoppable)}`)
    assert.deepEqual(Object.keys(entry).sort(), ['expectedFence', 'expectedStateVersion', 'source', 'taskId'], 'the surface must not expose process ids or handles')
    assert.equal(entry.expectedFence, 1)
    // Stop WITHOUT a handle: the backend resolves the single live worker itself.
    const stopped = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'worker.stop', payload: { requestId: 'ui-stop-0001', taskId: 't-hub', expectedFence: entry.expectedFence, expectedStateVersion: entry.expectedStateVersion, reason: 'stop from UI' } } })
    assert.equal(stopped.status, 200, JSON.stringify(stopped.body))
    // A SIGKILL stop reports the signal, never a fabricated exit code.
    assert.equal(stopped.body.data.evidence.exitCode, null)
    assert.ok(stopped.body.data.evidence.signal, 'the stop must carry the observed termination signal')
    assert.equal(child.killed || child.exitCode !== null || child.signalCode !== null, true, 'the child process really exited')
    // A stale state version is refused before any effect.
    const staleVersion = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'worker.stop', payload: { requestId: 'ui-stop-stale-01', taskId: 't-hub', expectedFence: 1, expectedStateVersion: 999999 } } })
    assert.equal(staleVersion.status, 409)
    assert.match(staleVersion.body.reason, /expected state version/)
    // A stale fence is refused by the lease manager.
    const staleFence = await request(host.base, 'POST', '/command', { headers: authed, body: { command: 'worker.stop', payload: { requestId: 'ui-stop-stale-02', taskId: 't-hub', expectedFence: 99 } } })
    assert.equal(staleFence.status, 409)
    assert.equal(staleFence.body.code, 'STALE_FENCE')
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) { try { child.kill('SIGKILL') } catch { /* already gone */ } }
    await host.cleanup()
  }
})

test('unauthenticated and forged-origin commands never reach the plane', async () => {
  const host = await bootBridge()
  try {
    const noToken = await request(host.base, 'POST', '/command', { body: { command: 'dispatch.pause', payload: { requestId: 'ui-noauth-0001' } } })
    assert.equal(noToken.status, 401)
    const wrongToken = await request(host.base, 'POST', '/command', { headers: { Authorization: 'Bearer not-the-token-aaaaaaaaaaaaaaaaaaaa' }, body: { command: 'dispatch.pause', payload: { requestId: 'ui-noauth-0002' } } })
    assert.equal(wrongToken.status, 401)
    const crossSite = await request(host.base, 'POST', '/command', { headers: { ...authed, 'sec-fetch-site': 'cross-site' }, body: { command: 'dispatch.pause', payload: { requestId: 'ui-noauth-0003' } } })
    assert.equal(crossSite.status, 403)
    // Nothing was written by any refused request.
    assert.equal(host.store.eventsSince(0, 10000).some((e) => e.type.startsWith('axio.command.')), false)
  } finally { await host.cleanup() }
})

test('restart replays requestId as DUPLICATE without duplicating the dispatch', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cmd-http-'))
  // Seed the journal once; both boots load this same home.
  const seeder = new BridgeStore(home)
  seeder.load()
  seeder.acquireWriter()
  seeder.append('axio.goal.accepted', { goalId: 'g-ui', payload: { text: 'restart acceptance' } })
  seeder.append('axio.task.planned', { goalId: 'g-ui', taskId: 't-hub', payload: { taskId: 't-hub', name: 'hub-task', executor: 'hub-orchestrator', idempotencyKey: 'axio:g-ui:hub-task', status: 'accepted', spec: { description: 'd', pool: ['axio-mock/planner'] } } })
  seeder.close()
  const first = await bootBridge(home)
  let journalBefore = null
  let taskAfterFirst = null
  try {
    const assigned = await request(first.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-restart-0001', taskId: 't-hub' } } })
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body))
    const surface = await request(first.base, 'GET', '/command/surface', { headers: authed })
    journalBefore = surface.body.eventSeq
    taskAfterFirst = JSON.stringify(first.store.getTask('t-hub'))
  } finally { await first.cleanup() }

  // Restart: fresh server + engine + plane over the SAME journal, like the
  // plugin disposer -> reboot. The replayed requestId must return the recorded
  // outcome and must not dispatch again.
  const second = await bootBridge(home)
  try {
    const replay = await request(second.base, 'POST', '/command', { headers: authed, body: { command: 'task.assign', payload: { requestId: 'ui-restart-0001', taskId: 't-hub' } } })
    assert.equal(replay.status, 200, JSON.stringify(replay.body))
    assert.equal(replay.body.duplicate, true, 'the restarted plane must recognise the answered requestId')
    const dispatchEvents = second.store.eventsSince(0, 10000).filter((e) => e.type === 'axio.task.dispatched' && e.taskId === 't-hub')
    assert.equal(dispatchEvents.length, 1, 'exactly one dispatch across the restart')
    assert.equal(second.store.eventSeq, journalBefore, 'the replay appended no events')
    // The rebuilt task matches the live state in every meaningful field; derived
    // timestamps may differ by the fold's own event-time source.
    const rebuilt = second.store.getTask('t-hub')
    const before = JSON.parse(taskAfterFirst)
    assert.equal(rebuilt.status, before.status)
    assert.equal(rebuilt.attempts, before.attempts)
    assert.equal(rebuilt.hub?.hubTaskId ?? null, before.hub?.hubTaskId ?? null)
    assert.equal(rebuilt.hub?.runId ?? null, before.hub?.runId ?? null)
  } finally { await second.cleanup() }
})
