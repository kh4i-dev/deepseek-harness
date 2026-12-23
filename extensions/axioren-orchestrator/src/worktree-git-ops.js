/**
 * Git checkpoint, rollback, diff, merge, and PR operations for task worktrees.
 * All subprocess invocations use execFileSync with argument arrays (no shell).
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFile, execFileSync } from 'node:child_process'

export const GIT_OP_CODES = {
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  NOT_A_GIT_REPO: 'NOT_A_GIT_REPO',
  INVALID_REF: 'INVALID_REF',
  CHECKPOINT_FAILED: 'CHECKPOINT_FAILED',
  ROLLBACK_FAILED: 'ROLLBACK_FAILED',
  DIFF_FAILED: 'DIFF_FAILED',
  MERGE_CONFLICT: 'MERGE_CONFLICT',
  MERGE_FAILED: 'MERGE_FAILED',
  PR_FAILED: 'PR_FAILED',
}

const CHECKPOINT_REF_PREFIX = 'refs/axio/checkpoints'
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_BUFFER = 16 * 1024 * 1024
const FALLBACK_GIT_NAME = 'Axioren Checkpoint'
const FALLBACK_GIT_EMAIL = 'checkpoint@axioren.local'
const UNMERGED_PORCELAIN_CODES = new Set(['UU', 'AA', 'DD', 'AU', 'UA', 'DU', 'UD'])

export class WorktreeGitError extends Error {
  /**
   * @param {object} options
   * @param {string} options.code Error code from GIT_OP_CODES.
   * @param {string} options.message Human-readable error message.
   * @param {object} [options.detail] Structured diagnostic context.
   * @param {unknown} [options.cause] Underlying error cause.
   */
  constructor({ code, message, detail = {}, cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'WorktreeGitError'
    this.code = code ?? GIT_OP_CODES.INVALID_ARGUMENT
    this.detail = detail
  }
}

function extractProcessError(error) {
  const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : ''
  const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : ''
  const raw = stderr || stdout || error?.message || 'Unknown subprocess failure'
  return raw.replace(/\r\n/g, '\n').trim()
}

function runGit(args, { cwd, timeoutMs = DEFAULT_TIMEOUT_MS, maxBuffer = DEFAULT_MAX_BUFFER, errorCode = GIT_OP_CODES.INVALID_ARGUMENT, errorContext = 'git command failed' } = {}) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer,
    })
  } catch (error) {
    throw new WorktreeGitError({
      code: errorCode,
      message: `${errorContext}: ${extractProcessError(error)}`,
      detail: { cwd, args, status: error?.status ?? null },
      cause: error,
    })
  }
}

function tryRunGit(args, { cwd, timeoutMs = DEFAULT_TIMEOUT_MS, maxBuffer = DEFAULT_MAX_BUFFER } = {}) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer,
    })
    return { ok: true, stdout, stderr: '', status: 0 }
  } catch (error) {
    return {
      ok: false,
      stdout: typeof error?.stdout === 'string' ? error.stdout : '',
      stderr: typeof error?.stderr === 'string' ? error.stderr : '',
      status: error?.status ?? 1,
      error,
    }
  }
}

function assertExistingDirectory(dirPath, label) {
  if (typeof dirPath !== 'string' || dirPath.trim() === '') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_ARGUMENT,
      message: `${label} must be a non-empty directory path`,
      detail: { label },
    })
  }
  const resolved = path.resolve(dirPath)
  let stat
  try {
    stat = fs.statSync(resolved)
  } catch (error) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_ARGUMENT,
      message: `${label} does not exist: ${resolved}`,
      detail: { label, path: resolved },
      cause: error,
    })
  }
  if (!stat.isDirectory()) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_ARGUMENT,
      message: `${label} is not a directory: ${resolved}`,
      detail: { label, path: resolved },
    })
  }
  return resolved
}

function assertGitWorktree(dirPath, label = 'worktreePath') {
  const resolved = assertExistingDirectory(dirPath, label)
  const check = tryRunGit(['rev-parse', '--is-inside-work-tree'], { cwd: resolved })
  if (!check.ok || check.stdout.trim() !== 'true') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.NOT_A_GIT_REPO,
      message: `${label} is not inside a git worktree: ${resolved}`,
      detail: { label, path: resolved },
      cause: check.error,
    })
  }
  return resolved
}

function assertGitRepo(dirPath, label = 'repoDir') {
  const resolved = assertExistingDirectory(dirPath, label)
  const check = tryRunGit(['rev-parse', '--git-dir'], { cwd: resolved })
  if (!check.ok || !check.stdout.trim()) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.NOT_A_GIT_REPO,
      message: `${label} is not a git repository: ${resolved}`,
      detail: { label, path: resolved },
      cause: check.error,
    })
  }
  return resolved
}

function assertSafeRefInput(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} must be a non-empty string`,
      detail: { label },
    })
  }
  const trimmed = value.trim()
  if (trimmed !== value) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} must not contain leading or trailing whitespace`,
      detail: { label, value },
    })
  }
  if (trimmed.startsWith('-')) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} must not start with '-'`,
      detail: { label, value },
    })
  }
  if (/[\x00-\x1f\x7f\s]/.test(trimmed)) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} contains invalid whitespace or control characters`,
      detail: { label, value },
    })
  }
  return trimmed
}

function assertSafeTaskId(taskId, cwd) {
  const clean = assertSafeRefInput(taskId, 'taskId')
  if (clean.includes('/') || clean.includes('..') || clean.includes('\\')) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `taskId must be a single path segment without '/', '..', or '\\'`,
      detail: { taskId },
    })
  }
  const probeRef = `${CHECKPOINT_REF_PREFIX}/${clean}/0`
  const check = tryRunGit(['check-ref-format', probeRef], { cwd })
  if (!check.ok) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `taskId is not valid in a git ref: ${taskId}`,
      detail: { taskId },
      cause: check.error,
    })
  }
  return clean
}

function normalizeTurn(turn) {
  if (typeof turn === 'number') {
    if (!Number.isInteger(turn) || turn < 0) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_ARGUMENT,
        message: `turn must be a non-negative integer, received: ${turn}`,
        detail: { turn },
      })
    }
    return { value: turn, segment: String(turn) }
  }
  if (typeof turn === 'string' && /^\d+$/.test(turn)) {
    const parsed = Number(turn)
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_ARGUMENT,
        message: `turn is out of safe integer range: ${turn}`,
        detail: { turn },
      })
    }
    return { value: parsed, segment: String(parsed) }
  }
  throw new WorktreeGitError({
    code: GIT_OP_CODES.INVALID_ARGUMENT,
    message: `turn must be a non-negative integer`,
    detail: { turn },
  })
}

function resolveCommitSha(cwd, refOrSha, label = 'ref') {
  const clean = assertSafeRefInput(refOrSha, label)
  const res = tryRunGit(['rev-parse', '--verify', `${clean}^{commit}`], { cwd })
  if (!res.ok) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} does not resolve to a valid commit: ${clean}`,
      detail: { label, ref: clean },
      cause: res.error,
    })
  }
  return res.stdout.trim()
}

function identityConfigArgs(cwd) {
  const args = []
  const nameRes = tryRunGit(['config', '--get', 'user.name'], { cwd })
  if (!nameRes.ok || !nameRes.stdout.trim()) {
    args.push('-c', `user.name=${FALLBACK_GIT_NAME}`)
  }
  const emailRes = tryRunGit(['config', '--get', 'user.email'], { cwd })
  if (!emailRes.ok || !emailRes.stdout.trim()) {
    args.push('-c', `user.email=${FALLBACK_GIT_EMAIL}`)
  }
  return args
}

function hasHeadCommit(cwd) {
  return tryRunGit(['rev-parse', '--verify', 'HEAD'], { cwd }).ok
}

function parseNameStatusZ(raw) {
  const tokens = raw.split('\0')
  const entries = []
  let i = 0
  while (i < tokens.length) {
    const statusToken = tokens[i]
    if (!statusToken) {
      i += 1
      continue
    }
    const statusCode = statusToken[0]
    if (statusCode === 'R' || statusCode === 'C') {
      const oldPath = tokens[i + 1] ?? ''
      const newPath = tokens[i + 2] ?? ''
      entries.push({ path: newPath, oldPath, status: statusCode, statusDetail: statusToken })
      i += 3
    } else {
      const filePath = tokens[i + 1] ?? ''
      entries.push({ path: filePath, status: statusCode, statusDetail: statusToken })
      i += 2
    }
  }
  return entries
}

function parseNumstatZ(raw) {
  const stats = new Map()
  const tokens = raw.split('\0')
  let i = 0
  while (i < tokens.length) {
    const token = tokens[i]
    if (!token) {
      i += 1
      continue
    }
    const parts = token.split('\t')
    if (parts.length < 3) {
      i += 1
      continue
    }
    const [addRaw, delRaw, pathPart] = parts
    const additions = addRaw === '-' ? null : Number(addRaw)
    const deletions = delRaw === '-' ? null : Number(delRaw)
    let filePath = pathPart
    if (pathPart === '') {
      // Rename/copy in numstat -z writes an empty path field followed by oldPath and newPath tokens.
      filePath = tokens[i + 2] ?? ''
      i += 3
    } else {
      i += 1
    }
    stats.set(filePath, { additions, deletions })
  }
  return stats
}

function collectConflictPaths(repoDir) {
  const paths = new Set()
  const diffU = tryRunGit(['-c', 'core.quotePath=false', 'diff', '--name-only', '--diff-filter=U', '-z'], { cwd: repoDir })
  if (diffU.ok && diffU.stdout) {
    for (const entry of diffU.stdout.split('\0')) {
      if (entry) paths.add(entry)
    }
  }
  const porcelain = tryRunGit(['-c', 'core.quotePath=false', 'status', '--porcelain', '-z'], { cwd: repoDir })
  if (porcelain.ok && porcelain.stdout) {
    for (const entry of porcelain.stdout.split('\0')) {
      if (entry.length < 4) continue
      const xy = entry.slice(0, 2)
      if (UNMERGED_PORCELAIN_CODES.has(xy)) {
        const filePath = entry.slice(3)
        if (filePath) paths.add(filePath)
      }
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b))
}

/**
 * Stage and commit changes in a worktree (if any) and record a checkpoint ref.
 * @param {object} options
 * @param {string} options.worktreePath Path to the task git worktree.
 * @param {string} options.taskId Task identifier used in the checkpoint ref namespace.
 * @param {number|string} options.turn Non-negative integer turn number.
 * @param {string} [options.message] Optional commit message when changes exist.
 * @returns {{ ok: true, sha: string, ref: string, turn: number, changed: boolean }}
 */
export function createCheckpoint({ worktreePath, taskId, turn, message } = {}) {
  const cwd = assertGitWorktree(worktreePath, 'worktreePath')
  const cleanTaskId = assertSafeTaskId(taskId, cwd)
  const { value: turnValue, segment: turnSegment } = normalizeTurn(turn)
  const ref = `${CHECKPOINT_REF_PREFIX}/${cleanTaskId}/${turnSegment}`

  runGit(['add', '-A'], {
    cwd,
    errorCode: GIT_OP_CODES.CHECKPOINT_FAILED,
    errorContext: 'Failed to stage worktree changes for checkpoint',
  })

  const headExists = hasHeadCommit(cwd)
  let hasStagedChanges = false
  if (headExists) {
    const diffRes = tryRunGit(['diff', '--cached', '--quiet'], { cwd })
    // git diff --cached --quiet exits 1 when staged changes exist, 0 when clean.
    if (diffRes.status === 1) {
      hasStagedChanges = true
    } else if (!diffRes.ok) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.CHECKPOINT_FAILED,
        message: `Failed to inspect staged changes: ${extractProcessError(diffRes.error)}`,
        detail: { worktreePath: cwd, taskId: cleanTaskId, turn: turnValue },
        cause: diffRes.error,
      })
    }
  } else {
    const status = runGit(['status', '--porcelain'], {
      cwd,
      errorCode: GIT_OP_CODES.CHECKPOINT_FAILED,
      errorContext: 'Failed to inspect worktree status for initial checkpoint',
    })
    hasStagedChanges = status.trim().length > 0
  }

  let changed = false
  if (hasStagedChanges) {
    const commitMsg = typeof message === 'string' && message.trim() !== ''
      ? message.trim()
      : `axio checkpoint ${cleanTaskId} turn ${turnValue}`
    const configArgs = identityConfigArgs(cwd)
    runGit([...configArgs, 'commit', '--no-verify', '-m', commitMsg], {
      cwd,
      errorCode: GIT_OP_CODES.CHECKPOINT_FAILED,
      errorContext: 'Failed to commit checkpoint',
    })
    changed = true
  } else if (!headExists) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.CHECKPOINT_FAILED,
      message: 'Cannot create checkpoint on an empty repository with no commits and no changes',
      detail: { worktreePath: cwd, taskId: cleanTaskId, turn: turnValue },
    })
  }

  const sha = runGit(['rev-parse', '--verify', 'HEAD'], {
    cwd,
    errorCode: GIT_OP_CODES.CHECKPOINT_FAILED,
    errorContext: 'Failed to resolve HEAD commit SHA for checkpoint',
  }).trim()

  runGit(['update-ref', ref, sha], {
    cwd,
    errorCode: GIT_OP_CODES.CHECKPOINT_FAILED,
    errorContext: `Failed to update checkpoint ref ${ref}`,
  })

  return { ok: true, sha, ref, turn: turnValue, changed }
}

/**
 * List recorded checkpoints for a task, ordered by turn ascending.
 * @param {object} options
 * @param {string} options.repoDir Path to the repository or any worktree.
 * @param {string} options.taskId Task identifier.
 * @returns {Array<{ turn: number|string, ref: string, sha: string, message: string, timestamp: string }>}
 */
export function listCheckpoints({ repoDir, taskId } = {}) {
  const cwd = assertGitRepo(repoDir, 'repoDir')
  const cleanTaskId = assertSafeTaskId(taskId, cwd)
  const prefix = `${CHECKPOINT_REF_PREFIX}/${cleanTaskId}/`

  const out = runGit(
    ['for-each-ref', '--format=%(refname)%1f%(objectname)%1f%(committerdate:iso-strict)%1f%(contents)%1e', prefix],
    {
      cwd,
      errorCode: GIT_OP_CODES.INVALID_REF,
      errorContext: `Failed to list checkpoints for task ${cleanTaskId}`,
    },
  )

  const checkpoints = []
  for (const record of out.split('\x1e')) {
    const trimmedRecord = record.replace(/^\r?\n+/, '')
    if (!trimmedRecord) continue
    const [ref, sha, timestamp, rawMessage = ''] = trimmedRecord.split('\x1f')
    if (!ref || !ref.startsWith(prefix)) continue
    const turnRaw = ref.slice(prefix.length)
    const turn = /^\d+$/.test(turnRaw) ? Number(turnRaw) : turnRaw
    checkpoints.push({
      turn,
      ref,
      sha: (sha ?? '').trim(),
      message: rawMessage.trim(),
      timestamp: (timestamp ?? '').trim(),
    })
  }

  checkpoints.sort((a, b) => {
    if (typeof a.turn === 'number' && typeof b.turn === 'number') return a.turn - b.turn
    return String(a.turn).localeCompare(String(b.turn))
  })
  return checkpoints
}

/**
 * Roll back a worktree to a specific checkpoint commit SHA or ref.
 * @param {object} options
 * @param {string} options.worktreePath Path to the task git worktree.
 * @param {string} options.sha Commit SHA or checkpoint ref.
 * @returns {{ ok: true, sha: string }}
 */
export function rollbackToCheckpoint({ worktreePath, sha } = {}) {
  const cwd = assertGitWorktree(worktreePath, 'worktreePath')
  const resolvedSha = resolveCommitSha(cwd, sha, 'sha')

  runGit(['reset', '--hard', resolvedSha], {
    cwd,
    errorCode: GIT_OP_CODES.ROLLBACK_FAILED,
    errorContext: `Failed to reset worktree to ${resolvedSha}`,
  })
  runGit(['clean', '-fd'], {
    cwd,
    errorCode: GIT_OP_CODES.ROLLBACK_FAILED,
    errorContext: 'Failed to clean untracked files during rollback',
  })

  return { ok: true, sha: resolvedSha }
}

/**
 * Compute stat, file list, and unified patch between baseRef and branch.
 * @param {object} options
 * @param {string} options.repoDir Path to the repository or worktree.
 * @param {string} options.baseRef Base commit SHA, branch, or ref.
 * @param {string} options.branch Target commit SHA, branch, or ref.
 * @returns {{ ok: true, stat: string, files: Array<{ path: string, status: string, statusDetail: string, oldPath?: string, additions: number|null, deletions: number|null }>, patch: string }}
 */
export function diffWorktree({ repoDir, baseRef, branch } = {}) {
  const cwd = assertGitRepo(repoDir, 'repoDir')
  const resolvedBase = resolveCommitSha(cwd, baseRef, 'baseRef')
  const resolvedBranch = resolveCommitSha(cwd, branch, 'branch')
  // Three dots: only what the branch added since it left the base, even when the base has moved on.
  const range = `${resolvedBase}...${resolvedBranch}`

  const stat = runGit(['-c', 'core.quotePath=false', 'diff', '--stat', range], {
    cwd,
    errorCode: GIT_OP_CODES.DIFF_FAILED,
    errorContext: 'Failed to compute diff stat',
  }).trimEnd()

  const nameStatusRaw = runGit(['-c', 'core.quotePath=false', 'diff', '--name-status', '-z', range], {
    cwd,
    errorCode: GIT_OP_CODES.DIFF_FAILED,
    errorContext: 'Failed to list changed files',
  })

  const numstatRaw = runGit(['-c', 'core.quotePath=false', 'diff', '--numstat', '-z', range], {
    cwd,
    errorCode: GIT_OP_CODES.DIFF_FAILED,
    errorContext: 'Failed to compute file line statistics',
  })

  const numstats = parseNumstatZ(numstatRaw)
  const files = parseNameStatusZ(nameStatusRaw).map((entry) => {
    const counts = numstats.get(entry.path) ?? { additions: 0, deletions: 0 }
    return {
      ...entry,
      additions: counts.additions,
      deletions: counts.deletions,
    }
  })

  const patch = runGit(['-c', 'core.quotePath=false', 'diff', '--unified=3', range], {
    cwd,
    errorCode: GIT_OP_CODES.DIFF_FAILED,
    errorContext: 'Failed to compute diff patch',
  })

  return { ok: true, stat, files, patch }
}

/**
 * Merge a worktree branch into targetBranch with --no-ff.
 * Fail-closed: aborts on conflict and returns MERGE_CONFLICT with conflicted paths.
 * @param {object} options
 * @param {string} options.repoDir Path to the target repository worktree.
 * @param {string} options.branch Source branch or commit ref to merge.
 * @param {string} options.targetBranch Local branch name to merge into.
 * @returns {{ ok: true, sha: string, branch: string, targetBranch: string } | { ok: false, code: 'MERGE_CONFLICT', conflicts: string[], branch: string, targetBranch: string, aborted: true }}
 */
export function mergeWorktree({ repoDir, branch, targetBranch } = {}) {
  const cwd = assertGitWorktree(repoDir, 'repoDir')
  const cleanBranch = assertSafeRefInput(branch, 'branch')
  const cleanTarget = assertSafeRefInput(targetBranch, 'targetBranch')

  resolveCommitSha(cwd, cleanBranch, 'branch')
  const targetRefCheck = tryRunGit(['show-ref', '--verify', `refs/heads/${cleanTarget}`], { cwd })
  if (!targetRefCheck.ok) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `targetBranch does not exist as a local branch: ${cleanTarget}`,
      detail: { targetBranch: cleanTarget },
      cause: targetRefCheck.error,
    })
  }

  const preStatus = runGit(['status', '--porcelain'], {
    cwd,
    errorCode: GIT_OP_CODES.MERGE_FAILED,
    errorContext: 'Failed to inspect target repository status before merge',
  })
  if (preStatus.trim() !== '') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.MERGE_FAILED,
      message: 'Target repository working tree is not clean; refusing to merge',
      detail: { repoDir: cwd },
    })
  }

  const headBranchRes = tryRunGit(['symbolic-ref', '--short', 'HEAD'], { cwd })
  const currentBranch = headBranchRes.ok ? headBranchRes.stdout.trim() : null
  if (currentBranch !== cleanTarget) {
    runGit(['checkout', cleanTarget], {
      cwd,
      errorCode: GIT_OP_CODES.MERGE_FAILED,
      errorContext: `Failed to checkout targetBranch ${cleanTarget}`,
    })
  }

  const configArgs = identityConfigArgs(cwd)
  const mergeRes = tryRunGit([...configArgs, 'merge', '--no-ff', '--no-edit', cleanBranch], { cwd })
  if (mergeRes.ok) {
    const sha = runGit(['rev-parse', '--verify', 'HEAD'], {
      cwd,
      errorCode: GIT_OP_CODES.MERGE_FAILED,
      errorContext: 'Failed to resolve merge commit SHA',
    }).trim()
    return { ok: true, sha, branch: cleanBranch, targetBranch: cleanTarget }
  }

  const conflicts = collectConflictPaths(cwd)
  const mergeInProgress = tryRunGit(['rev-parse', '--verify', '-q', 'MERGE_HEAD'], { cwd }).ok
  if (conflicts.length > 0 || mergeInProgress) {
    const abortRes = tryRunGit(['merge', '--abort'], { cwd })
    if (!abortRes.ok) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.MERGE_FAILED,
        message: `Merge conflicted and git merge --abort failed: ${extractProcessError(abortRes.error)}`,
        detail: { branch: cleanBranch, targetBranch: cleanTarget, conflicts },
        cause: abortRes.error,
      })
    }
    return {
      ok: false,
      code: GIT_OP_CODES.MERGE_CONFLICT,
      conflicts,
      branch: cleanBranch,
      targetBranch: cleanTarget,
      aborted: true,
    }
  }

  throw new WorktreeGitError({
    code: GIT_OP_CODES.MERGE_FAILED,
    message: `Failed to merge ${cleanBranch} into ${cleanTarget}: ${extractProcessError(mergeRes.error)}`,
    detail: { branch: cleanBranch, targetBranch: cleanTarget },
    cause: mergeRes.error,
  })
}

/**
 * Bring another task's commit into a task worktree, on that worktree's own branch.
 * A conflict is aborted, so the worktree stays at the commit it had.
 * @param {object} options
 * @param {string} options.worktreePath Path to the task git worktree.
 * @param {string} options.sha Commit to merge.
 * @returns {{ ok: true, sha: string } | { ok: false, code: 'MERGE_CONFLICT', conflicts: string[] }}
 */
export function mergeIntoWorktree({ worktreePath, sha } = {}) {
  const cwd = assertGitWorktree(worktreePath, 'worktreePath')
  const source = resolveCommitSha(cwd, sha, 'sha')
  const res = tryRunGit([...identityConfigArgs(cwd), 'merge', '--no-edit', source], { cwd })
  if (res.ok) return { ok: true, sha: resolveCommitSha(cwd, 'HEAD', 'HEAD') }
  const conflicts = collectConflictPaths(cwd)
  tryRunGit(['merge', '--abort'], { cwd })
  if (conflicts.length > 0) return { ok: false, code: GIT_OP_CODES.MERGE_CONFLICT, conflicts }
  throw new WorktreeGitError({
    code: GIT_OP_CODES.MERGE_FAILED,
    message: `Failed to merge ${source} into the task worktree: ${extractProcessError(res.error)}`,
    detail: { worktreePath: cwd, sha: source },
    cause: res.error,
  })
}

/**
 * Create a GitHub pull request using the `gh` CLI without shell invocation.
 * @param {object} options
 * @param {string} options.repoDir Path to the repository directory.
 * @param {string} options.branch Head branch containing changes.
 * @param {string} options.base Base branch for the pull request.
 * @param {string} options.title Pull request title.
 * @param {string} [options.body] Pull request body text.
 * @returns {{ ok: true, url: string, branch: string, base: string, title: string }}
 */
export function createPullRequest({ repoDir, branch, base, title, body = '' } = {}) {
  const cwd = assertGitRepo(repoDir, 'repoDir')
  const cleanBranch = assertSafeRefInput(branch, 'branch')
  const cleanBase = assertSafeRefInput(base, 'base')
  if (typeof title !== 'string' || title.trim() === '') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_ARGUMENT,
      message: 'title must be a non-empty string',
      detail: { title },
    })
  }
  const cleanTitle = title.trim()
  const cleanBody = body == null ? '' : String(body)

  const args = ['pr', 'create', '--head', cleanBranch, '--base', cleanBase, '--title', cleanTitle, '--body', cleanBody]
  try {
    const stdout = execFileSync('gh', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: DEFAULT_TIMEOUT_MS,
      maxBuffer: DEFAULT_MAX_BUFFER,
    })
    return {
      ok: true,
      url: stdout.trim(),
      branch: cleanBranch,
      base: cleanBase,
      title: cleanTitle,
    }
  } catch (error) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.PR_FAILED,
      message: `gh pr create failed: ${extractProcessError(error)}`,
      detail: { repoDir: cwd, branch: cleanBranch, base: cleanBase },
      cause: error,
    })
  }
}

const GIT_ASYNC_TIMEOUT_MS = 30_000
const GIT_ASYNC_MAX_BUFFER = 16 * 1024 * 1024

function runGitAsync(args, { cwd, timeoutMs = GIT_ASYNC_TIMEOUT_MS, maxBuffer = GIT_ASYNC_MAX_BUFFER, errorCode = GIT_OP_CODES.INVALID_ARGUMENT, errorContext = 'git command failed' } = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer }, (error, stdout, stderr) => {
      if (error) {
        if (error.stderr === undefined || error.stderr === '') error.stderr = String(stderr ?? '')
        reject(new WorktreeGitError({
          code: errorCode,
          message: `${errorContext}: ${extractProcessError(error)}`,
          detail: { cwd, args, status: Number.isInteger(error.code) ? error.code : (error.status ?? null) },
          cause: error,
        }))
        return
      }
      resolve(String(stdout ?? ''))
    })
  })
}

function tryRunGitAsync(args, { cwd, timeoutMs = GIT_ASYNC_TIMEOUT_MS, maxBuffer = GIT_ASYNC_MAX_BUFFER } = {}) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer }, (error, stdout, stderr) => {
      if (error) {
        resolve({
          ok: false,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          status: Number.isInteger(error.code) ? error.code : (error.status ?? 1),
          error,
        })
        return
      }
      resolve({ ok: true, stdout: String(stdout ?? ''), stderr: '', status: 0 })
    })
  })
}

async function assertGitWorktreeAsync(dirPath, label = 'worktreePath') {
  const resolved = assertExistingDirectory(dirPath, label)
  const check = await tryRunGitAsync(['rev-parse', '--is-inside-work-tree'], { cwd: resolved })
  if (!check.ok || check.stdout.trim() !== 'true') {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.NOT_A_GIT_REPO,
      message: `${label} is not inside a git worktree: ${resolved}`,
      detail: { label, path: resolved },
      cause: check.error,
    })
  }
  return resolved
}

async function assertSafeTaskIdAsync(taskId, cwd) {
  const clean = assertSafeRefInput(taskId, 'taskId')
  if (clean.includes('/') || clean.includes('..') || clean.includes('\\')) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `taskId must be a single path segment without '/', '..', or '\\'`,
      detail: { taskId },
    })
  }
  const probeRef = `${CHECKPOINT_REF_PREFIX}/${clean}/0`
  const check = await tryRunGitAsync(['check-ref-format', probeRef], { cwd })
  if (!check.ok) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `taskId is not valid in a git ref: ${taskId}`,
      detail: { taskId },
      cause: check.error,
    })
  }
  return clean
}

async function resolveCommitShaAsync(cwd, refOrSha, label = 'ref') {
  const clean = assertSafeRefInput(refOrSha, label)
  const res = await tryRunGitAsync(['rev-parse', '--verify', `${clean}^{commit}`], { cwd })
  if (!res.ok) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.INVALID_REF,
      message: `${label} does not resolve to a valid commit: ${clean}`,
      detail: { label, ref: clean },
      cause: res.error,
    })
  }
  return res.stdout.trim()
}

async function identityConfigArgsAsync(cwd) {
  const args = []
  const nameRes = await tryRunGitAsync(['config', '--get', 'user.name'], { cwd })
  if (!nameRes.ok || !nameRes.stdout.trim()) args.push('-c', `user.name=${FALLBACK_GIT_NAME}`)
  const emailRes = await tryRunGitAsync(['config', '--get', 'user.email'], { cwd })
  if (!emailRes.ok || !emailRes.stdout.trim()) args.push('-c', `user.email=${FALLBACK_GIT_EMAIL}`)
  return args
}

async function collectConflictPathsAsync(repoDir) {
  const paths = new Set()
  const diffU = await tryRunGitAsync(['-c', 'core.quotePath=false', 'diff', '--name-only', '--diff-filter=U', '-z'], { cwd: repoDir })
  if (diffU.ok && diffU.stdout) {
    for (const entry of diffU.stdout.split('\0')) if (entry) paths.add(entry)
  }
  const porcelain = await tryRunGitAsync(['-c', 'core.quotePath=false', 'status', '--porcelain', '-z'], { cwd: repoDir })
  if (porcelain.ok && porcelain.stdout) {
    for (const entry of porcelain.stdout.split('\0')) {
      if (entry.length < 4) continue
      if (UNMERGED_PORCELAIN_CODES.has(entry.slice(0, 2))) {
        const filePath = entry.slice(3)
        if (filePath) paths.add(filePath)
      }
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b))
}

/**
 * Async form of {@link createCheckpoint}: every Git call runs through `execFile` so a
 * checkpoint at the start of verification does not block the bridge event loop.
 * @param {object} options Same shape as {@link createCheckpoint}.
 * @returns {Promise<{ ok: true, sha: string, ref: string, turn: number, changed: boolean }>}
 */
export async function createCheckpointAsync({ worktreePath, taskId, turn, message } = {}) {
  const cwd = await assertGitWorktreeAsync(worktreePath, 'worktreePath')
  const cleanTaskId = await assertSafeTaskIdAsync(taskId, cwd)
  const { value: turnValue, segment: turnSegment } = normalizeTurn(turn)
  const ref = `${CHECKPOINT_REF_PREFIX}/${cleanTaskId}/${turnSegment}`

  await runGitAsync(['add', '-A'], { cwd, errorCode: GIT_OP_CODES.CHECKPOINT_FAILED, errorContext: 'Failed to stage worktree changes for checkpoint' })
  const headRes = await tryRunGitAsync(['rev-parse', '--verify', 'HEAD'], { cwd })
  const headExists = headRes.ok
  let hasStagedChanges = false
  if (headExists) {
    const diffRes = await tryRunGitAsync(['diff', '--cached', '--quiet'], { cwd })
    if (diffRes.status === 1) hasStagedChanges = true
    else if (!diffRes.ok) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.CHECKPOINT_FAILED,
        message: `Failed to inspect staged changes: ${extractProcessError(diffRes.error)}`,
        detail: { worktreePath: cwd, taskId: cleanTaskId, turn: turnValue },
        cause: diffRes.error,
      })
    }
  } else {
    const status = await runGitAsync(['status', '--porcelain'], { cwd, errorCode: GIT_OP_CODES.CHECKPOINT_FAILED, errorContext: 'Failed to inspect worktree status for initial checkpoint' })
    hasStagedChanges = status.trim().length > 0
  }

  let changed = false
  if (hasStagedChanges) {
    const commitMsg = typeof message === 'string' && message.trim() !== '' ? message.trim() : `axio checkpoint ${cleanTaskId} turn ${turnValue}`
    const configArgs = await identityConfigArgsAsync(cwd)
    await runGitAsync([...configArgs, 'commit', '--no-verify', '-m', commitMsg], { cwd, errorCode: GIT_OP_CODES.CHECKPOINT_FAILED, errorContext: 'Failed to commit checkpoint' })
    changed = true
  } else if (!headExists) {
    throw new WorktreeGitError({
      code: GIT_OP_CODES.CHECKPOINT_FAILED,
      message: 'Cannot create checkpoint on an empty repository with no commits and no changes',
      detail: { worktreePath: cwd, taskId: cleanTaskId, turn: turnValue },
    })
  }

  const sha = (await runGitAsync(['rev-parse', '--verify', 'HEAD'], { cwd, errorCode: GIT_OP_CODES.CHECKPOINT_FAILED, errorContext: 'Failed to resolve HEAD commit SHA for checkpoint' })).trim()
  await runGitAsync(['update-ref', ref, sha], { cwd, errorCode: GIT_OP_CODES.CHECKPOINT_FAILED, errorContext: `Failed to update checkpoint ref ${ref}` })
  return { ok: true, sha, ref, turn: turnValue, changed }
}

/**
 * Async form of {@link mergeIntoWorktree}: Git runs through `execFile` so merging a
 * prerequisite's verified commit into a new worktree does not block the event loop.
 * @param {object} options Same shape as {@link mergeIntoWorktree}.
 * @returns {Promise<{ ok: true, sha: string } | { ok: false, code: 'MERGE_CONFLICT', conflicts: string[] }>}
 */
export async function mergeIntoWorktreeAsync({ worktreePath, sha } = {}) {
  const cwd = await assertGitWorktreeAsync(worktreePath, 'worktreePath')
  const source = await resolveCommitShaAsync(cwd, sha, 'sha')
  const res = await tryRunGitAsync([...(await identityConfigArgsAsync(cwd)), 'merge', '--no-edit', source], { cwd })
  if (res.ok) return { ok: true, sha: await resolveCommitShaAsync(cwd, 'HEAD', 'HEAD') }
  const conflicts = await collectConflictPathsAsync(cwd)
  await tryRunGitAsync(['merge', '--abort'], { cwd })
  if (conflicts.length > 0) return { ok: false, code: GIT_OP_CODES.MERGE_CONFLICT, conflicts }
  throw new WorktreeGitError({
    code: GIT_OP_CODES.MERGE_FAILED,
    message: `Failed to merge ${source} into the task worktree: ${extractProcessError(res.error)}`,
    detail: { worktreePath: cwd, sha: source },
    cause: res.error,
  })
}
