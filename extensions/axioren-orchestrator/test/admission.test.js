import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

function fixture(maxWorkers = 2) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-admission-'))
  const store = new BridgeStore(root); store.load()
  const calls = []
  const dsh = { cliEntry: 'controlled', spawn() { calls.push(true); return { pid: 900000 + calls.length, exitPromise: new Promise(() => {}) } } }
  const engine = new BridgeEngine({ store, dshExecutor: dsh, hubExecutor: {}, dirs: { workRoot: root, dshWork: root, hubWork: root }, scratchRoot: root, isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root }, env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' }, maxWorkers })
  return { engine, store, calls }
}
const part = (name, dependsOn = []) => ({ name, complexity: 'focused', dependsOn, spec: { writes: [] } })

for (const [name, parts] of [
  ['duplicate task names', [part('a'), part('a')]],
  ['missing dependency', [part('a', ['missing'])]],
  ['cycle', [part('a', ['b']), part('b', ['a'])]],
  ['malformed spec', [{ ...part('a'), spec: { writes: [{ path: 42, content: 'x' }] } }]],
]) test(`${name}: no partial events or spawn`, () => {
  const { engine, store, calls } = fixture()
  assert.throws(() => engine.acceptGoal({ text: name, parts }), e => e.code === 'invalid-goal' && e.status === 422)
  assert.equal(calls.length, 0); assert.equal(store.eventSeq, 0); assert.equal(store.state.goals.length, 0)
})

test('dependent waits for verified prerequisite, dispatches once, failure blocks downstream', () => {
  const { engine, store, calls } = fixture()
  const { tasks } = engine.acceptGoal({ text: 'dag', parts: [part('a'), part('b', ['a'])] })
  assert.equal(calls.length, 1); assert.equal(tasks[1].status, 'accepted')
  tasks[0].status = 'done'; tasks[0].verdict = 'verified'; engine.finishTask(tasks[0])
  assert.equal(calls.length, 2); engine.finishTask(tasks[0]); assert.equal(calls.length, 2)
  const failed = fixture()
  const graph = failed.engine.acceptGoal({ text: 'failure', parts: [part('x'), part('y', ['x'])] })
  graph.tasks[0].status = 'failed'; failed.engine.finishTask(graph.tasks[0])
  assert.equal(failed.calls.length, 1); assert.equal(graph.tasks[1].status, 'blocked')
  assert.equal(store.state.tasks.length, 2)
})

test('worker cap queues independent tasks and preserves stable task identities', () => {
  const { engine, calls } = fixture(1)
  const input = { goalId: 'stable', text: 'cap', parts: [part('a'), part('b')] }
  const result = engine.acceptGoal(input)
  assert.equal(calls.length, 1); assert.equal(result.tasks[1].status, 'accepted')
  assert.equal(engine.acceptGoal(input).duplicate, true); assert.equal(calls.length, 1)
  result.tasks[0].status = 'done'; result.tasks[0].verdict = 'verified'; engine.finishTask(result.tasks[0])
  assert.equal(calls.length, 2)
})

test('malformed model, dependency and verification fields cannot partially admit', () => {
  for (const invalid of [{ complexity: {} }, { needsIndependentVerify: 'yes' }, { spec: { pool: 'model' } }, { spec: { verifyChecks: [{type:'sha256-equals',path:'a'}] } }, { spec: { env: { DATABASE_URL: 42 } } }, { spec: { env: [] } }, { spec: { env: { OPENCODE_CONFIG_CONTENT: '{}' } } }, { spec: { env: { PATH: '/tmp' } } }, { spec: { env: { AXIO_HOME: '/x' } } }, { spec: { fallbackModels: ['ok', '-bad'] } }, { spec: { fallbackModels: 'one' } }]) {
    const { engine, store, calls } = fixture()
    assert.throws(() => engine.acceptGoal({ text: 'invalid fields', parts: [{ ...part('a'), ...invalid }] }), e => e.code === 'invalid-goal')
    assert.equal(store.eventSeq, 0); assert.equal(calls.length, 0)
  }
})
