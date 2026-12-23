import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from '../src/store.js'
import { startRustSidecar } from '../src/rust-runtime.js'
import { requestSidecar } from '../src/sidecar-client.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('Hybrid E2E: BridgeStore(sidecar) full goal lifecycle, projection parity, and restart continuity', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-hybrid-e2e-'))
  let runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  t.after(async () => {
    await runtime?.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  const store = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store.load()
  store.acquireWriter()

  // Concurrent Node writer must fail closed while sidecar owns writer.sqlite
  const rival = new BridgeStore(home)
  assert.throws(() => rival.acquireWriter(), (error) => error.code === 'writer-busy')
  rival.close()

  const health = requestSidecar({ port: runtime.port, token: runtime.token, request: { op: 'health' } })
  assert.equal(health.status, 'healthy')
  assert.equal(health.writer_lock_held, true)

  const e1 = store.append('axio.goal.accepted', { goalId: 'g-hybrid', payload: { text: 'hybrid lifecycle' } })
  const e2 = store.append('axio.task.planned', {
    goalId: 'g-hybrid',
    taskId: 't-hybrid-1',
    payload: { taskId: 't-hybrid-1', name: 't1', executor: 'dsh-agent-loop', spec: { writes: [] } },
  })
  const e3 = store.append('axio.task.dispatched', {
    goalId: 'g-hybrid',
    taskId: 't-hybrid-1',
    payload: { executor: 'dsh-agent-loop', attempt: 1 },
  })
  const e4 = store.append('axio.task.verify', {
    goalId: 'g-hybrid',
    taskId: 't-hybrid-1',
    payload: { passed: true, results: [{ ok: true }], source: 'bridge-node' },
  })
  const e5 = store.append('axio.task.done', {
    goalId: 'g-hybrid',
    taskId: 't-hybrid-1',
    payload: { reason: 'verified' },
  })
  const e6 = store.append('axio.verdict.issued', {
    goalId: 'g-hybrid',
    payload: { verdict: 'verified', summary: 'hybrid pass' },
  })

  assert.deepEqual([e1.seq, e2.seq, e3.seq, e4.seq, e5.seq, e6.seq], [1, 2, 3, 4, 5, 6])
  assert.equal(store.eventSeq, 6)
  assert.equal(store.getGoal('g-hybrid').verdict, 'verified')

  const sidecarEvents = requestSidecar({
    port: runtime.port,
    token: runtime.token,
    request: { op: 'events_since', seq: 0, limit: 20 },
  })
  assert.equal(sidecarEvents.events.length, 6)

  const sidecarProj = requestSidecar({
    port: runtime.port,
    token: runtime.token,
    request: { op: 'projection' },
  })
  assert.equal(sidecarProj.head, 6)
  assert.equal(sidecarProj.state.goals[0].verdict, 'verified')
  assert.equal(sidecarProj.state.tasks[0].status, 'done')

  store.close()
  await runtime.close()

  // Restart sidecar and verify continuity
  runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  const reopened = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  reopened.load()
  reopened.acquireWriter()
  assert.equal(reopened.eventSeq, 6)
  assert.equal(reopened.getGoal('g-hybrid').verdict, 'verified')

  const e7 = reopened.append('axio.goal.accepted', { goalId: 'g-hybrid-2', payload: { text: 'after restart' } })
  assert.equal(e7.seq, 7)
  reopened.close()
})

test('Hybrid E2E: BridgeStore fails closed on sidecar death without silent Node fallback', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-hybrid-fail-'))
  const runtime = startRustSidecar({ home, repoRoot, env: {}, log: () => {} })
  t.after(async () => {
    await runtime.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
  })

  const store = new BridgeStore(home, { sidecar: { port: runtime.port, token: runtime.token } })
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g-before-crash', payload: { text: 'ok' } })

  await runtime.close()
  const journalBefore = fs.readFileSync(path.join(home, 'events.jsonl'), 'utf8')

  assert.throws(
    () => store.append('axio.goal.accepted', { goalId: 'g-after-crash', payload: { text: 'must fail' } }),
    (error) => error.code === 'SIDECAR_IPC_FAILED',
  )
  assert.equal(store.failed, true)
  assert.equal(fs.readFileSync(path.join(home, 'events.jsonl'), 'utf8'), journalBefore)
  store.close()
})
