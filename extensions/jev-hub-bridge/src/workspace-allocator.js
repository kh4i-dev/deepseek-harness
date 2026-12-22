import fs from 'node:fs'
import path from 'node:path'
import { toLongPath, withinDir } from './policy.js'
import {
  cleanupTaskWorktree,
  createTaskWorktree,
  createTaskWorktreeAsync,
  isGitRepository,
  isGitRepositoryAsync,
  listRegisteredWorktrees,
  removeWorktreeDir,
  resolveGitHead,
  resolveGitHeadAsync,
} from './saas/worktree-isolation.js'

export {
  cleanupTaskWorktree,
  createTaskWorktree,
  createTaskWorktreeAsync,
  isGitRepository,
  isGitRepositoryAsync,
  listRegisteredWorktrees,
  resolveGitHead,
  resolveGitHeadAsync,
}

export const WORKSPACE_MODES = ['shared', 'worktree']

export const WORKSPACE_ERROR_CODES = {
  NOT_GIT: 'WORKSPACE_NOT_GIT',
  INVALID_MODE: 'WORKSPACE_INVALID_MODE',
  ALLOCATE_FAILED: 'WORKSPACE_ALLOCATE_FAILED',
  DEPENDENCY_CONFLICT: 'WORKSPACE_DEPENDENCY_CONFLICT',
  DEPENDENCY_UNAVAILABLE: 'WORKSPACE_DEPENDENCY_UNAVAILABLE',
}

/**
 * Structured workspace allocation error with deterministic error codes.
 */
export class WorkspaceError extends Error {
  /**
   * @param {object} options
   * @param {string} options.code Machine-readable error code.
   * @param {string} options.message Human-readable diagnostic message.
   * @param {object} [options.detail] Structured diagnostic details.
   */
  constructor({ code, message, detail = {} }) {
    super(message)
    this.name = 'WorkspaceError'
    this.code = code
    this.detail = detail
  }
}

/**
 * Resolve the workspace mode from explicit option or `AXIO_WORKSPACE_MODE`.
 * Defaults to `'shared'` when unspecified so legacy non-git runs remain compatible.
 * @param {object} [options]
 * @param {string} [options.mode] Explicit mode override.
 * @param {object} [options.env] Environment map (defaults to `process.env`).
 * @returns {'shared' | 'worktree'}
 */
export function resolveWorkspaceMode({ mode, env = process.env } = {}) {
  const raw = mode !== undefined && mode !== null ? mode : env?.AXIO_WORKSPACE_MODE
  if (raw === undefined || raw === null || String(raw).trim() === '') return 'shared'
  const normalized = String(raw).trim().toLowerCase()
  if (!WORKSPACE_MODES.includes(normalized)) {
    throw new WorkspaceError({
      code: WORKSPACE_ERROR_CODES.INVALID_MODE,
      message: `invalid AXIO_WORKSPACE_MODE "${String(raw)}" (expected shared|worktree)`,
      detail: { mode: raw },
    })
  }
  return normalized
}

function normPath(targetPath) {
  return toLongPath(targetPath).toLowerCase()
}

/**
 * Per-task workspace allocator supporting `shared` and isolated `worktree` modes.
 */
export class WorkspaceAllocator {
  /**
   * @param {object} options
   * @param {string} [options.mode] `'shared'` or `'worktree'` (falls back to `AXIO_WORKSPACE_MODE`, default `'shared'`).
   * @param {object} [options.env] Environment map.
   * @param {string} options.repoDir Shared workspace directory / backing git repository.
   * @param {string} [options.worktreesRoot] Parent directory confining task worktrees.
   * @param {string} [options.baseRef] Default git ref for worktree creation (`'HEAD'`).
   * @param {(line: string) => void} [options.log] Logger callback.
   */
  constructor({ mode, env = process.env, repoDir, worktreesRoot = null, baseRef = 'HEAD', log = () => {} } = {}) {
    this.mode = resolveWorkspaceMode({ mode, env })
    this.repoDir = repoDir ? path.resolve(repoDir) : null
    this.worktreesRoot = worktreesRoot
      ? path.resolve(worktreesRoot)
      : (this.repoDir ? path.join(this.repoDir, '.axio-worktrees') : null)
    this.baseRef = baseRef
    this.log = log
    this.#allocateQueue = Promise.resolve()
  }

  /** Serializes worktree allocations: concurrent `git worktree add` on one repository fails. */
  #allocateQueue

  /**
   * Fail loud with `WORKSPACE_NOT_GIT` if `worktree` mode targets a non-git directory.
   */
  assertGitRepo() {
    if (this.mode !== 'worktree') return true
    if (!this.repoDir || !isGitRepository(this.repoDir)) {
      throw new WorkspaceError({
        code: WORKSPACE_ERROR_CODES.NOT_GIT,
        message: `worktree mode requires a git repository, got: ${String(this.repoDir ?? 'unset')}`,
        detail: { repoDir: this.repoDir ?? null, mode: this.mode },
      })
    }
    return true
  }

  /**
   * Allocate a workspace directory for a task.
   * @param {object} options
   * @param {string} options.taskId Task identifier.
   * @param {string} [options.baseRef] Optional git ref override.
   * @returns {{ mode: 'shared' | 'worktree', dir: string, branch: string | null, baseRef: string | null, baseSha: string | null, repoDir: string, allocated: boolean }}
   */
  allocate({ taskId, baseRef } = {}) {
    if (this.mode === 'shared') {
      if (!this.repoDir) {
        throw new WorkspaceError({
          code: WORKSPACE_ERROR_CODES.ALLOCATE_FAILED,
          message: 'shared workspace allocation requires repoDir',
          detail: { taskId },
        })
      }
      fs.mkdirSync(this.repoDir, { recursive: true })
      return {
        mode: 'shared',
        dir: path.resolve(this.repoDir),
        branch: null,
        baseRef: null,
        baseSha: null,
        repoDir: path.resolve(this.repoDir),
        allocated: false,
      }
    }

    this.assertGitRepo()
    const resolvedRef = baseRef ?? this.baseRef ?? 'HEAD'
    const baseSha = resolveGitHead(this.repoDir, resolvedRef)
    if (!baseSha) {
      throw new WorkspaceError({
        code: WORKSPACE_ERROR_CODES.NOT_GIT,
        message: `git repository at ${this.repoDir} has no resolvable ref "${resolvedRef}"`,
        detail: { repoDir: this.repoDir, baseRef: resolvedRef, mode: this.mode },
      })
    }
    const wt = createTaskWorktree({
      repoDir: this.repoDir,
      worktreesRoot: this.worktreesRoot,
      taskId,
      baseRef: resolvedRef,
    })
    return {
      mode: 'worktree',
      dir: wt.worktreePath,
      branch: wt.branch,
      baseRef: resolvedRef,
      baseSha,
      repoDir: wt.repoDir,
      allocated: true,
    }
  }

  /**
   * Async allocation for the bridge dispatch path: the Git subprocesses run through
   * `execFile` so worktree creation does not block the event loop.
   * @param {object} options Same shape as {@link WorkspaceAllocator#allocate}.
   * @returns {Promise<{ mode: 'shared' | 'worktree', dir: string, branch: string | null, baseRef: string | null, baseSha: string | null, repoDir: string, allocated: boolean }>}
   */
  allocateAsync(options = {}) {
    const run = this.#allocateQueue.then(() => this.#allocateWorktree(options))
    this.#allocateQueue = run.then(() => undefined, () => undefined)
    return run
  }

  async #allocateWorktree({ taskId, baseRef } = {}) {
    if (this.mode === 'shared') {
      if (!this.repoDir) {
        throw new WorkspaceError({
          code: WORKSPACE_ERROR_CODES.ALLOCATE_FAILED,
          message: 'shared workspace allocation requires repoDir',
          detail: { taskId },
        })
      }
      await fs.promises.mkdir(this.repoDir, { recursive: true })
      return {
        mode: 'shared',
        dir: path.resolve(this.repoDir),
        branch: null,
        baseRef: null,
        baseSha: null,
        repoDir: path.resolve(this.repoDir),
        allocated: false,
      }
    }

    if (!this.repoDir || !(await isGitRepositoryAsync(this.repoDir))) {
      throw new WorkspaceError({
        code: WORKSPACE_ERROR_CODES.NOT_GIT,
        message: `worktree mode requires a git repository, got: ${String(this.repoDir ?? 'unset')}`,
        detail: { repoDir: this.repoDir ?? null, mode: this.mode },
      })
    }
    const resolvedRef = baseRef ?? this.baseRef ?? 'HEAD'
    const baseSha = await resolveGitHeadAsync(this.repoDir, resolvedRef)
    if (!baseSha) {
      throw new WorkspaceError({
        code: WORKSPACE_ERROR_CODES.NOT_GIT,
        message: `git repository at ${this.repoDir} has no resolvable ref "${resolvedRef}"`,
        detail: { repoDir: this.repoDir, baseRef: resolvedRef, mode: this.mode },
      })
    }
    const wt = await createTaskWorktreeAsync({
      repoDir: this.repoDir,
      worktreesRoot: this.worktreesRoot,
      taskId,
      baseRef: resolvedRef,
    })
    return {
      mode: 'worktree',
      dir: wt.worktreePath,
      branch: wt.branch,
      baseRef: resolvedRef,
      baseSha,
      repoDir: wt.repoDir,
      allocated: true,
    }
  }

  /**
   * Release a previously allocated task workspace idempotently.
   * @param {object | null} allocation Allocation metadata from `allocate()`.
   * @returns {{ mode: string, dir: string | null, branch: string | null, baseRef: string | null, removed: boolean, branchDeleted: boolean }}
   */
  release(allocation) {
    if (!allocation || allocation.mode !== 'worktree' || !allocation.dir) {
      return {
        mode: allocation?.mode ?? this.mode,
        dir: allocation?.dir ?? null,
        branch: allocation?.branch ?? null,
        baseRef: allocation?.baseRef ?? null,
        removed: false,
        branchDeleted: false,
      }
    }
    const repoDir = allocation.repoDir ?? this.repoDir
    if (!repoDir || !isGitRepository(repoDir)) {
      return {
        mode: 'worktree',
        dir: allocation.dir,
        branch: allocation.branch ?? null,
        baseRef: allocation.baseRef ?? null,
        removed: false,
        branchDeleted: false,
      }
    }
    const res = cleanupTaskWorktree({
      repoDir,
      worktreePath: allocation.dir,
      branch: allocation.branch ?? null,
    })
    return {
      mode: 'worktree',
      dir: allocation.dir,
      branch: allocation.branch ?? null,
      baseRef: allocation.baseRef ?? null,
      removed: res.removed,
      branchDeleted: res.branchDeleted,
    }
  }

  /**
   * Clean up orphaned worktrees inside `worktreesRoot` not owned by active tasks.
   * @param {object} [options]
   * @param {string[]} [options.activeDirs] Worktree directories to preserve.
   * @param {string[]} [options.activeBranches] Branch names to preserve.
   * @returns {{ cleaned: Array<{ dir: string, branch: string | null, removed: boolean, branchDeleted: boolean }> }}
   */
  reconcileOrphans({ activeDirs = [], activeBranches = [] } = {}) {
    const cleaned = []
    if (this.mode !== 'worktree' || !this.repoDir || !this.worktreesRoot || !isGitRepository(this.repoDir)) {
      return { cleaned }
    }
    const rootNorm = normPath(this.worktreesRoot)
    const activeDirSet = new Set(activeDirs.filter(Boolean).map(normPath))
    const activeBranchSet = new Set(activeBranches.filter(Boolean))

    for (const wt of listRegisteredWorktrees(this.repoDir)) {
      const wtNorm = normPath(wt.path)
      if (wtNorm === rootNorm || !withinDir(wtNorm, rootNorm)) continue
      if (activeDirSet.has(wtNorm)) continue
      if (wt.branch && activeBranchSet.has(wt.branch)) continue
      const branch = wt.branch && wt.branch.startsWith('axio-wt-') ? wt.branch : null
      const res = cleanupTaskWorktree({ repoDir: this.repoDir, worktreePath: wt.path, branch })
      cleaned.push({ dir: wt.path, branch, ...res })
    }

    if (fs.existsSync(this.worktreesRoot)) {
      for (const entry of fs.readdirSync(this.worktreesRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const full = path.join(this.worktreesRoot, entry.name)
        if (activeDirSet.has(normPath(full))) continue
        const res = cleanupTaskWorktree({ repoDir: this.repoDir, worktreePath: full, branch: null })
        cleaned.push({ dir: full, branch: null, removed: removeWorktreeDir(full), branchDeleted: res.branchDeleted })
      }
    }

    return { cleaned }
  }
}

/**
 * Convenience factory for creating a `WorkspaceAllocator`.
 * @param {object} [options] Allocator configuration.
 * @returns {WorkspaceAllocator}
 */
export function createWorkspaceAllocator(options = {}) {
  return new WorkspaceAllocator(options)
}
