import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

function sanitizeSegment(value) {
  return String(value ?? 'task')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'task'
}

/**
 * Create an isolated git worktree and branch for a single task execution.
 * @param {object} options
 * @param {string} options.repoDir Path to the backing git repository.
 * @param {string} options.worktreesRoot Parent directory confining all worktree directories.
 * @param {string} options.taskId Task identifier used to name the branch and worktree folder.
 * @param {string} [options.baseRef] Starting git ref (defaults to `HEAD`).
 * @returns {{ taskId: string, worktreePath: string, branch: string, repoDir: string }}
 */
export function createTaskWorktree({ repoDir, worktreesRoot, taskId, baseRef = 'HEAD' }) {
  const resolvedRepo = path.resolve(repoDir)
  const resolvedRoot = path.resolve(worktreesRoot)
  fs.mkdirSync(resolvedRoot, { recursive: true })
  const nonce = crypto.randomBytes(4).toString('hex')
  const safeName = `${sanitizeSegment(taskId)}-${nonce}`
  const targetPath = path.resolve(resolvedRoot, safeName)
  if (!targetPath.startsWith(resolvedRoot + path.sep)) {
    throw new Error('worktree target escaped worktreesRoot')
  }
  const branch = `axio-wt-${safeName}`
  execFileSync('git', ['-C', resolvedRepo, 'worktree', 'add', '-b', branch, targetPath, baseRef], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return { taskId, worktreePath: targetPath, branch, repoDir: resolvedRepo }
}

/**
 * Remove a task worktree and delete its temporary branch idempotently.
 * @param {object} options
 * @param {string} options.repoDir Path to the backing git repository.
 * @param {string} options.worktreePath Path returned by `createTaskWorktree`.
 * @param {string} [options.branch] Branch name returned by `createTaskWorktree`.
 * @returns {{ removed: boolean, branchDeleted: boolean }}
 */
export function cleanupTaskWorktree({ repoDir, worktreePath, branch = null }) {
  const resolvedRepo = path.resolve(repoDir)
  const resolvedWorktree = path.resolve(worktreePath)
  let removed = false
  if (fs.existsSync(resolvedWorktree)) {
    execFileSync('git', ['-C', resolvedRepo, 'worktree', 'remove', '--force', resolvedWorktree], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    removed = true
  } else {
    execFileSync('git', ['-C', resolvedRepo, 'worktree', 'prune'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  }
  let branchDeleted = false
  if (branch) {
    try {
      execFileSync('git', ['-C', resolvedRepo, 'branch', '-D', branch], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      branchDeleted = true
    } catch {
      branchDeleted = false
    }
  }
  return { removed, branchDeleted }
}
