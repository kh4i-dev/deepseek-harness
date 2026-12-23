import { execFile, execFileSync } from 'node:child_process'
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
 * Check whether `repoDir` is inside a valid git work tree.
 * @param {string} repoDir Directory to probe.
 * @returns {boolean}
 */
export function isGitRepository(repoDir) {
  if (!repoDir || typeof repoDir !== 'string') return false
  const resolved = path.resolve(repoDir)
  if (!fs.existsSync(resolved)) return false
  try {
    const out = execFileSync('git', ['-C', resolved, 'rev-parse', '--is-inside-work-tree'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    return out.trim() === 'true'
  } catch {
    return false
  }
}

/**
 * Resolve a git ref (default `HEAD`) to its full commit SHA, or `null` if unresolvable.
 * @param {string} repoDir Path to the backing git repository.
 * @param {string} [ref] Git ref to resolve.
 * @returns {string | null}
 */
export function resolveGitHead(repoDir, ref = 'HEAD') {
  if (!repoDir) return null
  const resolved = path.resolve(repoDir)
  try {
    const sha = execFileSync('git', ['-C', resolved, 'rev-parse', '--verify', ref], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim()
    return sha || null
  } catch {
    return null
  }
}

/**
 * List registered git worktrees from `git worktree list --porcelain`.
 * @param {string} repoDir Path to the backing git repository.
 * @returns {Array<{ path: string, head: string | null, branch: string | null }>}
 */
export function listRegisteredWorktrees(repoDir) {
  if (!isGitRepository(repoDir)) return []
  const resolved = path.resolve(repoDir)
  const raw = execFileSync('git', ['-C', resolved, 'worktree', 'list', '--porcelain'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  const entries = []
  let current = null
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      if (current) entries.push(current)
      current = null
      continue
    }
    if (line.startsWith('worktree ')) {
      if (current) entries.push(current)
      current = { path: path.resolve(line.slice('worktree '.length)), head: null, branch: null }
    } else if (current && line.startsWith('HEAD ')) {
      current.head = line.slice('HEAD '.length).trim()
    } else if (current && line.startsWith('branch ')) {
      const ref = line.slice('branch '.length).trim()
      current.branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref
    }
  }
  if (current) entries.push(current)
  return entries
}

/**
 * Create an isolated git worktree and branch for a single task execution.
 * @param {object} options
 * @param {string} options.repoDir Path to the backing git repository.
 * @param {string} options.worktreesRoot Parent directory confining all worktree directories.
 * @param {string} options.taskId Task identifier used to name the branch and worktree folder.
 * @param {string} [options.baseRef] Starting git ref (defaults to `HEAD`).
 * @returns {{ taskId: string, worktreePath: string, branch: string, repoDir: string, baseRef: string }}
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
    windowsHide: true,
  })
  return { taskId, worktreePath: targetPath, branch, repoDir: resolvedRepo, baseRef }
}

/**
 * Delete a worktree directory. On Windows another process (an agent CLI's background service, an
 * editor) can hold the directory itself after its files are gone; that empty leftover is accepted,
 * because `WorkspaceAllocator.reconcileOrphans` removes it later.
 * @param {string} dir Absolute worktree directory.
 * @returns {boolean} Whether the directory is gone.
 * @throws {Error} When files remain in the directory.
 */
export function removeWorktreeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true })
  } catch (error) {
    if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) throw error
  }
  return !fs.existsSync(dir)
}

/**
 * Remove a task worktree and delete its temporary branch idempotently.
 * @param {object} options
 * @param {string} options.repoDir Path to the backing git repository.
 * @param {string} options.worktreePath Path returned by `createTaskWorktree`.
 * @param {string | null} [options.branch] Branch name returned by `createTaskWorktree`.
 * @returns {{ removed: boolean, branchDeleted: boolean }}
 */
export function cleanupTaskWorktree({ repoDir, worktreePath, branch = null }) {
  const resolvedRepo = path.resolve(repoDir)
  const resolvedWorktree = path.resolve(worktreePath)
  let removed = false
  if (fs.existsSync(resolvedWorktree)) {
    try {
      execFileSync('git', ['-C', resolvedRepo, 'worktree', 'remove', '--force', resolvedWorktree], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
      removed = true
    } catch {
      removed = removeWorktreeDir(resolvedWorktree)
      execFileSync('git', ['-C', resolvedRepo, 'worktree', 'prune'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    }
  } else {
    try {
      execFileSync('git', ['-C', resolvedRepo, 'worktree', 'prune'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch { /* repo or git unavailable during cleanup */ }
  }
  let branchDeleted = false
  if (branch) {
    try {
      execFileSync('git', ['-C', resolvedRepo, 'branch', '-D', branch], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
      branchDeleted = true
    } catch {
      branchDeleted = false
    }
  }
  return { removed, branchDeleted }
}

const GIT_ASYNC_TIMEOUT_MS = 120_000
const GIT_ASYNC_MAX_BUFFER = 16 * 1024 * 1024

function runGitAsync(args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: GIT_ASYNC_TIMEOUT_MS,
      maxBuffer: GIT_ASYNC_MAX_BUFFER,
      ...options,
    }, (error, stdout, stderr) => {
      if (error) {
        if (error.stderr === undefined || error.stderr === '') error.stderr = String(stderr ?? '')
        reject(error)
        return
      }
      resolve(String(stdout ?? ''))
    })
  })
}

/** Async form of {@link isGitRepository} for bridge hot paths that must not block the event loop. */
export async function isGitRepositoryAsync(repoDir) {
  if (!repoDir || typeof repoDir !== 'string') return false
  const resolved = path.resolve(repoDir)
  if (!fs.existsSync(resolved)) return false
  try {
    const out = await runGitAsync(['-C', resolved, 'rev-parse', '--is-inside-work-tree'], { stdio: ['ignore', 'pipe', 'pipe'] })
    return out.trim() === 'true'
  } catch {
    return false
  }
}

/** Async form of {@link resolveGitHead} for bridge hot paths that must not block the event loop. */
export async function resolveGitHeadAsync(repoDir, ref = 'HEAD') {
  if (!repoDir) return null
  const resolved = path.resolve(repoDir)
  try {
    const sha = (await runGitAsync(['-C', resolved, 'rev-parse', '--verify', ref], { stdio: ['ignore', 'pipe', 'pipe'] })).trim()
    return sha || null
  } catch {
    return null
  }
}

/** Async form of {@link createTaskWorktree} for bridge hot paths that must not block the event loop. */
export async function createTaskWorktreeAsync({ repoDir, worktreesRoot, taskId, baseRef = 'HEAD' }) {
  const resolvedRepo = path.resolve(repoDir)
  const resolvedRoot = path.resolve(worktreesRoot)
  await fs.promises.mkdir(resolvedRoot, { recursive: true })
  const nonce = crypto.randomBytes(4).toString('hex')
  const safeName = `${sanitizeSegment(taskId)}-${nonce}`
  const targetPath = path.resolve(resolvedRoot, safeName)
  if (!targetPath.startsWith(resolvedRoot + path.sep)) {
    throw new Error('worktree target escaped worktreesRoot')
  }
  const branch = `axio-wt-${safeName}`
  await runGitAsync(['-C', resolvedRepo, 'worktree', 'add', '-b', branch, targetPath, baseRef], { stdio: ['ignore', 'pipe', 'pipe'] })
  return { taskId, worktreePath: targetPath, branch, repoDir: resolvedRepo, baseRef }
}
