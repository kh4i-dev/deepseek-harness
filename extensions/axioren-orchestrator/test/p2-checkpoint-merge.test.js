import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  createCheckpoint,
  listCheckpoints,
  rollbackToCheckpoint,
  diffWorktree,
  mergeWorktree,
  createPullRequest,
  WorktreeGitError,
  GIT_OP_CODES,
} from '../src/worktree-git-ops.js'

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim()
}

function createTempRepo() {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-p2-git-'))
  const repoDir = path.join(base, 'repo')
  fs.mkdirSync(repoDir, { recursive: true })
  git(repoDir, ['init', '-b', 'main'])
  git(repoDir, ['config', 'user.name', 'Test Runner'])
  git(repoDir, ['config', 'user.email', 'test@axioren.local'])
  git(repoDir, ['config', 'core.autocrlf', 'false'])
  fs.writeFileSync(path.join(repoDir, 'shared.txt'), 'line 1\nline 2\nline 3\n', 'utf8')
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Temp Repo\n', 'utf8')
  git(repoDir, ['add', '-A'])
  git(repoDir, ['commit', '-m', 'initial commit'])
  return { base, repoDir }
}

function addWorktree(repoDir, base, name, branchName, startPoint = 'main') {
  const wtPath = path.join(base, name)
  git(repoDir, ['worktree', 'add', '-b', branchName, wtPath, startPoint])
  return wtPath
}

function cleanupTemp(base) {
  fs.rmSync(base, { recursive: true, force: true })
}

test('createCheckpoint (turn 1 & turn 2), listCheckpoints, diffWorktree, and rollbackToCheckpoint', () => {
  const { base, repoDir } = createTempRepo()
  try {
    const wtPath = addWorktree(repoDir, base, 'wt-task-1', 'task/task-1')

    // Turn 1: modify shared.txt and add turn1.txt
    fs.writeFileSync(path.join(wtPath, 'shared.txt'), 'line 1\nline 2 (turn 1)\nline 3\n', 'utf8')
    fs.writeFileSync(path.join(wtPath, 'turn1.txt'), 'created in turn 1\n', 'utf8')
    const cp1 = createCheckpoint({
      worktreePath: wtPath,
      taskId: 'task-1',
      turn: 1,
      message: 'checkpoint turn 1',
    })
    assert.equal(cp1.ok, true)
    assert.equal(cp1.changed, true)
    assert.equal(cp1.turn, 1)
    assert.equal(cp1.ref, 'refs/axio/checkpoints/task-1/1')
    assert.match(cp1.sha, /^[0-9a-f]{40}$/)

    // Turn 2: overwrite shared.txt and add turn2.txt
    fs.writeFileSync(path.join(wtPath, 'shared.txt'), 'line 1\nline 2 (turn 2)\nline 3\n', 'utf8')
    fs.writeFileSync(path.join(wtPath, 'turn2.txt'), 'created in turn 2\n', 'utf8')
    const cp2 = createCheckpoint({
      worktreePath: wtPath,
      taskId: 'task-1',
      turn: 2,
      message: 'checkpoint turn 2',
    })
    assert.equal(cp2.ok, true)
    assert.equal(cp2.changed, true)
    assert.equal(cp2.turn, 2)
    assert.equal(cp2.ref, 'refs/axio/checkpoints/task-1/2')
    assert.notEqual(cp2.sha, cp1.sha)

    // Turn 3: clean working tree should succeed with changed: false and HEAD sha
    const cp3 = createCheckpoint({
      worktreePath: wtPath,
      taskId: 'task-1',
      turn: 3,
      message: 'clean turn 3',
    })
    assert.equal(cp3.ok, true)
    assert.equal(cp3.changed, false)
    assert.equal(cp3.sha, cp2.sha)
    assert.equal(cp3.ref, 'refs/axio/checkpoints/task-1/3')

    // listCheckpoints from repoDir sees all refs ordered by turn ascending
    const list = listCheckpoints({ repoDir, taskId: 'task-1' })
    assert.equal(list.length, 3)
    assert.deepEqual(list.map((c) => c.turn), [1, 2, 3])
    assert.equal(list[0].ref, 'refs/axio/checkpoints/task-1/1')
    assert.equal(list[0].sha, cp1.sha)
    assert.equal(list[0].message, 'checkpoint turn 1')
    assert.ok(Date.parse(list[0].timestamp) > 0, `expected ISO timestamp, got ${list[0].timestamp}`)
    assert.equal(list[1].sha, cp2.sha)
    assert.equal(list[1].message, 'checkpoint turn 2')

    // diffWorktree from main to task/task-1
    const diff = diffWorktree({ repoDir, baseRef: 'main', branch: 'task/task-1' })
    assert.equal(diff.ok, true)
    assert.match(diff.stat, /shared\.txt/)
    assert.match(diff.stat, /turn1\.txt/)
    assert.match(diff.stat, /turn2\.txt/)
    const paths = diff.files.map((f) => f.path).sort()
    assert.deepEqual(paths, ['shared.txt', 'turn1.txt', 'turn2.txt'])
    const sharedFile = diff.files.find((f) => f.path === 'shared.txt')
    assert.equal(sharedFile.status, 'M')
    assert.equal(sharedFile.additions, 1)
    assert.equal(sharedFile.deletions, 1)
    assert.match(diff.patch, /\+line 2 \(turn 2\)/)

    // Add untracked dirt after turn 2, then rollback to turn 1
    fs.writeFileSync(path.join(wtPath, 'untracked.tmp'), 'junk\n', 'utf8')
    fs.mkdirSync(path.join(wtPath, 'untracked-dir'), { recursive: true })
    fs.writeFileSync(path.join(wtPath, 'untracked-dir', 'a.txt'), 'junk dir\n', 'utf8')

    const rb = rollbackToCheckpoint({ worktreePath: wtPath, sha: cp1.sha })
    assert.equal(rb.ok, true)
    assert.equal(rb.sha, cp1.sha)

    // Verify worktree files match turn 1 exactly
    assert.equal(fs.readFileSync(path.join(wtPath, 'shared.txt'), 'utf8'), 'line 1\nline 2 (turn 1)\nline 3\n')
    assert.equal(fs.readFileSync(path.join(wtPath, 'turn1.txt'), 'utf8'), 'created in turn 1\n')
    assert.equal(fs.existsSync(path.join(wtPath, 'turn2.txt')), false)
    assert.equal(fs.existsSync(path.join(wtPath, 'untracked.tmp')), false)
    assert.equal(fs.existsSync(path.join(wtPath, 'untracked-dir')), false)
    assert.equal(git(wtPath, ['status', '--porcelain']), '')
  } finally {
    cleanupTemp(base)
  }
})

test('mergeWorktree performs clean --no-ff merge into targetBranch', () => {
  const { base, repoDir } = createTempRepo()
  try {
    const wtPath = addWorktree(repoDir, base, 'wt-clean', 'task/clean-feature')
    fs.writeFileSync(path.join(wtPath, 'feature.txt'), 'feature work\n', 'utf8')
    createCheckpoint({ worktreePath: wtPath, taskId: 'clean-feature', turn: 1, message: 'add feature' })

    const mainBefore = git(repoDir, ['rev-parse', 'main'])
    const merged = mergeWorktree({ repoDir, branch: 'task/clean-feature', targetBranch: 'main' })
    assert.equal(merged.ok, true)
    assert.match(merged.sha, /^[0-9a-f]{40}$/)
    assert.notEqual(merged.sha, mainBefore)
    assert.equal(merged.branch, 'task/clean-feature')
    assert.equal(merged.targetBranch, 'main')

    // Verify --no-ff created a 2-parent merge commit and target file is present
    const parents = git(repoDir, ['rev-list', '--parents', '-n', '1', 'HEAD']).split(' ')
    assert.equal(parents.length, 3, 'expected --no-ff merge commit with 2 parents')
    assert.equal(fs.readFileSync(path.join(repoDir, 'feature.txt'), 'utf8'), 'feature work\n')
    assert.equal(git(repoDir, ['status', '--porcelain']), '')
  } finally {
    cleanupTemp(base)
  }
})

test('mergeWorktree fails closed on same-line conflict, aborts merge, and leaves target repo clean', () => {
  const { base, repoDir } = createTempRepo()
  try {
    const wtA = addWorktree(repoDir, base, 'wt-a', 'task/agent-a')
    const wtB = addWorktree(repoDir, base, 'wt-b', 'task/agent-b')

    // Both worktrees edit line 2 of shared.txt differently
    fs.writeFileSync(path.join(wtA, 'shared.txt'), 'line 1\nline 2 edited by A\nline 3\n', 'utf8')
    createCheckpoint({ worktreePath: wtA, taskId: 'agent-a', turn: 1, message: 'agent A edit' })

    fs.writeFileSync(path.join(wtB, 'shared.txt'), 'line 1\nline 2 edited by B\nline 3\n', 'utf8')
    createCheckpoint({ worktreePath: wtB, taskId: 'agent-b', turn: 1, message: 'agent B edit' })

    // First merge succeeds
    const mergeA = mergeWorktree({ repoDir, branch: 'task/agent-a', targetBranch: 'main' })
    assert.equal(mergeA.ok, true)
    const headAfterA = git(repoDir, ['rev-parse', 'HEAD'])

    // Second merge conflicts -> must abort and return MERGE_CONFLICT
    const mergeB = mergeWorktree({ repoDir, branch: 'task/agent-b', targetBranch: 'main' })
    assert.equal(mergeB.ok, false)
    assert.equal(mergeB.code, GIT_OP_CODES.MERGE_CONFLICT)
    assert.deepEqual(mergeB.conflicts, ['shared.txt'])
    assert.equal(mergeB.aborted, true)

    // Verify target repo was cleanly aborted (no MERGE_HEAD, clean status, HEAD unchanged)
    assert.equal(git(repoDir, ['status', '--porcelain']), '')
    assert.equal(git(repoDir, ['rev-parse', 'HEAD']), headAfterA)
    assert.throws(() => git(repoDir, ['rev-parse', '--verify', 'MERGE_HEAD']))
    assert.equal(
      fs.readFileSync(path.join(repoDir, 'shared.txt'), 'utf8'),
      'line 1\nline 2 edited by A\nline 3\n',
    )
  } finally {
    cleanupTemp(base)
  }
})

test('validation rejects invalid refs, flag injection, and non-git directories cleanly', () => {
  const { base, repoDir } = createTempRepo()
  try {
    const nonGitDir = path.join(base, 'not-a-repo')
    fs.mkdirSync(nonGitDir, { recursive: true })

    assert.throws(
      () => createCheckpoint({ worktreePath: nonGitDir, taskId: 't1', turn: 1 }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.NOT_A_GIT_REPO,
    )

    assert.throws(
      () => rollbackToCheckpoint({ worktreePath: repoDir, sha: '--hard' }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.INVALID_REF,
    )

    assert.throws(
      () => rollbackToCheckpoint({ worktreePath: repoDir, sha: '0000000000000000000000000000000000000000' }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.INVALID_REF,
    )

    assert.throws(
      () => createCheckpoint({ worktreePath: repoDir, taskId: '../escape', turn: 1 }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.INVALID_REF,
    )

    assert.throws(
      () => createPullRequest({ repoDir, branch: 'main', base: 'main', title: '   ' }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.INVALID_ARGUMENT,
    )

    assert.throws(
      () => createPullRequest({ repoDir: nonGitDir, branch: 'feat', base: 'main', title: 'PR' }),
      (err) => err instanceof WorktreeGitError && err.code === GIT_OP_CODES.NOT_A_GIT_REPO,
    )
  } finally {
    cleanupTemp(base)
  }
})
