import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { cleanup, fixture, git, part, read, settle, write } from './helpers/worktree-chain.js'

after(cleanup)

test('each task of a chain starts from the verified work of the tasks before it', async () => {
  const seen = {}
  const { repo, store, engine } = fixture({
    a: write('a.txt', 'from a\n'),
    b: (cwd) => { seen.b = fs.readdirSync(cwd); write('b.txt', 'from b\n')(cwd) },
    c: (cwd) => { seen.c = fs.readdirSync(cwd); write('c.txt', 'from c\n')(cwd) },
  })
  engine.acceptGoal({ goalId: 'chain', text: 'chain', parts: [part('a', 'a.txt'), part('b', 'b.txt', ['a']), part('c', 'c.txt', ['b'])] })
  const [a, b, c] = await settle(store, ['a', 'b', 'c'])
  assert.deepEqual([a.status, b.status, c.status], ['done', 'done', 'done'], `${b.statusReason} ${c.statusReason}`)
  assert.ok(seen.b.includes('a.txt'))
  assert.ok(seen.c.includes('a.txt') && seen.c.includes('b.txt'))

  const diff = JSON.stringify(engine.diffTask(c.taskId))
  assert.ok(diff.includes('c.txt') && !diff.includes('a.txt') && !diff.includes('b.txt'), 'the diff shows only the work of c')
  assert.deepEqual(store.eventsSince(0, 1000).find((e) => e.type === 'axio.task.workspace.allocated' && e.taskId === c.taskId).payload.dependencies.map((d) => d.name), ['b'])

  for (const task of [a, b, c]) assert.equal(engine.mergeTask(task.taskId).ok, true)
  for (const name of ['a.txt', 'b.txt', 'c.txt']) assert.ok(fs.existsSync(path.join(repo, name)))
})

test('a task joining two branches gets both, and may change a file it inherited', async () => {
  const { store, engine } = fixture({
    a: write('shared.txt', 'one\n'),
    left: write('left.txt', 'l\n'),
    right: write('right.txt', 'r\n'),
    join: write('shared.txt', 'two\n'),
  })
  engine.acceptGoal({ goalId: 'diamond', text: 'diamond', parts: [
    part('a', 'shared.txt'), part('left', 'left.txt', ['a']), part('right', 'right.txt', ['a']), part('join', 'shared.txt', ['left', 'right']),
  ] })
  const [join] = await settle(store, ['join'])
  assert.equal(join.status, 'done', join.statusReason)
  assert.equal(join.gate ?? null, null)
  assert.deepEqual(['left.txt', 'right.txt', 'shared.txt'].map((name) => read(join, name)), ['l\n', 'r\n', 'two\n'])
})

test('a prerequisite that conflicts with the project blocks the task and leaves no worktree behind', async () => {
  const f = fixture({
    a: (cwd) => {
      write('base.txt', 'from a\n')(cwd)
      write('base.txt', 'from the user\n')(f.repo)
      git(f.repo, 'commit', '-am', 'user edit')
    },
    c: write('c.txt', 'c\n'),
  })
  f.engine.acceptGoal({ goalId: 'conflict', text: 'conflict', parts: [part('a', 'base.txt'), part('c', 'c.txt', ['a'])] })
  const [a, c] = await settle(f.store, ['a', 'c'])
  assert.equal(a.status, 'done', a.statusReason)
  assert.equal(c.status, 'blocked')
  assert.match(c.statusReason, /WORKSPACE_DEPENDENCY_CONFLICT.*"a" conflicts.*base\.txt/)
  assert.equal(git(f.repo, 'worktree', 'list').split('\n').length, 2, 'the project and the worktree of a')
  assert.equal(git(f.repo, 'status', '--porcelain'), '')
})

test('a prerequisite merged before the next task starts is taken from the project', async () => {
  const f = fixture({
    a: write('a.txt', 'a\n'),
    b: (cwd) => {
      assert.equal(f.engine.mergeTask(f.store.state.tasks.find((t) => t.name === 'a').taskId).ok, true)
      write('b.txt', 'b\n')(cwd)
    },
    c: write('c.txt', 'c\n'),
  })
  f.engine.acceptGoal({ goalId: 'merged', text: 'merged', parts: [part('a', 'a.txt'), part('b', 'b.txt', ['a']), part('c', 'c.txt', ['a', 'b'])] })
  const [c] = await settle(f.store, ['c'])
  assert.equal(c.status, 'done', c.statusReason)
  assert.deepEqual([read(c, 'a.txt'), read(c, 'b.txt')], ['a\n', 'b\n'])
})

test('a discarded prerequisite stops the task that needs it', async () => {
  const f = fixture({
    a: write('a.txt', 'a\n'),
    b: (cwd) => {
      f.engine.discardTask(f.store.state.tasks.find((t) => t.name === 'a').taskId)
      write('b.txt', 'b\n')(cwd)
    },
  })
  f.engine.acceptGoal({ goalId: 'discarded', text: 'discarded', parts: [part('a', 'a.txt'), part('b', 'b.txt', ['a']), part('c', 'c.txt', ['a', 'b'])] })
  const [c] = await settle(f.store, ['c'])
  assert.equal(c.status, 'blocked')
  assert.match(c.statusReason, /WORKSPACE_DEPENDENCY_UNAVAILABLE.*"a"/)
})
