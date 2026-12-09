/**
 * Git worktree isolation for one subagent activation: a fresh worktree of the
 * resolved repository becomes the child's working directory, and one-shot
 * cleanup removes it after disposal when the child left no changes there.
 *
 * @module @deepseek-ai/dsh-subagent/worktree
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { SubagentError } from './error.ts'

/**
 * Branch prefix that keeps generated branches option-safe (never begins with
 * `-`) and greppable in `git branch` output.
 */
const BRANCH_PREFIX = 'axio-worker'
/** Directory prefix for the system-temp staging parent of one worktree. */
const STAGING_PREFIX = 'axio-worker-'
/** Manifest filename inside one staging parent, so a boot sweep can settle orphans. */
const MANIFEST_NAME = 'axio-worktree.json'

/** What the sweep needs to run the same one-shot cleanup a live disposal runs. */
interface WorktreeManifest {
  /** Repository root the branch was created in. */
  readonly root: string
  /** Absolute worktree directory. */
  readonly path: string
  /** Dedicated branch created for the worktree. */
  readonly branch: string
  /** Repository HEAD when the branch was created. */
  readonly startCommit: string
}

/**
 * Run git in `directory` and return its stdout. The argument vector form keeps
 * repository and worktree paths verbatim (no shell quoting), and the child
 * output is never inherited by the harness process.
 */
function git(directory: string, args: readonly string[]): string {
  return execFileSync('git', args, {
    cwd: directory,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    windowsHide: true,
  }) as string
}

/**
 * Branch-safe form of a subagent name. Names are already validated at the
 * seam, so this only guards branch-naming rules for unnamed children and
 * defensive callers: git branch names exclude space, `~^:?*[\`.
 */
function branchSafeName(name: string | undefined): string {
  const safe = (name ?? 'agent').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.\-]+/, '')
  return safe === '' ? 'agent' : safe
}

/** Whether a branch with this exact name already exists in `root`. */
function branchExists(root: string, branch: string): boolean {
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
    return true
  } catch {
    // `--quiet rev-parse --verify` exits non-zero exactly when the ref is missing.
    return false
  }
}

/**
 * Pick the first free `axio-worker-<name>-<timestamp>` branch. Timestamps in
 * milliseconds can repeat across concurrent creations, so the stamp advances
 * instead of failing the start.
 */
function reserveBranch(root: string, name: string | undefined): string {
  const stem = branchSafeName(name)
  let stamp = Date.now()
  let branch = `${BRANCH_PREFIX}-${stem}-${stamp}`
  while (branchExists(root, branch)) branch = `${BRANCH_PREFIX}-${stem}-${++stamp}`
  return branch
}

/**
 * Whether the child left neither working-tree changes nor commits on the
 * worktree branch. Ignored files (for example `.env`) do not count as changes,
 * and an already-removed worktree or branch leaves nothing to preserve.
 */
function worktreeIsUntouched(path: string, root: string, branch: string, startCommit: string): boolean {
  try {
    if (git(path, ['status', '--porcelain']).trim() !== '') return false
    const tip = git(root, ['rev-parse', '--verify', `refs/heads/${branch}`]).trim()
    return tip === startCommit
  } catch {
    // The worktree or branch is already gone (or unreadable); nothing there
    // can be preserved, so the remaining steps run idempotently.
    return true
  }
}

/**
 * Remove the worktree when the child left it untouched, then delete the
 * branch. Every step tolerates already-completed state, so repeated or racing
 * callers observe one deterministic outcome.
 */
function disposeWorktree(root: string, path: string, branch: string, startCommit: string): void {
  const present = existsSync(path)
  if (present && !worktreeIsUntouched(path, root, branch, startCommit)) return
  if (present) {
    try {
      git(root, ['worktree', 'remove', path])
    } catch {
      // Removal may already have happened; a remaining directory is left for
      // the operator rather than force-deleted after the cleanliness check.
    }
  }
  try {
    git(root, ['branch', '--delete', '--force', branch])
  } catch {
    // The branch is already gone; cleanup is idempotent.
  }
  // The staging parent holds nothing but the worktree; clear it once the
  // worktree path itself is gone so a kept worktree is never touched.
  if (!existsSync(path)) rmSync(dirname(path), { recursive: true, force: true })
}

/** Build the one-shot disposal handle shared by cleanup callers. */
function buildResource(context: {
  root: string
  path: string
  branch: string
  startCommit: string
}): WorktreeResource {
  const { root, path, branch, startCommit } = context
  let settlement: Promise<void> | undefined
  return {
    path,
    branch,
    cleanup(): Promise<void> {
      return settlement ??= Promise.resolve().then(() => disposeWorktree(root, path, branch, startCommit))
    },
  }
}

/** One git worktree created for a subagent activation, with one-shot disposal. */
export interface WorktreeResource {
  /** Absolute worktree directory that becomes the child's working directory. */
  readonly path: string
  /** Dedicated branch created for the worktree (`axio-worker-<name>-<timestamp>`). */
  readonly branch: string
  /**
   * One-shot cleanup: when the child left no working-tree changes and no new
   * commits, remove the worktree and delete the branch; otherwise keep both
   * for inspection. Idempotent; concurrent callers share the first settlement.
   * @returns once the worktree is removed or the decision to keep it is made.
   */
  cleanup(): Promise<void>
}

/**
 * Create one worktree of the repository containing `base`, on a dedicated
 * branch starting at the repository's current HEAD.
 * @param options - the isolation base directory, child name for branch
 *   naming, and cancellation checked between git steps.
 * @returns the worktree resource whose `path` becomes the child's directory.
 * @throws {SubagentError} `WORKTREE_NOT_GIT` when `base` is not inside a git
 *   repository; `WORKTREE_UNAVAILABLE` when the worktree could not be created.
 */
export function createActivationWorktree(options: {
  /** Directory inside the parent's repository that anchors isolation. */
  readonly base: string
  /** Subagent name for branch naming; sanitized before use. */
  readonly name: string | undefined
  /** Cancellation checked around each git step. */
  readonly signal: AbortSignal
}): WorktreeResource {
  const { base, name, signal } = options
  signal.throwIfAborted()
  let root: string
  try {
    root = git(base, ['rev-parse', '--show-toplevel']).trim()
  } catch (error: unknown) {
    signal.throwIfAborted()
    throw new SubagentError(
      `worktree isolation requires a git repository, but "${base}" is not inside one`,
      'WORKTREE_NOT_GIT',
      { cause: error },
    )
  }
  const branch = reserveBranch(root, name)
  const staging = mkdtempSync(join(tmpdir(), STAGING_PREFIX))
  const path = join(staging, 'worktree')
  signal.throwIfAborted()
  try {
    // The branch starts at the parent's current HEAD, so a child that commits
    // still moves the branch away from this recorded tip and is kept at cleanup.
    const startCommit = git(root, ['rev-parse', 'HEAD']).trim()
    git(root, ['worktree', 'add', '-b', branch, path])
    // The manifest lets a boot-time sweep settle this activation if the process
    // dies between creation and disposal.
    writeFileSync(join(staging, MANIFEST_NAME), `${JSON.stringify({ root, path, branch, startCommit })}\n`)
    return buildResource({ root, path, branch, startCommit })
  } catch (error: unknown) {
    rmSync(staging, { recursive: true, force: true })
    try {
      git(root, ['worktree', 'prune'])
    } catch {
      // Nothing was registered; pruning is a best-effort hygiene step.
    }
    try {
      git(root, ['branch', '--delete', '--force', branch])
    } catch {
      // `worktree add -b` failed before the branch was created.
    }
    signal.throwIfAborted()
    throw new SubagentError(
      `git worktree creation for branch "${branch}" failed: `
      + (error instanceof Error ? error.message : String(error)),
      'WORKTREE_UNAVAILABLE',
      { cause: error },
    )
  }
}

/**
 * Settle orphaned worktree activations a crashed process left behind: for
 * every staging directory in the system temp location whose manifest exists,
 * run the same one-shot cleanup a live disposal would have run. Worktrees the
 * child modified are kept for inspection, directories without a manifest are
 * never touched, and every step tolerates already-completed state.
 * @param signal - cancellation checked before each removal decision.
 * @returns the number of orphaned activations whose worktree was cleaned.
 */
export function sweepOrphanWorktrees(signal: AbortSignal): number {
  let entries: string[]
  try {
    entries = readdirSync(tmpdir()).filter(name => name.startsWith(STAGING_PREFIX))
  } catch {
    // An unreadable temp directory leaves nothing to sweep; the next boot tries again.
    return 0
  }
  let cleaned = 0
  for (const entry of entries) {
    signal.throwIfAborted()
    const staging = join(tmpdir(), entry)
    let manifest: WorktreeManifest
    try {
      manifest = JSON.parse(readFileSync(join(staging, MANIFEST_NAME), 'utf8')) as WorktreeManifest
    } catch {
      // No manifest (a pre-manifesting orphan or a foreign directory): leave it
      // for the operator rather than guessing its repository and branch.
      continue
    }
    if (!existsSync(manifest.path)) {
      rmSync(staging, { recursive: true, force: true })
      cleaned++
      continue
    }
    if (!worktreeIsUntouched(manifest.path, manifest.root, manifest.branch, manifest.startCommit)) continue
    disposeWorktree(manifest.root, manifest.path, manifest.branch, manifest.startCommit)
    cleaned++
  }
  return cleaned
}
