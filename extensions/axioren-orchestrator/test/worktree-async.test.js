import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WorkspaceAllocator } from '../src/workspace-allocator.js'
import { createCheckpointAsync, mergeIntoWorktreeAsync } from '../src/worktree-git-ops.js'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim()

function makeRepo() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-worktree-async-'))
  const repo = path.join(root, 'repo')
  fs.mkdirSync(repo)
  git(repo, 'init', '-b', 'main')
  git(repo, 'config', 'user.name', 'AXIO Test')
  git(repo, 'config', 'user.email', 'axio-test@example.com')
  fs.writeFileSync(path.join(repo, 'README.md'), 'bench\n')
  git(repo, 'add', '-A')
  git(repo, 'commit', '-m', 'init')
  return { root, repo }
}

test('async worktree allocation and checkpoint do not block the event loop', async (t) => {
  const { root, repo } = makeRepo()
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  const allocator = new WorkspaceAllocator({ mode: 'worktree', repoDir: repo, worktreesRoot: path.join(root, 'worktrees') })

  let ticked = false
  setImmediate(() => { ticked = true })
  const first = await allocator.allocateAsync({ taskId: 'async-first' })
  assert.equal(ticked, true, 'a timer should run while the worktree is allocated')
  assert.equal(fs.existsSync(path.join(first.dir, 'README.md')), true)

  fs.writeFileSync(path.join(first.dir, 'change.txt'), 'one\n')
  ticked = false
  setImmediate(() => { ticked = true })
  const checkpoint = await createCheckpointAsync({ worktreePath: first.dir, taskId: 'async-first', turn: 1, message: 'async checkpoint' })
  assert.equal(ticked, true, 'a timer should run while the checkpoint is created')
  assert.equal(checkpoint.ok, true)
  assert.equal(checkpoint.changed, true)
  assert.equal(git(first.dir, 'show', '--name-only', '--format=', 'HEAD'), 'change.txt')

  const second = await allocator.allocateAsync({ taskId: 'async-second' })
  const merged = await mergeIntoWorktreeAsync({ worktreePath: second.dir, sha: checkpoint.sha })
  assert.equal(merged.ok, true)
  assert.equal(fs.readFileSync(path.join(second.dir, 'change.txt'), 'utf8').replaceAll('\r\n', '\n'), 'one\n')

  allocator.release(first)
  allocator.release(second)
})

test('concurrent allocations on one repository both succeed', async (t) => {
  const { root, repo } = makeRepo()
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  const allocator = new WorkspaceAllocator({ mode: 'worktree', repoDir: repo, worktreesRoot: path.join(root, 'worktrees') })
  const allocations = await Promise.all([
    allocator.allocateAsync({ taskId: 'parallel-a' }),
    allocator.allocateAsync({ taskId: 'parallel-b' }),
    allocator.allocateAsync({ taskId: 'parallel-c' }),
  ])
  assert.equal(new Set(allocations.map((allocation) => allocation.dir)).size, 3)
  for (const allocation of allocations) {
    assert.equal(fs.existsSync(path.join(allocation.dir, 'README.md')), true)
    allocator.release(allocation)
  }
})

test('async allocation reports the same errors as the synchronous path', async (t) => {
  const { root, repo } = makeRepo()
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  const allocator = new WorkspaceAllocator({ mode: 'worktree', repoDir: repo, worktreesRoot: path.join(root, 'worktrees') })
  await assert.rejects(() => allocator.allocateAsync({ taskId: 'bad', baseRef: 'no-such-ref' }), (error) => error.code === 'WORKSPACE_NOT_GIT')
  await assert.rejects(() => createCheckpointAsync({ worktreePath: repo, taskId: '../escape', turn: 1 }), (error) => error.code === 'INVALID_REF')
})
