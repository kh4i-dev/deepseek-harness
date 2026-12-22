import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { BridgeStore } from '../src/store.js'
import { cleanup, fixture, git, part, read, settle, write } from './helpers/worktree-chain.js'

after(cleanup)

for (const [label, options] of [
  ['without automatic checkpoints', { autoCheckpoint: false }],
  ['when finished worktrees are not kept', { autoCheckpoint: false, retainWorktree: false }],
]) {
  test(`work reaches the next task ${label}`, async () => {
    let seen = null
    const { store, engine } = fixture({
      a: write('a.txt', 'a\n'),
      b: (cwd) => { seen = fs.readdirSync(cwd); write('b.txt', 'b\n')(cwd) },
    }, options)
    engine.acceptGoal({ goalId: 'plain', text: 'plain', parts: [part('a', 'a.txt'), part('b', 'b.txt', ['a'])] })
    const [b] = await settle(store, ['b'])
    assert.equal(b.status, 'done', b.statusReason)
    assert.ok(seen.includes('a.txt'))
  })
}

for (const [label, options, merge] of [
  ['', {}, false],
  [' after a merge', {}, true],
  [' when finished worktrees are not kept', { retainWorktree: false }, false],
]) test(`a host restarted between two tasks still hands the work over${label}`, async () => {
  const f = fixture({ a: write('a.txt', 'a\n'), b: write('b.txt', 'b\n') }, options)
  const start = f.engine.dispatchTask.bind(f.engine)
  f.engine.dispatchTask = async (task) => { if (task.name === 'a') return start(task) }
  f.engine.acceptGoal({ goalId: 'restart', text: 'restart', parts: [part('a', 'a.txt'), part('b', 'b.txt', ['a'])] })
  const [a] = await settle(f.store, ['a'])
  if (merge) f.engine.mergeTask(a.taskId)
  f.engine.stopped = true

  const store = new BridgeStore(f.store.homeDir)
  store.load()
  const engine = f.build(store)
  await engine.dispatchTask(store.state.tasks.find((t) => t.name === 'b'))
  const [b] = await settle(store, ['b'])
  assert.equal(b.status, 'done', b.statusReason)
  assert.ok(git(f.repo, 'log', '--all', '--name-only', '--format=').includes('a.txt'))
  if (b.workspace.status !== 'released') assert.equal(read(b, 'a.txt'), 'a\n')
})
