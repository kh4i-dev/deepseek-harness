// engine.js — Engine hop nhat cua bridge: dispatch + reconcile (Q3) + verify.
// MOT NGUON cho toàn bộ state machine; index.js chỉ wiring (HTTP + executors).
//
// Hợp đồng recovery (RECOVERY_AND_VERIFICATION.md §1 + JEV-R-003 Q3 rework):
//   1 interrupted → 2 kiểm side-effect (journal + đĩa) → 3 chỉ resume khi an toàn
//   → 4 retry CÓ GIỚI HẠN (attempts ≤ maxAttempts) → 6 re-verify TOÀN BỘ
//   → 7 escalate (blocked) với verdict rõ.
// Ba cấm: không retry vô hạn · không dispatch trùng write (journal + idempotency
// key) · không tự vượt quyền (bridge không trả lời permission nào).

import { validateGoal, AdmissionError } from './admission.js'
import { inventoryWorkspace, reviewWorkspace } from './workspace-inventory.js'
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { canTransition, goalVerdict, resolveDefaultExecutor, routeGoal, writeIdOf, projectTaskWorkspace } from './contract.js'
import { inspectWrite, sha256 } from './store.js'
import { resolvePolicyConfig, checkTaskWrites, ROOT_KINDS, toLongPath } from './policy.js'
import { WorkspaceAllocator, WorkspaceError, WORKSPACE_ERROR_CODES, resolveGitHead, resolveGitHeadAsync, resolveWorkspaceMode, isGitRepository } from './workspace-allocator.js'
import {
  createCheckpoint,
  createCheckpointAsync,
  listCheckpoints,
  rollbackToCheckpoint,
  diffWorktree,
  mergeWorktree,
  mergeIntoWorktree,
  mergeIntoWorktreeAsync,
  createPullRequest,
  WorktreeGitError,
  GIT_OP_CODES,
} from './worktree-git-ops.js'
import { gitDiffForFile, diffEvidence } from './artifact-diff.js'
import { isolationEvidence } from './isolation.js'
import { reviewTaskBDiff, parseReviewerVerdict } from './reviewer.js'
import { runLayer2LlmReview } from './reviewer-llm.js'
import { verifyHtmlRuntime } from './verify-html-runtime.js'
import { isNodeTestFile, verifyNodeTest } from './verify-node-tests.js'
import { verifyTypes } from './verify-types.js'
import { isVitestFile, verifyVitest } from './verify-vitest.js'
import { taskVerifyEnabled } from './verify-flags.js'
import { buildRepairLines } from './prompt-sections.js'
import { createDefaultRegistry } from './executors/registry.js'
import { fallbackModelsFor } from './executors/cli-model.js'
import { cooldownFor, isCoolingDown } from './executors/model-quota.js'
import { newRunId } from './dispatcher/agent-execution-adapter.js'
import { AXIO_CORE_EXECUTOR_ID, buildAxioCoreProvider, createAxioCoreAdapter } from './dispatcher/axio-core-adapter.js'
import { ADAPTER_IDS, UnknownAdapterError, adapterDisabledState, describeAdapter, dshAgentLoopAvailability, probeAdapter } from './adapter-registry.js'
import { isValidDshWorkerModel, readHeadlessOutput, summarizeHeadlessText } from './dsh-executor.js'
import { SwarmBoard } from './swarm-board.js'
import { DiscussManager } from './discuss.js'

const TRANSITION = 'transition'
/** Wall-clock limit of one external CLI run when AXIO_BYOA_TIMEOUT_MS is unset. */
const DEFAULT_BYOA_TIMEOUT_MS = 30 * 60_000
/** Longest delay setTimeout accepts before it overflows and fires at once. */
const MAX_TIMER_MS = 2_147_483_647

const CLI_ERROR_LIMIT = 300

/** One short line of a CLI agent's error for the task status, with credentials masked. */
function briefCliError(raw) {
  const text = stripVTControlCharacters(String(raw ?? ''))
    .replace(/\b(?:sk|nvapi|ghp|gho|github_pat|xox[abp]|AIza)[-_A-Za-z0-9]{8,}/g, '***')
    .replace(/\b(bearer\s+|(?:api[-_ ]?key|token|secret|password)["']?\s*[:=]\s*["']?)[^\s"',]{8,}/gi, '$1***')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length <= CLI_ERROR_LIMIT) return text || null
  // The message can sit at either end of a stack trace, so keep both.
  const half = Math.floor(CLI_ERROR_LIMIT / 2)
  return `${text.slice(0, half)} … ${text.slice(-half)}`
}

/** Whether a pid exists on this machine, including one another user owns. */
function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (error) { return error?.code === 'EPERM' }
}

export class BridgeEngine {
  constructor({
    store,
    dshExecutor,
    dispatcherExecutor = null,
    dirs,
    log = () => {},
    isAlive = null,
    isolation = null,
    scratchRoot = null,
    maxWorkers = 2,
    workspaceMode = undefined,
    worktreesRoot = undefined,
    env = process.env,
    retainWorktree = false,
    autoCheckpoint = false,
    executorRegistry = null,
    reviewerMode = undefined,
    llmReviewer = null,
    fullAccessEnabled = false,
    pullRequestRunner = createPullRequest,
  }) {
    if (!Number.isInteger(maxWorkers) || maxWorkers < 1) throw new AdmissionError('maxWorkers must be a positive integer')
    this.maxWorkers = maxWorkers
    // R7: hai latch runtime bên dưới KHÔNG phải nguồn chân truth — journal là
    // nguồn duy nhất. `operations` chỉ theo dõi promise đang bay để stop() drain;
    // `activeByoaHandles` giữ handle process con sống (chết theo process, boot
    // reconcile tái lập trạng thái task từ events.jsonl qua recovery chain).
    this.operations = new Set()
    this.allocatingTasks = new Set()
    this.activeByoaHandles = new Map()
    this.activeLoopRuns = new Map() // taskId → in-process loop (axio-dispatcher, axio-core) that has not ended
    // R7 checkpoint-per-step: mốc journal lúc boot — claim durable có seq > bootSeq
    // là claim của process NÀY (chặn re-entry); seq <= bootSeq là stale từ process
    // cũ (cho phép recovery chạy lại node).
    this.bootSeq = store.state.eventSeq ?? 0
    this.scheduling = false
    this.stopped = false
    this.store = store
    this.swarm = new SwarmBoard({ store: this.store, emitEvent: (type, args) => this.ev(type, args) })
    this.dsh = dshExecutor
    // Universal dispatcher — in-process tool loop (schema validator → policy →
    // filesystem adapter) với model THẬT khi có key; null ⇒ router chặn, task
    // blocked có verdict (không faux fallback).
    this.dispatcher = dispatcherExecutor
    // Pha 2 axio-core: adapter MỘT CHIỀU vào axio-core (opt-in qua executor 'axio-core');
    // provider thật chỉ khi có NIM key — thiếu key ⇒ available=false, router chặn, không faux.
    this.axioCore = createAxioCoreAdapter({ engine: this, provider: buildAxioCoreProvider(env), env, log })
    this.dirs = dirs // { workRoot, dshWork }
    this.log = log
    this.engineTag = `eng-${Math.random().toString(36).slice(2, 8)}`
    // P2 truy vết engine #2: mọi lần tạo BridgeEngine đều in nguồn dirs + env
    // AXIO quyết định — caller nào tạo instance với DEFAULT_WORKSPACE_DIRECTORY
    // sẽ hiện ngay tại đây (log chạy một lần mỗi instance).
    this.log(`BridgeEngine created: tag=${this.engineTag} pid=${process.pid} dshWork=${dirs?.dshWork} workRoot=${dirs?.workRoot} envMode=${env?.AXIO_WORKSPACE_MODE ?? 'unset'} envDshWork=${env?.AXIO_DSH_WORK ?? 'unset'} envHome=${env?.AXIO_HOME ?? 'unset'}`)
    this.env = env
    // R5: task lease TTL có thể cấu hình (mặc định 120s giữ nguyên back-compat);
    // cấu hình sai là lỗi loud lúc dựng engine (cùng khuôn với AXIO_TOOL_TIMEOUT_MAX_MS).
    this.taskLeaseTtlMs = 120000
    const leaseTtlRaw = env?.AXIO_TASK_LEASE_TTL_MS
    if (leaseTtlRaw !== undefined && leaseTtlRaw !== '') {
      const parsed = Number(leaseTtlRaw)
      if (!Number.isInteger(parsed) || parsed <= 0) throw new AdmissionError(`AXIO_TASK_LEASE_TTL_MS invalid: ${JSON.stringify(leaseTtlRaw)} (requires a positive integer in ms)`)
      this.taskLeaseTtlMs = parsed
    }
    this.byoaTimeoutMs = DEFAULT_BYOA_TIMEOUT_MS
    const byoaTimeoutRaw = env?.AXIO_BYOA_TIMEOUT_MS
    if (byoaTimeoutRaw !== undefined && byoaTimeoutRaw !== '') {
      const parsed = Number(byoaTimeoutRaw)
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_TIMER_MS) throw new AdmissionError(`AXIO_BYOA_TIMEOUT_MS invalid: ${JSON.stringify(byoaTimeoutRaw)} (requires a positive integer in ms, max ${MAX_TIMER_MS})`)
      this.byoaTimeoutMs = parsed
    }
    // DSH worker wall-clock limit; unset defaults to the BYOA limit so operators can tune both alike.
    this.dshTimeoutMs = this.byoaTimeoutMs
    const dshTimeoutRaw = env?.AXIO_DSH_TIMEOUT_MS
    if (dshTimeoutRaw !== undefined && dshTimeoutRaw !== '') {
      const parsed = Number(dshTimeoutRaw)
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_TIMER_MS) throw new AdmissionError(`AXIO_DSH_TIMEOUT_MS invalid: ${JSON.stringify(dshTimeoutRaw)} (requires a positive integer in ms, max ${MAX_TIMER_MS})`)
      this.dshTimeoutMs = parsed
    }
    // R5 reaper MẶC ĐỊNH TẮT (bật khi AXIO_TASK_LEASE_REAPER=1): pha này khép hợp đồng
    // heartbeat + kiểm tra bất biến; điều kiện bật reaper ghi trong audit/r5-lease-heartbeat.md.
    this.leaseReaperEnabled = env?.AXIO_TASK_LEASE_REAPER === '1'
    this.isAlive = isAlive ?? ((pid) => this.dsh?.isAlive(pid) ?? false)
    this.timers = []
    this.retainWorktree = Boolean(retainWorktree)
    this.autoCheckpoint = Boolean(autoCheckpoint)
    this.executors = executorRegistry ?? createDefaultRegistry()
    this.reviewerMode = reviewerMode ?? env?.AXIO_REVIEWER_MODE ?? 'deterministic'
    this.llmReviewer = llmReviewer ?? null
    this.pullRequestRunner = pullRequestRunner ?? createPullRequest
    this.workspaceMode = resolveWorkspaceMode({ mode: workspaceMode, env })
    this.worktreesRoot = worktreesRoot ?? path.join(dirs.workRoot, 'worktrees')
    this._scratchRoot = scratchRoot ?? (isolation?.ok === true ? isolation.scratchRoot : null)
    this.allocator = new WorkspaceAllocator({
      mode: this.workspaceMode,
      env,
      repoDir: dirs.dshWork,
      worktreesRoot: this.worktreesRoot,
      log,
    })
    this.quarantinedWorktrees = new Set()
    this.isolation = isolation
    this.policy = resolvePolicyConfig({ dirs, scratchRoot: this._scratchRoot })
    // DISPATCH GATE: the single admission switch every dispatch path consults.
    // Closed means no new task starts; already-running workers are untouched so an
    // operator can stop them individually. State changes are journalled, so the
    // gate survives restart and a supervisor reads it from canonical events only.
    const resumedAt = store.eventsSince(0, 1000000).filter(e => e.type === 'axio.dispatch.resumed').at(-1) ?? null
    const pausedAt = store.eventsSince(0, 1000000).filter(e => e.type === 'axio.dispatch.paused').at(-1) ?? null
    const open = !pausedAt || (resumedAt !== null && resumedAt.seq > pausedAt.seq)
    this.dispatchGate = { open, changedAt: (open ? resumedAt : pausedAt)?.at ?? null, reason: open ? null : pausedAt?.payload?.reason ?? null }
    // G2 adapter registry: trạng thái enable/disable per adapter sống trong
    // journal (một writer) và được replay ở boot — cùng khuôn dispatchGate.
    const bootEvents = store.eventsSince(0, 1000000)
    this.adapterState = new Map()
    for (const [id, meta] of adapterDisabledState(bootEvents)) this.adapterState.set(id, meta)
    const wsEventsByTask = new Map()
    for (const ev of bootEvents) {
      if (ev.taskId && ev.type?.startsWith('axio.task.workspace.')) {
        if (!wsEventsByTask.has(ev.taskId)) wsEventsByTask.set(ev.taskId, [])
        wsEventsByTask.get(ev.taskId).push(ev)
      }
    }
    for (const task of this.store.state.tasks) {
      const projected = projectTaskWorkspace(wsEventsByTask.get(task.taskId) ?? [])
      if (projected && !task.workspace) task.workspace = projected
      if (task.workspace?.quarantined || task.workspaceQuarantined) {
        task.workspaceQuarantined = true
        if (task.workspace?.dir) this.quarantinedWorktrees.add(task.workspace.dir)
      }
      const cpEvents = bootEvents.filter((ev) => ev.taskId === task.taskId && ev.type === 'axio.task.checkpoint')
      if (cpEvents.length > 0 && (!Array.isArray(task.checkpoints) || task.checkpoints.length === 0)) {
        task.checkpoints = cpEvents.map((ev) => ({
          turn: ev.payload?.turn,
          ref: ev.payload?.ref,
          sha: ev.payload?.sha,
          changed: ev.payload?.changed === true,
          message: ev.payload?.message ?? '',
          at: ev.payload?.at ?? ev.at,
        }))
      }
    }
    const lastFullAccess = bootEvents.filter((ev) => ev.type === 'axio.sandbox.full_access.toggled').at(-1) ?? null
    this.fullAccess = lastFullAccess
      ? {
          enabled: Boolean(lastFullAccess.payload?.enabled),
          reason: lastFullAccess.payload?.reason ?? null,
          requestId: lastFullAccess.payload?.requestId ?? null,
          by: lastFullAccess.payload?.by ?? null,
          at: lastFullAccess.payload?.at ?? lastFullAccess.at ?? null,
        }
      : { enabled: Boolean(fullAccessEnabled), reason: null, requestId: null, by: null, at: null }
    this.fullAccessEnabled = this.fullAccess.enabled
    this.discuss = new DiscussManager({ engine: this, env })
  }

  #usesTaskWorkspace(executor) {
    return executor === 'dsh-agent-loop' || executor === 'axio-dispatcher' || executor === AXIO_CORE_EXECUTOR_ID || Boolean(this.executors?.has(executor))
  }

  /** Whether a task's worktree should remain on disk after `done` until merged or discarded. */
  shouldRetainWorktree(task) {
    return this.retainWorktree === true || task?.spec?.retainWorktree === true
  }

  #requireTask(taskId) {
    const task = this.store.getTask(taskId)
    if (!task) {
      const err = new Error(`task not found: ${String(taskId)}`)
      err.code = 'NOT_FOUND'
      err.status = 404
      throw err
    }
    return task
  }

  /** Project directory a task belongs to: the repo its worktree came from, else its goal's project. */
  #projectDirOf(task) {
    const dir = task?.workspace?.repoDir ?? this.store.getGoal(task?.goalId)?.projectDir
    return typeof dir === 'string' && dir !== '' ? dir : this.dirs.dshWork
  }

  /**
   * A task may only start in its own project. One that already owns a live worktree is bound to it;
   * any other task would otherwise start in whichever project is selected at that moment.
   */
  #boundToOtherProject(task) {
    if (task.workspace?.dir && task.workspace.status !== 'released' && fs.existsSync(task.workspace.dir)) return false
    return !sameDirectory(this.#projectDirOf(task), this.dirs.dshWork)
  }

  #defaultTargetBranch(task) {
    try {
      const branch = execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], {
        cwd: this.#projectDirOf(task),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      }).trim()
      if (branch) return branch
    } catch { /* fallback to main */ }
    return 'main'
  }

  /**
   * Isolation mode of one task. The engine's own mode follows the selected project and returns to the
   * launcher default after a restart, so it says nothing about a task that already has a workspace.
   */
  #taskMode(task) {
    return task?.workspace?.mode ?? this.workspaceMode
  }

  #autoCheckpointMessage(task, detail) {
    const name = String(task.name ?? task.taskId).replace(/\s+/g, ' ').trim().slice(0, 72)
    return `${name}: ${detail}`
  }

  async #maybeAutoCheckpoint(task, message) {
    if (this.#taskMode(task) !== 'worktree') return null
    if (this.autoCheckpoint !== true && task?.spec?.autoCheckpoint !== true) return null
    if (!task?.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) return null
    try {
      return await this.checkpointTaskAsync(task.taskId, { message })
    } catch (error) {
      this.log(`autoCheckpoint failed for ${task.taskId}: ${String(error?.message ?? error)}`)
      return null
    }
  }

  #checkpointEntry(task, cp, message) {
    const existing = Array.isArray(task.checkpoints) ? task.checkpoints : []
    const entry = {
      turn: cp.turn,
      ref: cp.ref,
      sha: cp.sha,
      changed: cp.changed,
      message: typeof message === 'string' && message.trim() !== '' ? message.trim() : `axio checkpoint ${task.taskId} turn ${cp.turn}`,
      at: new Date().toISOString(),
    }
    task.checkpoints = [...existing, entry]
    this.ev('axio.task.checkpoint', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { ...entry, branch: task.workspace.branch ?? null },
    })
    this.store.upsertTask(task)
    return entry
  }

  /** Async checkpoint used by automatic checkpoints so Git calls do not block the event loop. */
  async checkpointTaskAsync(taskId, { message } = {}) {
    const task = this.#requireTask(taskId)
    if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_ARGUMENT,
        message: `task ${taskId} has no active worktree to checkpoint`,
        detail: { taskId, workspace: task.workspace ?? null },
      })
    }
    const existing = Array.isArray(task.checkpoints) ? task.checkpoints : []
    const maxTurn = existing.reduce((max, c) => (typeof c.turn === 'number' && c.turn > max ? c.turn : max), 0)
    const turn = Math.max(existing.length, maxTurn) + 1
    const cp = await createCheckpointAsync({ worktreePath: task.workspace.dir, taskId: task.taskId, turn, message })
    const entry = this.#checkpointEntry(task, cp, message)
    return { ok: true, taskId: task.taskId, ...entry }
  }

  /**
   * Create a git checkpoint commit/ref in a task's worktree and record it in the journal.
   * @param {string} taskId
   * @param {{ message?: string }} [options]
   * @returns {{ ok: true, taskId: string, turn: number, ref: string, sha: string, changed: boolean, message: string, at: string }}
   */
  checkpointTask(taskId, { message } = {}) {
    const task = this.#requireTask(taskId)
    if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_ARGUMENT,
        message: `task ${taskId} has no active worktree to checkpoint`,
        detail: { taskId, workspace: task.workspace ?? null },
      })
    }
    const existing = Array.isArray(task.checkpoints) ? task.checkpoints : []
    const maxTurn = existing.reduce((max, c) => (typeof c.turn === 'number' && c.turn > max ? c.turn : max), 0)
    const turn = Math.max(existing.length, maxTurn) + 1
    const cp = createCheckpoint({ worktreePath: task.workspace.dir, taskId: task.taskId, turn, message })
    const entry = this.#checkpointEntry(task, cp, message)
    return { ok: true, taskId: task.taskId, ...entry }
  }

  /**
   * List recorded checkpoints for a task from git refs (falling back to task state).
   * @param {string} taskId
   * @returns {Array<{ turn: number|string, ref: string, sha: string, message: string, timestamp?: string, at?: string }>}
   */
  listTaskCheckpoints(taskId) {
    const task = this.#requireTask(taskId)
    const candidateDir = task.workspace?.dir && fs.existsSync(task.workspace.dir)
      ? task.workspace.dir
      : this.#projectDirOf(task)
    if (candidateDir && isGitRepository(candidateDir)) {
      try {
        const refs = listCheckpoints({ repoDir: candidateDir, taskId: task.taskId })
        if (refs.length > 0) return refs
      } catch { /* fall back to task.checkpoints */ }
    }
    return Array.isArray(task.checkpoints) ? [...task.checkpoints] : []
  }

  /**
   * Roll back a task's worktree to a checkpoint turn/ref or commit SHA and emit `axio.task.rollback`.
   * @param {string} taskId
   * @param {{ toCheckpoint?: number|string, sha?: string }} [options]
   * @returns {{ ok: true, taskId: string, sha: string, toCheckpoint: number|string|null }}
   */
  rollbackTask(taskId, { toCheckpoint, sha } = {}) {
    const task = this.#requireTask(taskId)
    if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.ROLLBACK_FAILED,
        message: `task ${taskId} has no active worktree to roll back`,
        detail: { taskId, workspace: task.workspace ?? null },
      })
    }
    let targetSha = typeof sha === 'string' && sha.trim() !== '' ? sha.trim() : null
    if (!targetSha && toCheckpoint !== undefined && toCheckpoint !== null) {
      const list = this.listTaskCheckpoints(taskId)
      const match = list.find((c) =>
        String(c.turn) === String(toCheckpoint) || c.ref === toCheckpoint || c.sha === toCheckpoint,
      )
      targetSha = match?.sha ?? match?.ref ?? (/^\d+$/.test(String(toCheckpoint)) ? `refs/axio/checkpoints/${task.taskId}/${toCheckpoint}` : String(toCheckpoint))
    }
    if (!targetSha) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_ARGUMENT,
        message: 'rollbackTask requires sha or toCheckpoint',
        detail: { taskId },
      })
    }
    const res = rollbackToCheckpoint({ worktreePath: task.workspace.dir, sha: targetSha })
    this.ev('axio.task.rollback', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: {
        sha: res.sha,
        toCheckpoint: toCheckpoint ?? null,
        worktreePath: task.workspace.dir,
        branch: task.workspace.branch ?? null,
      },
    })
    task.rollback = { sha: res.sha, toCheckpoint: toCheckpoint ?? null, at: new Date().toISOString() }
    this.store.upsertTask(task)
    return { ok: true, taskId: task.taskId, sha: res.sha, toCheckpoint: toCheckpoint ?? null }
  }

  /**
   * Compute git worktree diff between baseRef and the task's branch (falling back to captured artifact).
   * @param {string} taskId
   * @returns {object}
   */
  diffTask(taskId) {
    const task = this.#requireTask(taskId)
    if (this.#taskMode(task) === 'worktree' && task.workspace?.branch && task.workspace.status !== 'released') {
      // A journal written before baseSha was recorded only has the ref name. It is resolved in the project:
      // inside the worktree, HEAD is the task branch itself and the diff would always be empty.
      const repoDir = task.workspace.baseSha && task.workspace.dir && fs.existsSync(task.workspace.dir)
        ? task.workspace.dir
        : this.#projectDirOf(task)
      const baseRef = task.workspace.baseSha ?? task.workspace.baseRef ?? 'HEAD'
      const diff = diffWorktree({ repoDir, baseRef, branch: task.workspace.branch })
      return {
        ok: true,
        taskId: task.taskId,
        source: 'git-worktree',
        baseRef,
        branch: task.workspace.branch,
        ...diff,
      }
    }
    return {
      ok: true,
      taskId: task.taskId,
      source: task.artifact?.source ?? 'artifact',
      stat: '',
      files: task.artifact?.files ?? [],
      patch: '',
    }
  }

  /** Commit what a task left uncommitted in its worktree, so its branch holds the whole result. */
  #commitPendingWork(task, detail) {
    if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) return
    const dirty = execFileSync('git', ['status', '--porcelain'], {
      cwd: task.workspace.dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    if (dirty.trim() !== '') {
      this.checkpointTask(task.taskId, { message: this.#autoCheckpointMessage(task, detail) })
    }
  }

  /** Async form of #commitPendingWork for the async dispatch path. */
  async #commitPendingWorkAsync(task, detail) {
    if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) return
    const dirty = await new Promise((resolve, reject) => {
      execFile('git', ['status', '--porcelain'], { cwd: task.workspace.dir, encoding: 'utf8', windowsHide: true }, (error, stdout) => {
        if (error) reject(error)
        else resolve(String(stdout ?? ''))
      })
    })
    if (dirty.trim() !== '') {
      await this.checkpointTaskAsync(task.taskId, { message: this.#autoCheckpointMessage(task, detail) })
    }
  }

  /** Tasks of the same goal that `task` depends on directly. */
  #dependenciesOf(task) {
    const names = new Set(task.dependencies ?? [])
    return this.store.state.tasks.filter((t) => t.goalId === task.goalId && t.taskId !== task.taskId && names.has(t.name))
  }

  /** Every task `task` builds on, directly or through another task. */
  #ancestorIds(task) {
    const ids = new Set()
    const queue = this.#dependenciesOf(task)
    while (queue.length > 0) {
      const next = queue.pop()
      if (ids.has(next.taskId)) continue
      ids.add(next.taskId)
      queue.push(...this.#dependenciesOf(next))
    }
    return ids
  }

  /**
   * Commits holding the verified work of the tasks this one depends on. A dependency that ran in the
   * project directory has none. An operator who discarded a dependency's worktree rejected that work,
   * so the dependent task stops instead of running without it.
   * @param {object} task
   * @returns {Array<{ name: string, sha: string }>}
   */
  #dependencyCommits(task) {
    const commits = []
    for (const dep of this.#dependenciesOf(task)) {
      if (this.#taskMode(dep) !== 'worktree' || !dep.workspace?.branch) continue
      this.#commitPendingWork(dep, 'checkpoint for dependent tasks')
      const released = dep.workspace.status === 'released'
      const ref = !released
        ? dep.workspace.branch
        : dep.merge?.status === 'merged'
          ? dep.merge.sha
          : this.shouldRetainWorktree(dep) ? null : dep.checkpoints?.at(-1)?.sha
      const sha = ref ? resolveGitHead(this.#projectDirOf(dep), ref) : null
      if (!sha) {
        throw new WorkspaceError({
          code: WORKSPACE_ERROR_CODES.DEPENDENCY_UNAVAILABLE,
          message: `the work of prerequisite "${dep.name}" is no longer available: its worktree was removed without a merge`,
          detail: { taskId: task.taskId, dependency: dep.taskId },
        })
      }
      commits.push({ name: dep.name, sha })
    }
    return commits
  }

  /** Async form of #dependencyCommits for the async dispatch path. */
  async #dependencyCommitsAsync(task) {
    const commits = []
    for (const dep of this.#dependenciesOf(task)) {
      if (this.#taskMode(dep) !== 'worktree' || !dep.workspace?.branch) continue
      await this.#commitPendingWorkAsync(dep, 'checkpoint for dependent tasks')
      const released = dep.workspace.status === 'released'
      const ref = !released
        ? dep.workspace.branch
        : dep.merge?.status === 'merged'
          ? dep.merge.sha
          : this.shouldRetainWorktree(dep) ? null : dep.checkpoints?.at(-1)?.sha
      const sha = ref ? await resolveGitHeadAsync(this.#projectDirOf(dep), ref) : null
      if (!sha) {
        throw new WorkspaceError({
          code: WORKSPACE_ERROR_CODES.DEPENDENCY_UNAVAILABLE,
          message: `the work of prerequisite "${dep.name}" is no longer available: its worktree was removed without a merge`,
          detail: { taskId: task.taskId, dependency: dep.taskId },
        })
      }
      commits.push({ name: dep.name, sha })
    }
    return commits
  }

  /**
   * Merge a retained task worktree branch into targetBranch (--no-ff).
   * Fail-closed on conflict: aborts merge, records `task.merge`, transitions to `merge_conflict` if allowed, emits `axio.task.merge.conflict`.
   * @param {string} taskId
   * @param {{ targetBranch?: string }} [options]
   * @returns {object}
   */
  mergeTask(taskId, { targetBranch } = {}) {
    const task = this.#requireTask(taskId)
    if (!task.workspace?.branch) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_REF,
        message: `task ${taskId} has no worktree branch to merge`,
        detail: { taskId, workspace: task.workspace ?? null },
      })
    }
    this.#commitPendingWork(task, 'checkpoint before merge')
    const resolvedTarget = targetBranch ?? (task.workspace.baseRef && task.workspace.baseRef !== 'HEAD' ? task.workspace.baseRef : this.#defaultTargetBranch(task))
    const res = mergeWorktree({
      repoDir: this.#projectDirOf(task),
      branch: task.workspace.branch,
      targetBranch: resolvedTarget,
    })
    if (res.ok === false && res.code === GIT_OP_CODES.MERGE_CONFLICT) {
      task.merge = {
        status: 'merge_conflict',
        conflicts: res.conflicts,
        branch: res.branch,
        targetBranch: res.targetBranch,
        aborted: res.aborted === true,
        at: new Date().toISOString(),
      }
      if (canTransition(task.status, 'merge_conflict')) {
        this.setTask(task, 'merge_conflict', `merge conflict: ${res.conflicts.join(', ')}`)
      }
      this.ev('axio.task.merge.conflict', {
        goalId: task.goalId,
        taskId: task.taskId,
        payload: {
          branch: res.branch,
          targetBranch: res.targetBranch,
          conflicts: res.conflicts,
          aborted: res.aborted === true,
        },
      })
      this.store.upsertTask(task)
      return {
        ok: false,
        code: GIT_OP_CODES.MERGE_CONFLICT,
        conflicts: res.conflicts,
        branch: res.branch,
        targetBranch: res.targetBranch,
        aborted: res.aborted === true,
      }
    }
    task.merge = {
      status: 'merged',
      sha: res.sha,
      branch: res.branch,
      targetBranch: res.targetBranch,
      mergedAt: new Date().toISOString(),
    }
    if (task.status === 'merge_conflict' && canTransition('merge_conflict', 'done')) {
      this.setTask(task, 'done', `merged into ${res.targetBranch}`)
    }
    this.ev('axio.task.merged', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: {
        sha: res.sha,
        branch: res.branch,
        targetBranch: res.targetBranch,
      },
    })
    this.releaseTaskWorkspace(task, 'merged')
    this.store.upsertTask(task)
    return {
      ok: true,
      taskId: task.taskId,
      sha: res.sha,
      branch: res.branch,
      targetBranch: res.targetBranch,
    }
  }

  /**
   * Discard a retained task worktree and clean up its git worktree and branch.
   * Refuses while a worker, verifier or recovery still uses the worktree.
   * @param {string} taskId
   * @param {{ reason?: string }} [options]
   * @returns {{ ok: true, taskId: string, discarded: boolean, workspace: object|null }}
   */
  discardTask(taskId, { reason = 'discarded' } = {}) {
    const task = this.#requireTask(taskId)
    // An accepted task can have a worktree too: one whose conflict gate was resolved runs in it again.
    if (['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(task.status) || this.activeByoaHandles.has(taskId)) {
      throw Object.assign(new Error(`task ${taskId} is ${task.status}; stop it before discarding its worktree`), { code: 'TASK_ACTIVE' })
    }
    const releaseRes = this.releaseTaskWorkspace(task, reason)
    return {
      ok: true,
      taskId: task.taskId,
      discarded: Boolean(releaseRes?.removed || task.workspace?.status === 'released'),
      workspace: task.workspace ?? null,
    }
  }

  /**
   * Create a GitHub pull request from a task's worktree branch.
   * @param {string} taskId
   * @param {{ title?: string, body?: string, base?: string }} [opts]
   * @returns {{ ok: true, url: string, branch: string, base: string, title: string }}
   */
  createTaskPullRequest(taskId, opts = {}) {
    const task = this.#requireTask(taskId)
    if (!task.workspace?.branch) {
      throw new WorktreeGitError({
        code: GIT_OP_CODES.INVALID_REF,
        message: `task ${taskId} has no worktree branch for pull request`,
        detail: { taskId, workspace: task.workspace ?? null },
      })
    }
    const base = opts.base ?? (task.workspace.baseRef && task.workspace.baseRef !== 'HEAD' ? task.workspace.baseRef : this.#defaultTargetBranch(task))
    const title = opts.title ?? task.title ?? task.name ?? task.taskId
    const body = opts.body ?? ''
    const res = this.pullRequestRunner({
      repoDir: this.#projectDirOf(task),
      branch: task.workspace.branch,
      base,
      title,
      body,
    })
    task.pr = {
      url: res.url,
      branch: res.branch,
      base: res.base,
      title: res.title,
      createdAt: new Date().toISOString(),
    }
    this.ev('axio.task.pr.created', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { ...task.pr },
    })
    this.store.upsertTask(task)
    return res
  }

  /**
   * Toggle sandbox full-access mode and record an audit event in the journal.
   * @param {{ enabled: boolean, reason?: string|null, requestId?: string|null, by?: string|null }} [options]
   * @returns {{ ok: true, enabled: boolean, reason: string|null, requestId: string|null, by: string|null, at: string }}
   */
  setFullAccessMode({ enabled, reason = null, requestId = null, by = 'operator' } = {}) {
    const nextEnabled = Boolean(enabled)
    const at = new Date().toISOString()
    this.fullAccessEnabled = nextEnabled
    this.fullAccess = {
      enabled: nextEnabled,
      reason: reason ?? null,
      requestId: requestId ?? null,
      by: by ?? 'operator',
      at,
    }
    this.ev('axio.sandbox.full_access.toggled', {
      payload: { ...this.fullAccess },
    })
    return { ok: true, ...this.fullAccess }
  }

  /** Effective working directory for a task (per-task worktree or the shared project directory). */
  taskDir(task) {
    return task?.workspace?.dir ?? this.#projectDirOf(task)
  }

  /** Policy scoped to a task's allocated worktree when running in worktree mode. */
  taskPolicy(task) {
    if (this.#taskMode(task) === 'worktree' && task?.workspace?.dir) {
      const nonWorkspaceRoots = (this.policy?.roots ?? []).filter((r) => r.kind !== ROOT_KINDS.WORKSPACE)
      return {
        mode: this.policy?.mode ?? 'deny',
        roots: [...nonWorkspaceRoots, { kind: ROOT_KINDS.WORKSPACE, root: toLongPath(task.workspace.dir).toLowerCase() }],
      }
    }
    return this.policy
  }

  /** Allocate or reuse a task's isolated worktree in worktree mode; returns dir. */
  ensureTaskWorkspace(task) {
    this.log(`ensureTaskWorkspace: mode=${this.workspaceMode} executor=${task.executor} uses=${this.#usesTaskWorkspace(task.executor)}`)
    if (this.#taskMode(task) !== 'worktree' || !this.#usesTaskWorkspace(task.executor)) {
      return this.dirs.dshWork
    }
    if (task.workspace?.dir && task.workspace.status !== 'released' && fs.existsSync(task.workspace.dir)) {
      return task.workspace.dir
    }
    const dependencies = this.#dependencyCommits(task)
    const alloc = this.allocator.allocate({ taskId: task.taskId })
    try {
      for (const dep of dependencies) {
        const merged = mergeIntoWorktree({ worktreePath: alloc.dir, sha: dep.sha })
        if (merged.ok === false) {
          throw new WorkspaceError({
            code: WORKSPACE_ERROR_CODES.DEPENDENCY_CONFLICT,
            message: `the work of prerequisite "${dep.name}" conflicts with the project or another prerequisite in ${merged.conflicts.join(', ')}`,
            detail: { taskId: task.taskId, dependency: dep.name, conflicts: merged.conflicts },
          })
        }
        // The diff of this task starts after the work it builds on.
        alloc.baseSha = merged.sha
      }
    } catch (error) {
      this.allocator.release(alloc)
      throw error
    }
    task.workspace = {
      mode: alloc.mode,
      dir: alloc.dir,
      branch: alloc.branch,
      baseRef: alloc.baseRef,
      baseSha: alloc.baseSha ?? null,
      repoDir: alloc.repoDir,
      status: 'allocated',
      quarantined: false,
      allocatedAt: new Date().toISOString(),
      releasedAt: null,
    }
    this.ev('axio.task.workspace.allocated', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { dir: alloc.dir, branch: alloc.branch, baseRef: alloc.baseRef, baseSha: alloc.baseSha ?? null, repoDir: alloc.repoDir, mode: alloc.mode, ...(dependencies.length > 0 ? { dependencies } : {}) },
    })
    this.store.upsertTask(task)
    return alloc.dir
  }

  /**
   * Async form of {@link BridgeEngine#ensureTaskWorkspace} for dispatch: Git worktree
   * allocation and dependency merges run through `execFile`, not `execFileSync`.
   * @param {object} task Task to allocate.
   * @returns {Promise<string>} Workspace directory.
   */
  async ensureTaskWorkspaceAsync(task) {
    this.log(`ensureTaskWorkspaceAsync: mode=${this.workspaceMode} executor=${task.executor} uses=${this.#usesTaskWorkspace(task.executor)}`)
    if (this.#taskMode(task) !== 'worktree' || !this.#usesTaskWorkspace(task.executor)) {
      return this.dirs.dshWork
    }
    if (task.workspace?.dir && task.workspace.status !== 'released' && fs.existsSync(task.workspace.dir)) {
      return task.workspace.dir
    }
    const dependencies = await this.#dependencyCommitsAsync(task)
    const alloc = await this.allocator.allocateAsync({ taskId: task.taskId })
    try {
      for (const dep of dependencies) {
        const merged = await mergeIntoWorktreeAsync({ worktreePath: alloc.dir, sha: dep.sha })
        if (merged.ok === false) {
          throw new WorkspaceError({
            code: WORKSPACE_ERROR_CODES.DEPENDENCY_CONFLICT,
            message: `the work of prerequisite "${dep.name}" conflicts with the project or another prerequisite in ${merged.conflicts.join(', ')}`,
            detail: { taskId: task.taskId, dependency: dep.name, conflicts: merged.conflicts },
          })
        }
        alloc.baseSha = merged.sha
      }
    } catch (error) {
      this.allocator.release(alloc)
      throw error
    }
    task.workspace = {
      mode: alloc.mode,
      dir: alloc.dir,
      branch: alloc.branch,
      baseRef: alloc.baseRef,
      baseSha: alloc.baseSha ?? null,
      repoDir: alloc.repoDir,
      status: 'allocated',
      quarantined: false,
      allocatedAt: new Date().toISOString(),
      releasedAt: null,
    }
    this.ev('axio.task.workspace.allocated', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { dir: alloc.dir, branch: alloc.branch, baseRef: alloc.baseRef, baseSha: alloc.baseSha ?? null, repoDir: alloc.repoDir, mode: alloc.mode, ...(dependencies.length > 0 ? { dependencies } : {}) },
    })
    this.store.upsertTask(task)
    return alloc.dir
  }

  /** Release a task's allocated worktree idempotently and emit workspace.released. */
  releaseTaskWorkspace(task, reason = 'released') {
    if (this.#taskMode(task) !== 'worktree' || !task?.workspace?.dir || task.workspace.status === 'released' || task.workspaceQuarantined) {
      return null
    }
    const res = this.allocator.release({ ...task.workspace, repoDir: this.#projectDirOf(task) })
    task.workspace = {
      ...task.workspace,
      status: 'released',
      releasedAt: new Date().toISOString(),
      removed: res.removed,
      branchDeleted: res.branchDeleted,
    }
    this.ev('axio.task.workspace.released', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: {
        dir: task.workspace.dir,
        branch: task.workspace.branch,
        baseRef: task.workspace.baseRef,
        mode: task.workspace.mode,
        reason,
        removed: res.removed,
        branchDeleted: res.branchDeleted,
      },
    })
    this.store.upsertTask(task)
    return res
  }

  /** Isolate quarantine to a single task/worktree without halting unrelated worktrees. */
  quarantineWorkspace(task, reason) {
    task.workspaceQuarantined = true
    if (task.workspace?.dir) {
      this.quarantinedWorktrees.add(task.workspace.dir)
      task.workspace = { ...task.workspace, quarantined: true, status: 'quarantined' }
    }
    this.ev('axio.task.workspace.quarantined', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: {
        dir: task.workspace?.dir ?? null,
        branch: task.workspace?.branch ?? null,
        baseRef: task.workspace?.baseRef ?? null,
        mode: this.#taskMode(task),
        reason: reason ?? 'workspace quarantined',
      },
    })
    this.store.upsertTask(task)
  }

  /** Release finished un-released worktrees and remove orphaned worktrees on disk. */
  reconcileOrphanedWorktrees() {
    if (this.workspaceMode !== 'worktree') return { cleaned: [] }
    for (const task of this.store.state.tasks) {
      if (['done', 'cancelled'].includes(task.status) && task.workspace?.status === 'allocated' && !task.workspaceQuarantined && !this.shouldRetainWorktree(task)) {
        this.releaseTaskWorkspace(task, 'reconcile')
      }
    }
    // An orphan has no task that still owns it. A stopped, timed out or failed task keeps its worktree,
    // which may hold unfinished work, until the operator discards it.
    const preserved = this.store.state.tasks.filter((t) => t.workspace?.status !== 'released')
    const activeDirs = preserved.map((t) => t.workspace?.dir).filter(Boolean)
    const activeBranches = preserved.map((t) => t.workspace?.branch).filter(Boolean)
    return this.allocator.reconcileOrphans({ activeDirs, activeBranches })
  }

  /** G2: adapter có bị operator disable không (journal replay, sống sót restart). */
  adapterDisabled(id) {
    return this.adapterState.get(id)?.disabled === true
  }

  /** G2: describe mọi adapter — metadata trung thực cho Apps Center. */
  describeAdapters() {
    return ADAPTER_IDS.map((id) => {
      const executor = id === 'dsh-agent-loop' ? this.dsh
        : id === 'axio-dispatcher' ? this.dispatcher
          : (this.executors?.get(id) ?? null)
      const meta = this.adapterState.get(id) ?? null
      return describeAdapter({ id, executor, disabled: meta?.disabled === true, disabledMeta: meta, engine: this })
    })
  }

  /** G2: probe runtime THẬT của một adapter — không ném; lỗi là kết quả trung thực. */
  async adapterProbe(id) {
    if (!ADAPTER_IDS.includes(id)) throw new UnknownAdapterError(`unknown adapter: ${String(id)} — catalog: ${ADAPTER_IDS.join(', ')}`)
    return probeAdapter(this, id)
  }

  /**
   * G2: enable/disable một adapter — sự kiện journal (một writer), sống sót
   * restart. Disable chỉ chặn ADMISSION MỚI (routing + dispatchTask gate);
   * task đang chạy không bị ngắt — operator dùng worker.stop riêng.
   */
  setAdapterEnabled(id, { disabled, reason = null, requestId = null } = {}) {
    if (!ADAPTER_IDS.includes(id)) throw new UnknownAdapterError(`unknown adapter: ${String(id)} — catalog: ${ADAPTER_IDS.join(', ')}`)
    const current = this.adapterDisabled(id)
    if (disabled === current) return { adapterId: id, disabled: current, unchanged: true }
    this.ev(disabled ? 'axio.adapter.disabled' : 'axio.adapter.enabled', {
      payload: { adapterId: id, reason, requestId, by: 'apps-center' },
    })
    this.adapterState.set(id, { disabled, at: new Date().toISOString(), seq: null, reason: disabled ? reason ?? null : null, requestId })
    if (!disabled) this.scheduleReady()
    return { adapterId: id, disabled, unchanged: false }
  }

  /** Number of tasks this engine currently runs, used by admission evidence. */
  inFlightCount() {
    return this.store.state.tasks.filter(t => ['running', 'verifying', 'recovering', 'interrupted'].includes(t.status)).length
  }

  /** Close dispatch admission. Running workers are not signalled here.
   * @param {object} [options] Pause options.
   * @param {string} [options.reason] Operator reason recorded in the journal.
   * @param {string} [options.requestId] Command request that asked for the pause.
   * @param {boolean} [options.emergency] Marks an emergency stop.
   * @returns {{paused: boolean, reason?: string}} Pause outcome.
   */
  pauseDispatch({ reason = null, requestId = null, emergency = false } = {}) {
    if (this.dispatchGate.open === false) return { paused: true }
    const inFlight = this.inFlightCount()
    this.ev('axio.dispatch.paused', { payload: { reason, requestId, emergency, inFlight, by: 'command-plane' } })
    this.dispatchGate = { open: false, changedAt: new Date().toISOString(), reason }
    return { paused: true }
  }

  /** Reopen dispatch admission so ready tasks can be scheduled again.
   * @param {object} [options] Resume options.
   * @param {string} [options.reason] Operator reason recorded in the journal.
   * @param {string} [options.requestId] Command request that asked for the resume.
   * @returns {{open: boolean}} Resume outcome.
   */
  resumeDispatch({ reason = null, requestId = null } = {}) {
    if (this.dispatchGate.open === true) return { open: true }
    this.ev('axio.dispatch.resumed', { payload: { reason, requestId, by: 'command-plane' } })
    this.dispatchGate = { open: true, changedAt: new Date().toISOString(), reason: null }
    this.scheduleReady()
    return { open: true }
  }

  ev(type, { goalId, taskId, payload } = {}) {
    // Sau stop() các operation đuổi theo (repair/verify) không được ném
    // unhandled rejection khi chạm store đã đóng — bỏ lặng lẽ, đã log ở caller.
    if (this.stopped) return
    return this.store.append(type, { goalId: goalId ?? null, taskId: taskId ?? null, payload })
  }

  /** Chuyển trạng thái hợp lệ — mọi đường đi qua đây (một nguồn). */
  setTask(task, to, reason) {
    if (task.status === to) return task
    if (!canTransition(task.status, to)) {
      throw new Error(`${TRANSITION} khong hop le: ${task.taskId} ${task.status} -> ${to} (reason=${reason ?? 'null'})`)
    }
    const from = task.status
    task.status = to
    task.statusReason = reason ?? null
    task.statusChangedAt = new Date().toISOString()
    this.ev(`axio.task.${to}`, { goalId: task.goalId, taskId: task.taskId, payload: { from, reason: reason ?? null } })
    this.store.upsertTask(task)
    return task
  }

  /** R5: gia hạn lease của task đang chạy qua heartbeat journal (single writer ev()).
   * Chỉ gia hạn lease thuộc owner hiện hành và task đang running; ngược lại bỏ qua
   * (fail-closed: không bao giờ gia hạn lease không thuộc về mình). Idempotent khi
   * replay journal: heartbeat là event append-only, fold lấy heartbeat cuối cùng.
   * @param {object} task Task đang chạy.
   * @param {number} [now] Mốc thời gian (ms), mặc định Date.now() — test truyền vào để deterministic.
   * @returns {object|null} Lease đã gia hạn, hoặc null nếu không được gia hạn.
   */
  heartbeatTaskLease(task, now = Date.now()) {
    if (task.status !== 'running') return null
    const lease = task.lease
    if (!lease || lease.owner !== this.store.state.instanceId) return null
    const renewed = { ...lease, expiresAt: now + this.taskLeaseTtlMs, heartbeatAt: new Date(now).toISOString() }
    task.lease = renewed
    this.ev('axio.task.lease.heartbeat', { goalId: task.goalId, taskId: task.taskId, payload: { lease: renewed } })
    this.store.upsertTask(task)
    return renewed
  }

  /**
   * Nhận goal → route → tạo tasks + route decisions → dispatch từng task.
   * IDEMPOTENT THEO goalId (hardening GATE 1.5): caller retry POST /goal cùng
   * goalId ⇒ trả lại goal ĐÃ CÓ, KHÔNG dispatch lại (spawn/admission không tăng).
   * Trả { goal, tasks, duplicate: boolean }.
   */
  acceptGoal({ text, parts, goalId, availableAgents, projectDir = null, sessionId = null, plannerModel = null } = {}) {
    validateGoal({ text, parts, goalId })
    const id = goalId ?? `axio-goal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const existing = this.store.getGoal(id)
    if (existing) {
      const tasks = existing.tasks.map((tid) => this.store.getTask(tid)).filter(Boolean)
      this.log(`acceptGoal: goalId ${id} đã tồn tại — idempotency admission, KHÔNG dispatch lại`)
      return { goal: existing, tasks, duplicate: true }
    }
    const env = {
      dshAvailable: dshAgentLoopAvailability(this).available,
      dispatcherAvailable: Boolean(this.dispatcher?.available === true),
      // Pha 3a: availability của axio-core theo adapter thật (thiếu NIM key ⇒ không eligible).
      axioCoreAvailable: Boolean(this.axioCore?.available === true),
      // G2: adapter bị operator disable ⇒ router từ chối với lý do đúng, không
      // fallback mù sang executor khác (cùng khuôn availability).
      disabledAdapters: new Set(ADAPTER_IDS.filter((id) => this.adapterDisabled(id))),
      executorRegistry: this.executors,
      ...(availableAgents !== undefined ? { availableAgents } : {}),
    }
    // Pha 3a rollback: AXIO_DEFAULT_EXECUTOR override executor mặc định của R2
    // ('axio-core'). Giá trị lạ fail-closed ngay tại admission (fail-loud, không chờ rule R2).
    const defaultExecutorRaw = this.env?.AXIO_DEFAULT_EXECUTOR ?? process.env.AXIO_DEFAULT_EXECUTOR
    if (typeof defaultExecutorRaw === 'string' && defaultExecutorRaw.length > 0) {
      env.defaultExecutor = resolveDefaultExecutor({ defaultExecutor: defaultExecutorRaw })
    }
    const { tasks, routeDecisions } = routeGoal({ goalId: id, text, parts }, env)
    const resolvedProjectDir = typeof projectDir === 'string' && projectDir.trim()
      ? path.resolve(projectDir.trim())
      : (this.dirs?.dshWork ? path.resolve(this.dirs.dshWork) : null)
    const resolvedSessionId = typeof sessionId === 'string' && sessionId.trim() ? sessionId.trim() : null
    const resolvedPlannerModel = typeof plannerModel === 'string' && plannerModel.trim() ? plannerModel.trim() : null
    const goal = {
      goalId: id,
      text,
      createdAt: new Date().toISOString(),
      verdict: null,
      tasks: tasks.map((t) => t.taskId),
      ...(resolvedProjectDir ? { projectDir: resolvedProjectDir } : {}),
      ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
      ...(resolvedPlannerModel ? { plannerModel: resolvedPlannerModel } : {}),
    }
    if (tasks.some(t => this.store.getTask(t.taskId))) throw new AdmissionError('task identity already exists')
    this.ev('axio.goal.admitted', { goalId: id, payload: { goal, tasks } })
    this.ev('axio.goal.accepted', {
      goalId: id,
      payload: {
        text: String(text),
        parts: (parts ?? []).map((p) => p.name),
        ...(resolvedProjectDir ? { projectDir: resolvedProjectDir } : {}),
        ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
        ...(resolvedPlannerModel ? { plannerModel: resolvedPlannerModel } : {}),
      },
    })
    for (const decision of routeDecisions) {
      this.ev('axio.route.decided', { goalId: id, taskId: decision.taskId, payload: decision })
    }
    this.store.upsertGoal(goal)
    for (const task of tasks) {
      this.store.upsertTask(task)
      // Event CHỨA ĐỦ dữ liệu tạo task — nguồn để rebuild state.json khi mất (GATE 1.5 mục 2).
      this.ev('axio.task.planned', {
        goalId: id, taskId: task.taskId,
        payload: {
          taskId: task.taskId, name: task.name, kind: task.kind, executor: task.executor,
          idempotencyKey: task.idempotencyKey, title: task.title, spec: task.spec,
          complexity: task.complexity, status: task.status, statusReason: task.statusReason,
          dependencies: task.dependencies,
          maxAttempts: task.maxAttempts, tokenBudget: task.budget.tokenBudget, verifyChecks: task.verify.checks,
        },
      })
      this.ev('axio.task.accepted', { goalId: id, taskId: task.taskId, payload: { executor: task.executor, kind: task.kind } })
    }
    this.scheduleReady()
    this.refreshGoalVerdict(id)
    return { goal, tasks, duplicate: false }
  }

  /** Dispatch ready tasks once; shared DSH workspaces have one active writer. */
  scheduleReady() {
    if (this.scheduling || this.stopped) return
    // Admission gate: a closed gate stops new dispatch but never rewrites the
    // status of accepted tasks, so resuming continues exactly where it stopped.
    if (this.dispatchGate.open !== true) return
    this.scheduling = true
    try {
      for (const task of this.store.state.tasks) {
        if (task.status !== 'accepted' || this.allocatingTasks.has(task.taskId)) continue
        const siblings = this.store.state.tasks.filter(t => t.goalId === task.goalId)
        const deps = (task.dependencies ?? []).map(name => siblings.find(t => t.name === name))
        if (deps.some(t => !t || ['failed', 'blocked', 'cancelled'].includes(t.status) || (t.status === 'done' && t.verdict !== 'verified'))) {
          this.setTask(task, 'blocked', 'prerequisite did not verify')
          this.finishTask(task)
          continue
        }
        if (deps.some(t => t.status !== 'done' || t.verdict !== 'verified')) continue
        const active = this.store.state.tasks.filter(t => ['running', 'verifying', 'recovering', 'interrupted'].includes(t.status) || (t.status === 'accepted' && this.allocatingTasks.has(t.taskId)))
        if (active.length >= this.maxWorkers) continue
        if (this.#boundToOtherProject(task)) {
          task.statusReason = this.#otherProjectReason(task)
          continue
        }
        if (this.#usesTaskWorkspace(task.executor)) {
          if (this.#taskMode(task) === 'shared') {
            if (this.store.state.workspaceQuarantined || active.some(t => this.#usesTaskWorkspace(t.executor))) continue
          } else {
            if (task.workspaceQuarantined || (task.workspace?.dir && this.quarantinedWorktrees.has(task.workspace.dir))) continue
          }
        }
        void this.track(this.dispatchTask(task)).catch(error => {
          this.log(`dispatch failed: ${String(error)}`)
          if (['accepted', 'running', 'verifying', 'recovering'].includes(task.status)) this.setTask(task, 'blocked', 'dispatch failed; inspect evidence before retry')
          this.finishTask(task)
        })
      }
    } finally { this.scheduling = false }
  }

  /**
   * Dispatch 1 task theo executor đã route. KHÔNG đợi xong — trả ngay,
   * polling/recovery do reconcileAll() giữ nhịp.
   */
  /**
   * Token budget admission (P2-08). `null` means no budget was declared and is
   * read as unknown, never as zero. A declared budget admits no call once it is
   * zero, or once recorded usage has already reached it.
   */
  budgetExhausted(task) {
    const budget = task.budget?.tokenBudget
    if (typeof budget !== 'number' || budget < 0) return false
    if (budget === 0) return true
    const used = task.budget?.usedTokens
    return typeof used === 'number' && used >= budget
  }

  /**
   * Hợp đồng ngân sách token của executor đang phụ trách task (P2-08, Q2). Truyền
   * ngân sách xuống KHÔNG đồng nghĩa đã enforce được: chỉ executor khai
   * `hardCap` mới dừng được giữa lượt chạy. Executor không khai gì bị coi là
   * không hỗ trợ, và điều đó được ghi lại chứ không suy diễn thành đã enforce.
   */
  budgetCapability(task) {
    const executor = task.executor === 'dsh-agent-loop' ? this.dsh
      : task.executor === 'axio-dispatcher' ? this.dispatcher
        : (this.executors?.get(task.executor) ?? null)
    const declared = executor?.budgetCapability
      ?? (this.executors?.has(task.executor) ? this.executors.budgetCapability(task.executor) : null)
    if (!declared) {
      return { hardCap: false, usageSignal: false, source: task.executor, reason: 'executor declares no token budget capability' }
    }
    return {
      hardCap: declared.hardCap === true,
      usageSignal: declared.usageSignal === true,
      source: task.executor,
      reason: declared.reason ?? null,
    }
  }

  async dispatchTask(task) {
    if (this.allocatingTasks.has(task.taskId)) return
    return await this.#dispatchTaskUnlocked(task)
  }

  async #dispatchTaskUnlocked(task) {
    this.log(`dispatchTask enter: task=${task.taskId} executor=${task.executor} mode=${this.workspaceMode} dshWork=${this.dirs?.dshWork} pid=${process.pid} engine=${this.engineTag}`)
    // `recovering` is a legal dispatch entry: a task whose previous worker is gone
    // and whose ownership was handed to a new writer is restarted from here.
    if (this.stopped || !['accepted', 'recovering'].includes(task.status)) return
    // Defence in depth: a direct dispatchTask call cannot bypass a closed gate.
    if (this.dispatchGate.open !== true) return
    if (this.#boundToOtherProject(task)) {
      const reason = this.#otherProjectReason(task)
      if (task.status === 'accepted') {
        task.statusReason = reason
        this.store.upsertTask(task)
      } else {
        this.setTask(task, 'blocked', reason)
        this.finishTask(task)
      }
      return
    }
    if (task.executor === null) {
      // Router đã chặn (availability / disabled) — blocked ngay, verdict rõ.
      this.setTask(task, 'blocked', task.statusReason ?? 'no executor available')
      this.refreshGoalVerdict(task.goalId)
      return
    }
    // G2 defence in depth: đường gọi trực tiếp cũng không vượt qua được adapter
    // disabled — chặn bằng lý do đúng thay vì để executor tự thất bại.
    if (this.adapterDisabled(task.executor)) {
      this.setTask(task, 'blocked', `adapter ${task.executor} is disabled by operator (Apps Center): no new tasks accepted`)
      this.refreshGoalVerdict(task.goalId)
      return
    }
    // BUDGET GATE (P2-08): chặn TRƯỚC khi task nhận attempt/lease hay chạm executor,
    // nên không đường nào phía sau có thể tiêu token cho task hết ngân sách.
    if (this.budgetExhausted(task)) {
      const tokenBudget = task.budget.tokenBudget
      task.budget = { tokenBudget, usedTokens: 0, tokensUnknown: false, enforced: 'budget-exhausted' }
      this.ev('axio.task.budget.blocked', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { tokenBudget, usedTokens: 0, tokensUnknown: false, enforced: 'budget-exhausted' },
      })
      this.store.upsertTask(task)
      this.setTask(task, 'blocked', `token budget ${tokenBudget}: no model call admitted`)
      this.finishTask(task)
      return
    }
    // BUDGET CONTRACT (P2-08 Q2): ghi lại ngân sách đã khai CÙNG khả năng enforce
    // thật của executor, để journal không bao giờ ngụ ý hard cap đã được áp dụng.
    if (typeof task.budget?.tokenBudget === 'number') {
      const capability = this.budgetCapability(task)
      const runtimeEnforcement = capability.hardCap ? 'SUPPORTED' : 'BUDGET_ENFORCEMENT_UNSUPPORTED'
      task.budget = { ...task.budget, runtimeEnforcement, enforcementSource: capability.source }
      this.ev('axio.task.budget.declared', {
        goalId: task.goalId, taskId: task.taskId,
        payload: {
          tokenBudget: task.budget.tokenBudget, hardCap: capability.hardCap, usageSignal: capability.usageSignal,
          runtimeEnforcement, source: capability.source, reason: capability.reason,
        },
      })
      this.store.upsertTask(task)
    }
    // axio-core mode 'direct' là fast-path: chạy trên shared dshWork, KHÔNG alloc worktree.
    const axioDirect = task.executor === AXIO_CORE_EXECUTOR_ID && task.spec?.axioMode === 'direct'
    if (this.#taskMode(task) === 'worktree' && this.#usesTaskWorkspace(task.executor) && !axioDirect) {
      try {
        this.log(`dispatchTask: allocating workspace for ${task.taskId} (mode=${this.workspaceMode})`)
        // A task that already owns a live worktree needs no Git call; dispatch starts without yielding.
        if (!task.workspace?.dir || task.workspace.status === 'released' || !fs.existsSync(task.workspace.dir)) {
          this.allocatingTasks.add(task.taskId)
          try { await this.ensureTaskWorkspaceAsync(task) } finally { this.allocatingTasks.delete(task.taskId) }
        }
      } catch (error) {
        const code = error instanceof WorkspaceError ? error.code : 'WORKSPACE_ALLOCATE_FAILED'
        const message = String(error?.message ?? error)
        task.workspaceError = { code, message }
        this.store.upsertTask(task)
        this.setTask(task, 'blocked', `${code}: ${message}`)
        this.finishTask(task)
        return
      }
    }
    this.setTask(task, 'running', 'dispatch')
    task.attempts = (task.attempts ?? 0) + 1
    task.lease = { owner: this.store.state.instanceId, pid: process.pid, acquiredAt: Date.now(), expiresAt: Date.now() + this.taskLeaseTtlMs, heartbeatAt: new Date().toISOString() }
    this.store.upsertTask(task)

    // R3/R4 Dispatch Ledger (single choke-point): Task ≠ Dispatch — mỗi attempt
    // mở một dispatch record durable; executor nhận (dispatchId, baseRev=HEAD
    // SHA thật) và kết quả CHỈ được nghiệm thu qua settleAttempt cùng
    // dispatchId. Kết quả stale/giả bị chặn fail-closed (stale-rejected).
    const dispatchId = `disp-${task.taskId}-${task.attempts}`
    let baseRev = 0
    try { baseRev = execFileSync('git', ['-C', this.taskDir(task), 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim() } catch { /* non-git — baseRev giữ 0 */ }
    task.dispatchRecord = {
      dispatchId, attemptNo: task.attempts, baseRev,
      executorKind: task.executor, status: 'open', openedAt: new Date().toISOString(),
    }
    const snapshot = { dispatchId, taskId: task.taskId, attemptNo: task.attempts, baseRev, executorKind: task.executor, status: 'open' }
    this.ev('team/dispatch', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { version: 1, teamId: task.goalId, dispatch: snapshot, ...snapshot },
    })
    this.store.upsertTask(task)

    if (task.executor === 'dsh-agent-loop') {
      this.dispatchDsh(task)
    } else if (task.executor === 'axio-dispatcher') {
      await this.dispatchDispatcher(task)
    } else if (task.executor === AXIO_CORE_EXECUTOR_ID) {
      await this.dispatchAxioCore(task)
    } else if (this.executors?.has(task.executor)) {
      this.dispatchByoa(task)
    } else {
      this.releaseTaskWorkspace(task, 'unknown-executor')
      this.setTask(task, 'blocked', `unknown executor: ${String(task.executor)}`)
      this.finishTask(task)
    }
  }

  /** Shared write-policy gate, side-effect planning, and workspace inventory capture. */
  #prepareWorkspaceExecution(task, { workDir, policy, inventoryBlockedMessage }) {
    const writes = task.spec?.writes ?? []
    const gate = checkTaskWrites(task, policy, workDir)
    if (gate.decision !== 'allow') {
      task.permission = {
        mode: this.policy.mode,
        decision: gate.decision,
        checked: gate.checked,
        violations: gate.violations,
        enforcedAt: new Date().toISOString(),
        sideEffectBlocked: true,
      }
      this.ev('axio.task.permission.blocked', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { mode: this.policy.mode, decision: gate.decision, violations: gate.violations, checked: gate.checked, sideEffectBlocked: true },
      })
      this.store.upsertTask(task)
      this.releaseTaskWorkspace(task, 'permission-blocked')
      this.setTask(task, 'blocked', `policy ${gate.decision}: write outside boundary (workspace + platform-TEMP) — side effect blocked before dispatch`)
      this.finishTask(task)
      return false
    }
    if (task.sideEffects.length === 0) {
      task.sideEffects = writes.map((w, i) => ({
        writeId: writeIdOf(task, i),
        path: w.path,
        content: w.content,
        expectedSha256: w.unpinned === true || w.expectedSha256 === null
          ? null
          : (typeof w.expectedSha256 === 'string' && w.expectedSha256 ? w.expectedSha256 : sha256(w.content)),
        acknowledgedAt: null,
        reconciledFrom: null,
      }))
      for (const w of task.sideEffects) {
        this.ev('axio.task.side_effect.planned', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, sha256: w.expectedSha256 } })
      }
      this.store.upsertTask(task)
    }
    if (!task.workspaceBefore) {
      fs.mkdirSync(workDir, { recursive: true })
      task.workspaceBefore = inventoryWorkspace(workDir)
      this.ev('axio.task.workspace.before', { goalId: task.goalId, taskId: task.taskId, payload: task.workspaceBefore })
      this.store.upsertTask(task)
    }
    if (!task.workspaceBefore.complete) {
      this.releaseTaskWorkspace(task, 'inventory-incomplete')
      this.setTask(task, 'blocked', inventoryBlockedMessage)
      this.finishTask(task)
      return false
    }
    return true
  }

  /** Task B: plan journal (expected writes) + spawn DSH headless. */
  dispatchDsh(task) {
    // ISOLATION GATE (GATE 2.1 P0 — JEV-R-005 điều kiện 1): đứng TRƯỚC mọi gate
    // khác. Isolation chưa resolve/fail ⇒ KHÔNG spawn, KHÔNG plan side-effect —
    // blocked có cấu trúc (code + detail) + event riêng; KHÔNG fallback về home thật.
    if (this.isolation?.ok !== true) {
      const evidence = isolationEvidence(this.isolation)
      task.isolation = { ...evidence, enforcedAt: new Date().toISOString(), spawnBlocked: true }
      this.ev('axio.task.isolation.blocked', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { code: evidence.code, message: evidence.message, detail: evidence.detail, spawnBlocked: true, doNotDeleteRealHome: true },
      })
      this.store.upsertTask(task)
      this.releaseTaskWorkspace(task, 'isolation-blocked')
      this.setTask(task, 'blocked', `isolation ${evidence.code}: ${evidence.message}`)
      this.finishTask(task)
      return
    }
    const dshStatus = dshAgentLoopAvailability(this)
    if (!dshStatus.available) {
      this.releaseTaskWorkspace(task, 'dsh-unavailable')
      this.setTask(task, 'blocked', dshStatus.reason ?? 'dsh-agent-loop is not ready')
      this.finishTask(task)
      return
    }
    const modelRequest = dshModelRequest(task)
    if (!modelRequest.ok) {
      this.releaseTaskWorkspace(task, 'invalid-model')
      this.setTask(task, 'blocked', modelRequest.error)
      this.finishTask(task)
      return
    }
    const workDir = this.taskDir(task)
    if (!this.#prepareWorkspaceExecution(task, {
      workDir,
      policy: this.taskPolicy(task),
      inventoryBlockedMessage: 'workspace inventory incomplete; no worker launched',
    })) {
      return
    }
    const repairLines = buildRepairLines(task)
    const prompt = task.spec?.prompt
      ? [task.spec.prompt, ...repairLines].join('\n')
      : buildDshPrompt(task)
    let run
    try {
      task.spawnIntent = { attempt: task.attempts }
      task.workerExited = false
      this.ev('axio.task.spawn.intent', { goalId: task.goalId, taskId: task.taskId, payload: { attempt: task.attempts } })
      const spawned = this.dsh.spawn({
        prompt,
        cwd: workDir,
        workRoot: this.dirs.workRoot,
        taskId: task.taskId,
        model: modelRequest.model,
        timeoutMs: this.dshTimeoutMs,
        fauxWrite: task.sideEffects[0]
          ? { path: task.sideEffects[0].path, content: task.sideEffects[0].content, attempt: task.attempts }
          : null,
      })
      // Native WorkerHost spawn is async; legacy child_process spawn is sync.
      // Both paths converge in #attachSpawnedRun so journal order is unchanged.
      if (spawned && typeof spawned.then === 'function') {
        void spawned.then((resolved) => this.#attachSpawnedRun(task, resolved, modelRequest.model)).catch((error) => this.#spawnFailed(task, error))
        return
      }
      run = spawned
    } catch (error) {
      if (error?.code === 'DSH_MODEL_INVALID' || error?.code === 'DSH_WORKER_PATCH_MISSING' || error?.code === 'DSH_WORKER_PATCH_NO_DIR' || error?.code === 'DSH_WORKER_PATCH_NO_DEFAULT_MODEL') {
        this.releaseTaskWorkspace(task, 'dsh-spawn-config')
        this.setTask(task, 'blocked', String(error?.message ?? error).slice(0, 300))
        this.finishTask(task)
        return
      }
      // PHÒNG THỦ SÂU (P0): executor tự gate isolation khi spawn — engine chuyển
      // thành blocked có cấu trúc, không để lỗi chết dispatch loop.
      const isIso = error?.name === 'IsolationError'
      const evidence = {
        ok: false,
        code: isIso ? error.code : 'spawn-error',
        message: String(error?.message ?? error).slice(0, 400),
        detail: isIso ? error.detail : { raw: String(error).slice(0, 400) },
        doNotDeleteRealHome: true,
      }
      task.isolation = { ...evidence, enforcedAt: new Date().toISOString(), spawnBlocked: true }
      this.ev('axio.task.isolation.blocked', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { code: evidence.code, message: evidence.message, detail: evidence.detail, spawnBlocked: true, doNotDeleteRealHome: true },
      })
      this.store.upsertTask(task)
      this.setTask(task, 'blocked', `isolation ${evidence.code}: ${evidence.message}`)
      this.finishTask(task)
      return
    }
    this.#attachSpawnedRun(task, run, modelRequest.model)
  }

  /** Async native spawn failure lands here — same structured blocked path. */
  #spawnFailed(task, error) {
    const isIso = error?.name === 'IsolationError'
    const evidence = {
      ok: false,
      code: isIso ? error.code : 'spawn-error',
      message: String(error?.message ?? error).slice(0, 400),
      detail: isIso ? error.detail : { raw: String(error).slice(0, 400) },
      doNotDeleteRealHome: true,
    }
    task.isolation = { ...evidence, enforcedAt: new Date().toISOString(), spawnBlocked: true }
    this.ev('axio.task.isolation.blocked', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { code: evidence.code, message: evidence.message, detail: evidence.detail, spawnBlocked: true, doNotDeleteRealHome: true },
    })
    this.store.upsertTask(task)
    this.setTask(task, 'blocked', `isolation ${evidence.code}: ${evidence.message}`)
    this.finishTask(task)
  }

  /** Shared post-spawn path for sync (legacy) and async (native) spawns. */
  /**
   * R4 Decision Gate: sau khi worker chạy xong TRONG worktree riêng của nó,
   * nếu sibling cùng goal đã acknowledged cùng đường ghi → mở gate
   * answer_conflict + blocked fail-closed, GIỮ worktree + diff của cả hai để
   * resolver/operator đối chiếu; merge chỉ xảy ra sau resolution
   * (first-resolution-wins). Trả true khi đã mở gate (caller dừng verify).
   */
  #gateSiblingConflict(task) {
    if (task.gate?.status === 'resolved') return false
    // Work this task builds on is already in its worktree: changing it further is no conflict.
    const ancestors = this.#ancestorIds(task)
    const siblings = (this.store.state.tasks ?? []).filter((t) =>
      t.goalId === task.goalId && t.taskId !== task.taskId && !ancestors.has(t.taskId))
    const siblingIds = new Set(siblings.map((t) => t.taskId))
    const ackedSiblingWrites = this.store.eventsSince(0, Number.MAX_SAFE_INTEGER)
      .filter((e) => e.type === 'axio.task.side_effect.acked' && siblingIds.has(e.taskId) && e.payload?.path)
    const myPaths = new Set((task.sideEffects ?? []).map((effect) => effect.path))
    const conflicts = []
    for (const event of ackedSiblingWrites) {
      if (myPaths.has(event.payload.path) && !conflicts.includes(event.payload.path)) {
        conflicts.push(event.payload.path)
      }
    }
    if (conflicts.length === 0) return false
    const gateId = `gate-${task.taskId}`
    task.gate = { gateId, type: 'answer_conflict', paths: conflicts, status: 'open', openedAt: new Date().toISOString() }
    this.ev('team/gate', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { version: 1, teamId: task.goalId, gateId, type: 'answer_conflict', paths: conflicts, status: 'open', taskId: task.taskId },
    })
    this.setTask(task, 'blocked', `team gate answer_conflict: path ${conflicts.join(', ')} — sibling already acknowledged the same path; keeping both worktree/diff for resolution`)
    this.store.upsertTask(task)
    this.finishTask(task)
    return true
  }

  /**
   * R3: cửa nghiệm thu duy nhất của một dispatch. Kết quả chỉ được settle khi
   * dispatchId khớp dispatch đang mở; lệch/cũ/giả → stale-rejected fail-closed
   * (chỉ ghi event, KHÔNG chạm đĩa/state của dispatch hiện hành).
   * @param {object} task - task đang chạy.
   * @param {string|undefined} dispatchId - dispatchId mà executor trả về.
   * @param {object} outcome - kết quả attempt (stoppedBy/kind).
   * @returns true khi settle hợp lệ.
   */
  settleAttempt(task, dispatchId, outcome = {}) {    const record = task?.dispatchRecord
    if (!record || record.status !== 'open' || record.dispatchId !== dispatchId) {
      this.ev('team/dispatch', {
        goalId: task?.goalId, taskId: task?.taskId,
        payload: { version: 1, teamId: task?.goalId ?? null, dispatch: { dispatchId: dispatchId ?? null, taskId: task?.taskId ?? null, status: 'stale-rejected' }, dispatchId: dispatchId ?? null, taskId: task?.taskId ?? null, status: 'stale-rejected', reason: record ? `current=${record.dispatchId} status=${record.status}` : 'unknown dispatch' },
      })
      if (task) this.store.upsertTask(task)
      return false
    }
    record.status = 'settled'
    record.settledAt = new Date().toISOString()
    record.outcome = outcome.stoppedBy ?? outcome.kind ?? 'done'
    this.ev('team/dispatch', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { version: 1, teamId: task.goalId, dispatch: { dispatchId, taskId: task.taskId, status: 'settled', outcome: record.outcome }, dispatchId, taskId: task.taskId, status: 'settled', outcome: record.outcome },
    })
    this.store.upsertTask(task)
    return true
  }

  #attachSpawnedRun(task, run, requestedModel = null) {
    const model = typeof run?.model === 'string' && run.model.trim() ? run.model.trim() : (requestedModel ?? null)
    task.dsh = {
      ...(task.dsh ?? {}),
      attempt: task.attempts,
      pid: run.pid,
      spawnCount: (task.dsh?.spawnCount ?? 0) + 1,
      exitCode: null,
      outPath: run.outPath,
      errPath: run.errPath,
      ...(typeof run?.patchFile === 'string' ? { patchFile: run.patchFile } : {}),
      ...(model ? { model } : {}),
    }
    // G1.2/G1.3: trace loop ownership ĐỐI XỨNG với đường dispatcher — mỗi attempt
    // DSH có ĐÚNG MỘT owner (vòng native trong process con); executorId/owner
    // nói rõ ai thực thi, runId cấp một nguồn với dispatcher (newRunId). Close
    // event do onDshExit ghi (exit/supervisedStop) — fold lấy event cuối.
    const dshRunId = newRunId()
    task.loopOwner = { runId: dshRunId, attemptId: task.attempts, executorId: 'dsh-agent-loop', owner: 'dsh-headless-native-loop', open: true, openedAt: new Date().toISOString() }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    this.ev('axio.task.dispatched', { goalId: task.goalId, taskId: task.taskId, payload: { executor: 'dsh-agent-loop', pid: run.pid, attempt: task.attempts, runId: dshRunId, model } })
    this.store.upsertTask(task)
    const launchedAttempt = task.attempts
    void this.track(run.exitPromise.then((exit) => this.stopped || task.dsh?.attempt !== launchedAttempt ? undefined : this.onDshExit(task, exit))).catch((error) => {
      this.log(`dsh settlement rejected for ${task.taskId}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
      if (['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(task.status)) {
        this.setTask(task, 'blocked', `dsh settlement failed: ${String(error?.message ?? error).slice(0, 160)}`)
        this.finishTask(task)
      }
    })
  }

  /** REVIEW-11 P2: task của universal dispatcher — vòng model/tool in-process. */
  async dispatchDispatcher(task) {
    if (this.dispatcher?.available !== true) {
      // Router đã chọn theo rule nhưng model chưa cấu hình ⇒ blocked có verdict
      // rõ (không fallback mù sang executor khác, không faux).
      this.releaseTaskWorkspace(task, 'dispatcher-unavailable')
      this.setTask(task, 'blocked', 'axio-dispatcher selected but no real model is configured (missing NIM key) — no faux fallback')
      this.finishTask(task)
      return
    }
    if (this.stopped) return
    const workDir = this.taskDir(task)
    const taskPolicy = this.taskPolicy(task)
    if (!this.#prepareWorkspaceExecution(task, {
      workDir,
      policy: taskPolicy,
      inventoryBlockedMessage: 'workspace inventory incomplete; no model loop launched',
    })) {
      return
    }
    const requestedModel = [task.spec?.dispatcher?.model, task.spec?.model, this.dispatcher.modelIdentity?.model]
      .find((m) => typeof m === 'string' && m.trim())?.trim() ?? null
    this.ev('axio.task.dispatched', { goalId: task.goalId, taskId: task.taskId, payload: { executor: 'axio-dispatcher', attempt: task.attempts, model: requestedModel } })
    this.store.upsertTask(task)
    // G1.2/G1.3 (REVIEW-12): một attempt có ĐÚNG MỘT authoritative loop owner —
    // engine cấp runId và ghi owner vào canonical journal (trace cho G1-A01);
    // executor chỉ chạy vòng dưới runId đó. Không writer thứ hai: dùng ev() hiện có.
    if (task.loopOwner?.open === true) {
      this.setTask(task, 'blocked', `loop owner ${task.loopOwner.runId} (attempt ${task.loopOwner.attemptId}) is still open — not dispatching a parallel loop`)
      this.finishTask(task)
      return
    }
    const runId = newRunId()
    const attemptId = task.attempts
    // G1-A10: executor slot 'axio-dispatcher' là ổn định; IMPLEMENTATION phía sau
    // thay thế được qua composition — executor có thể tự khai tên loop owner
    // (loopOwnerName) để trace attribution trung thực, mặc định giữ tên hiện có.
    task.loopOwner = { runId, attemptId, executorId: 'axio-dispatcher', owner: this.dispatcher.loopOwnerName ?? 'axio-dispatcher/ToolDispatcher.runLoop', open: true, openedAt: new Date().toISOString() }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    this.store.upsertTask(task)
    const endLoop = this.#trackLoopRun(task)
    let finished = false
    try { finished = await this.#runDispatcherLoop(task, { runId, attemptId, workDir, taskPolicy }) } finally { endLoop() }
    if (!finished) return
    // Vòng hoàn tất: ack journal theo đĩa rồi sang verifying — cùng đường với
    // worker exit 0; verify/review đọc CÙNG workspace.
    this.setTask(task, 'verifying', 'dispatcher loop finished')
    await this.ackWritesFromDisk(task, 'dispatcher-exit')
    await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts}`))
    this.store.upsertTask(task)
    await this.verifyTask(task)
  }

  /** Register an in-process loop so a stop can find it; the returned function marks its end. */
  #trackLoopRun(task) {
    const { promise: ended, resolve } = Promise.withResolvers()
    const { runId, attemptId } = task.loopOwner
    const entry = { runId, attemptId, executor: task.executor, ended }
    this.activeLoopRuns.set(task.taskId, entry)
    return () => {
      if (this.activeLoopRuns.get(task.taskId) === entry) this.activeLoopRuns.delete(task.taskId)
      resolve({ runId, stoppedBy: task.loopOwner?.stoppedBy ?? null })
    }
  }

  /** Stop an in-process loop without waiting for its model call to answer.
   * @param {string} taskId Task whose loop must end.
   * @returns {Promise<{runId: string, stoppedBy: string|null}|null>} How the loop ended, or null when none can be stopped.
   */
  async stopLoopRun(taskId) {
    const run = this.activeLoopRuns.get(taskId)
    if (!run) return null
    const owner = run.executor === AXIO_CORE_EXECUTOR_ID ? this.axioCore : this.dispatcher
    if (typeof owner?.requestCancel !== 'function' || owner.requestCancel(taskId, { abort: true })?.requested !== true) return null
    const task = this.store.getTask(taskId)
    this.ev('axio.task.cancel.requested', { goalId: task?.goalId, taskId, payload: { runId: run.runId, attemptId: run.attemptId, by: 'runtime-stop' } })
    return run.ended
  }

  /** Run one dispatcher loop and settle its outcome; true when the task can go on to verification. */
  async #runDispatcherLoop(task, { runId, attemptId, workDir, taskPolicy }) {
    let run
    try {
      run = await this.dispatcher.execute(task, { runId, cwd: workDir, policy: taskPolicy, swarm: this.swarm, dispatch: task.dispatchRecord ? { dispatchId: task.dispatchRecord.dispatchId, baseRev: task.dispatchRecord.baseRev } : undefined })
    } catch (error) {
      task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: 'executor-error' }
      this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
      this.setTask(task, 'interrupted', `dispatcher executor error: ${String(error).slice(0, 160)}`)
      this.store.upsertTask(task)
      return false
    }
    if (this.stopped) return false
    // R3: nghiệm thu dispatch của attempt này tại cửa duy nhất trước khi verify.
    this.settleAttempt(task, task.dispatchRecord?.dispatchId, { stoppedBy: run.stoppedBy })
    // R4 Decision Gate: worker chạy xong TRONG worktree riêng của nó (2 diff
    // nguyên vẹn) — sibling đã acknowledged cùng path → mở gate answer_conflict
    // + giữ worktree/diff, chặn merge cho tới resolution (first-resolution-wins).
    // R4 Decision Gate: sibling đã acknowledged cùng path → gate answer_conflict
    // + giữ worktree/diff, chặn merge cho tới resolution (first-resolution-wins).
    if (this.#gateSiblingConflict(task)) return false
    task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: run.stoppedBy }
    // Event ĐÓNG vòng — cặp open/close trong canonical events là trace G1-A01;
    // fold lấy event cuối làm bản ghi owner hiện hành (rebuild giữ được trace).
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    task.dispatcher = {
      runId, attemptId,
      stoppedBy: run.stoppedBy, usedTokens: run.usedTokens, turns: run.turns, toolCalls: run.toolCalls,
      model: run.model ?? this.dispatcher.modelIdentity?.model ?? null,
      provider: this.dispatcher.modelIdentity?.provider ?? null,
      error: run.error ?? null,
    }
    // Usage THẬT của vòng model đi vào journal + fold budget (replay giữ được
    // số dùng; không có usage ⇒ tokensUnknown giữ nguyên, không bịa).
    if (typeof run.usedTokens === 'number' && run.usedTokens > 0) {
      this.ev('axio.task.budget.used', { goalId: task.goalId, taskId: task.taskId, payload: { usedTokens: run.usedTokens, tokensUnknown: false, stoppedBy: run.stoppedBy } })
      task.budget = { ...(task.budget ?? {}), usedTokens: run.usedTokens, tokensUnknown: false }
    }
    // Bằng chứng vòng model/tool rút gọn đủ đọc (m3 validate · m5 permission ·
    // m4 executed · m6 result) — KHÔNG nhét nguyên message của model vào journal.
    this.ev('axio.dispatcher.run', {
      goalId: task.goalId, taskId: task.taskId,
      payload: {
        executor: 'axio-dispatcher', ...task.dispatcher,
        // Telemetry per-turn durable: modelElapsedMs (m1) + toolElapsedMs mỗi
        // turn + elapsedMs từng receipt — model/operator đọc được chi phí thật.
        turnTelemetry: Array.isArray(run.turnTelemetry) ? run.turnTelemetry : [],
        receipts: run.receipts.map((r) => ({ runId: r.runId ?? null, attemptId: r.attemptId ?? null, executorId: r.executorId ?? null, modelRequestId: r.modelRequestId ?? null, seq: r.seq, name: r.name, adapter: r.adapter, elapsedMs: typeof r.elapsedMs === 'number' ? r.elapsedMs : null, m3: r.m3_args_validated?.ok === true, m5: r.m5_permission?.decision ?? null, m4: r.m4_executed === true, m6ok: r.m6_tool_result?.ok === true, code: r.m6_tool_result?.code ?? null })),
        error: run.error,
      },
    })
    // R9 Architect/Editor: plan của phase architect (nếu bật) là bằng chứng
    // durable — replay/inspect đọc được "editor đã đi theo kế hoạch nào".
    if (typeof run.architectPlan === 'string' && run.architectPlan.trim() !== '') {
      task.architect = { model: run.architectModel ?? null, plan: run.architectPlan, at: new Date().toISOString() }
      this.ev('axio.task.architect.plan', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { model: task.architect.model, plan: run.architectPlan },
      })
    }
    this.store.upsertTask(task)
    if (run.ok !== true) {
      if (run.stoppedBy === 'cancelled') {
        // G1.4: operator cancel qua command plane tới đúng loop owner — quyết
        // định terminal của operator (đối xứng supervisedStop của DSH worker):
        // blocked, KHÔNG tự retry. Usage đã chạy vẫn được fold thật ở trên.
        this.setTask(task, 'blocked', 'cancelled by operator: loop stopped at the next boundary; task will not be retried automatically')
        this.finishTask(task)
        return false
      }
      if (run.stoppedBy === 'budget') {
        const tokenBudget = task.budget?.tokenBudget ?? null
        const tokensUnknown = typeof run.usedTokens !== 'number'
        task.budget = {
          ...(task.budget ?? {}),
          tokenBudget,
          usedTokens: tokensUnknown ? null : run.usedTokens,
          tokensUnknown,
          enforced: 'budget-exhausted',
        }
        this.ev('axio.task.budget.blocked', {
          goalId: task.goalId,
          taskId: task.taskId,
          payload: {
            tokenBudget,
            usedTokens: task.budget.usedTokens,
            tokensUnknown,
            enforced: 'budget-exhausted',
            stage: 'runtime-mid-run',
          },
        })
        this.store.upsertTask(task)
      }
      this.setTask(task, 'blocked', run.stoppedBy === 'budget'
        ? `token budget ${task.budget?.tokenBudget ?? '?'}: loop stopped BEFORE an over-budget call (usedTokens=${run.usedTokens})`
        : `dispatcher loop stopped (${run.stoppedBy}): ${String(run.error ?? 'unknown').slice(0, 160)}`)
      this.finishTask(task)
      return false
    }
    return true
  }

  /**
   * Pha 2 axio-core: dispatch task tới executor opt-in 'axio-core' (adapter 1 chiều).
   * orchestrated: chạy trong worktree của task, heartbeat R5 lease do adapter bơm (1 timer,
   * dọn trong finally); direct (task.spec.axioMode === 'direct'): shared dshWork, không worktree.
   * ok ⇒ verifying cùng đường với dispatcher; fail-closed ⇒ worktree quarantine giữ nguyên
   * để điều tra + task blocked (không tự retry).
   */
  async dispatchAxioCore(task) {
    const adapter = this.axioCore
    if (!adapter || adapter.available !== true) {
      this.releaseTaskWorkspace(task, 'axio-core-unavailable')
      this.setTask(task, 'blocked', 'axio-core selected but no real provider/model is configured (missing NIM key) — no faux fallback')
      this.finishTask(task)
      return
    }
    if (this.stopped) return
    const mode = task.spec?.axioMode === 'direct' ? 'direct' : 'orchestrated'
    const workDir = this.taskDir(task)
    if (!this.#prepareWorkspaceExecution(task, {
      workDir,
      policy: this.taskPolicy(task),
      inventoryBlockedMessage: 'workspace inventory incomplete; no axio-core loop launched',
    })) {
      return
    }
    this.ev('axio.task.dispatched', { goalId: task.goalId, taskId: task.taskId, payload: { executor: AXIO_CORE_EXECUTOR_ID, attempt: task.attempts, mode, model: adapter.modelIdentity?.model ?? null } })
    this.store.upsertTask(task)
    if (task.loopOwner?.open === true) {
      this.setTask(task, 'blocked', `loop owner ${task.loopOwner.runId} (attempt ${task.loopOwner.attemptId}) is still open — not dispatching a parallel loop`)
      this.finishTask(task)
      return
    }
    const runId = newRunId()
    const attemptId = task.attempts
    task.loopOwner = { runId, attemptId, executorId: AXIO_CORE_EXECUTOR_ID, owner: 'axio-core/runLoop', open: true, openedAt: new Date().toISOString() }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    this.store.upsertTask(task)
    const endLoop = this.#trackLoopRun(task)
    let finished = false
    try { finished = await this.#runAxioCoreLoop(task, { adapter, runId, attemptId, workDir, mode }) } finally { endLoop() }
    if (!finished) return
    this.setTask(task, 'verifying', 'axio-core loop finished')
    await this.ackWritesFromDisk(task, 'axio-core-exit')
    await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts}`))
    this.store.upsertTask(task)
    await this.verifyTask(task)
  }

  /** Run one axio-core loop and settle its outcome; true when the task can go on to verification. */
  async #runAxioCoreLoop(task, { adapter, runId, attemptId, workDir, mode }) {
    let run
    try {
      run = await adapter.execute(task, { runId, cwd: workDir, mode, prompt: externalWorkerPrompt(task) })
    } catch (error) {
      task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: 'executor-error' }
      this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
      this.setTask(task, 'interrupted', `axio-core executor error: ${String(error).slice(0, 160)}`)
      this.store.upsertTask(task)
      return false
    }
    if (this.stopped) return false
    this.settleAttempt(task, task.dispatchRecord?.dispatchId, { stoppedBy: run.stoppedBy })
    task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: run.stoppedBy }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    task.dispatcher = {
      runId,
      attemptId,
      stoppedBy: run.stoppedBy,
      usedTokens: typeof run.stats?.tokensUsed === 'number' ? run.stats.tokensUsed : null,
      turns: run.stats?.llmCalls ?? 0,
      toolCalls: null,
      model: adapter.modelIdentity?.model ?? null,
      error: run.error ?? null,
      axioCore: run.stats ? { llmCalls: run.stats.llmCalls, skippedLlmCalls: run.stats.skippedLlmCalls, planHits: run.stats.planHits, planWakes: run.stats.planWakes, costUsd: run.stats.costUsd, elapsedMs: run.elapsedMs, mode: run.mode, planId: run.planId } : null,
    }
    if (typeof run.stats?.tokensUsed === 'number' && run.stats.tokensUsed > 0) {
      this.ev('axio.task.budget.used', { goalId: task.goalId, taskId: task.taskId, payload: { usedTokens: run.stats.tokensUsed, tokensUnknown: false, stoppedBy: run.stoppedBy } })
      task.budget = { ...(task.budget ?? {}), usedTokens: run.stats.tokensUsed, tokensUnknown: false }
    }
    this.ev('axio.dispatcher.run', { goalId: task.goalId, taskId: task.taskId, payload: { executor: AXIO_CORE_EXECUTOR_ID, ...task.dispatcher } })
    this.store.upsertTask(task)
    if (run.ok !== true) {
      if (run.stoppedBy === 'cancelled') {
        this.setTask(task, 'blocked', 'cancelled by operator: axio-core loop stopped; task will not be retried automatically')
        this.finishTask(task)
        return false
      }
      // fail-closed: worktree giữ nguyên (quarantine) để điều tra; task blocked, không tự retry.
      if (mode === 'orchestrated') this.quarantineWorkspace(task, `axio-core ${run.stoppedBy}`)
      this.setTask(task, 'blocked', `axio-core loop stopped (${run.stoppedBy}): ${String(run.error ?? run.stoppedBy).slice(0, 160)}`)
      this.finishTask(task)
      return false
    }
    return true
  }

  /**
   * Model for the next CLI run. A model that is cooling down gives way to the first allowed one that is
   * not. When all of them are, the task's own model is still asked, because its quota may be back early.
   */
  #chooseByoaModel(task, adapter) {
    const primary = task.spec?.model ?? adapter.defaultModel ?? null
    const wanted = task.modelFallback?.current ?? primary
    const cooling = (model) => isCoolingDown(this.store.state.modelCooldowns, task.executor, model)
    if (adapter.supportsModel === false || !cooling(wanted)) return wanted
    const next = [primary, ...fallbackModelsFor(task.executor, this.env, task.spec?.fallbackModels)]
      .find((model) => typeof model === 'string' && model && adapter.allowsModel?.(model) !== false && !cooling(model))
    if (!next) return wanted
    this.#switchByoaModel(task, { from: wanted, to: next, reason: 'the model is cooling down after an earlier refusal', tried: task.modelFallback?.tried ?? [] })
    return next
  }

  #switchByoaModel(task, { from, to, reason, tried }) {
    task.modelFallback = { current: to, tried }
    this.ev('axio.task.model.fallback', { goalId: task.goalId, taskId: task.taskId, payload: { from, to, reason, tried } })
    this.store.upsertTask(task)
  }

  /** P3: dispatch a task to an external BYOA CLI adapter registered in `this.executors`. */
  dispatchByoa(task) {
    const adapter = this.executors?.get(task.executor) ?? null
    if (!adapter) {
      this.releaseTaskWorkspace(task, 'byoa-adapter-missing')
      this.setTask(task, 'blocked', `BYOA adapter not registered: ${String(task.executor)}`)
      this.finishTask(task)
      return
    }
    const workDir = this.taskDir(task)
    const taskPolicy = this.taskPolicy(task)
    if (!this.#prepareWorkspaceExecution(task, {
      workDir,
      policy: taskPolicy,
      inventoryBlockedMessage: 'workspace inventory incomplete; no BYOA worker launched',
    })) {
      return
    }
    if (task.loopOwner?.open === true) {
      this.setTask(task, 'blocked', `loop owner ${task.loopOwner.runId} (attempt ${task.loopOwner.attemptId}) is still open — not dispatching a parallel loop`)
      this.finishTask(task)
      return
    }

    const prompt = externalWorkerPrompt(task)
    const runId = newRunId()
    const attemptId = task.attempts
    const model = this.#chooseByoaModel(task, adapter)
    const runMeta = {
      usedTokens: null,
      eventsCount: 0,
      model,
      lastError: null,
    }
    let handle
    try {
      task.spawnIntent = { attempt: attemptId }
      task.workerExited = false
      this.ev('axio.task.spawn.intent', { goalId: task.goalId, taskId: task.taskId, payload: { attempt: attemptId, executor: task.executor } })
      handle = adapter.start({
        cwd: workDir,
        prompt,
        model,
        budget: task.budget,
        env: task.spec?.env,
        timeoutMs: this.byoaTimeoutMs,
        onEvent: (ev) => {
          runMeta.eventsCount += 1
          if (ev?.type === 'usage') {
            const total = Number.isFinite(ev.totalTokens)
              ? ev.totalTokens
              : (Number.isFinite(ev.inputTokens) && Number.isFinite(ev.outputTokens) ? ev.inputTokens + ev.outputTokens : null)
            if (total !== null) runMeta.usedTokens = (runMeta.usedTokens ?? 0) + total
          }
          // An unreadable output line is the adapter's problem, not why the agent failed.
          if ((ev?.type === 'error' && ev.code !== 'PARSE_ERROR') || ev?.type === 'retry') runMeta.lastError = ev.message
          if (typeof ev?.model === 'string' && ev.model.trim() !== '') {
            runMeta.model = ev.model
          }
          this.ev('axio.task.byoa.event', {
            goalId: task.goalId,
            taskId: task.taskId,
            payload: { executor: task.executor, attempt: attemptId, runId, event: ev },
          })
        },
      })
    } catch (error) {
      const code = error?.code ?? 'BYOA_SPAWN_ERROR'
      const message = String(error?.message ?? error).slice(0, 300)
      this.releaseTaskWorkspace(task, 'byoa-spawn-error')
      this.setTask(task, 'blocked', `${code}: ${message}`)
      this.finishTask(task)
      return
    }

    this.activeByoaHandles.set(task.taskId, { handle, attemptId, runId })
    task.byoa = {
      ...(task.byoa ?? {}),
      executor: task.executor,
      attempt: attemptId,
      runId,
      pid: handle.pid ?? null,
      cwd: workDir,
      model: runMeta.model,
      exitCode: null,
      cancelled: false,
    }
    task.loopOwner = {
      runId,
      attemptId,
      executorId: task.executor,
      owner: `${task.executor}/CliAgentAdapter`,
      open: true,
      openedAt: new Date().toISOString(),
    }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    this.ev('axio.task.dispatched', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { executor: task.executor, model, pid: handle.pid ?? null, attempt: attemptId, runId, cwd: workDir },
    })
    this.store.upsertTask(task)

    void this.track(
      Promise.resolve(handle.exitPromise).then((exit) => this.onByoaExit(task, attemptId, exit, runMeta)),
    ).catch((error) => {
      this.log(`BYOA settlement failed for ${task.taskId}: ${String(error)}`)
      if (['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(task.status)) {
        this.setTask(task, 'blocked', `BYOA settlement failed: ${String(error?.message ?? error).slice(0, 160)}`)
        this.finishTask(task)
      }
    })
  }

  /** Settle a BYOA CLI run after exit or cancellation, handing valid exits to verifyTask(). */
  async onByoaExit(task, launchedAttempt, exit, runMeta = {}) {
    const active = this.activeByoaHandles.get(task.taskId)
    if (active?.attemptId === launchedAttempt) {
      this.activeByoaHandles.delete(task.taskId)
    }
    if (this.stopped || task.status !== 'running' || task.attempts !== launchedAttempt) return
    task.workerExited = true
    const cancelled = exit?.cancelled === true || task.supervisedStop === true
    const timedOut = !cancelled && exit?.timedOut === true
    const stoppedBy = cancelled ? 'cancelled' : timedOut ? 'timeout' : exit?.modelRefused === true ? 'model-refused' : exit?.ok === true ? 'final' : `byoa-exit-${exit?.code ?? 'null'}`
    if (task.loopOwner?.open === true) {
      task.loopOwner = {
        ...task.loopOwner,
        open: false,
        closedAt: new Date().toISOString(),
        stoppedBy,
        exitCode: exit?.code ?? null,
        signal: exit?.signal ?? null,
      }
      this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    }
    this.settleAttempt(task, task.dispatchRecord?.dispatchId, { stoppedBy })
    task.byoa = {
      ...(task.byoa ?? {}),
      exitCode: exit?.code ?? null,
      signal: exit?.signal ?? null,
      cancelled,
      ok: exit?.ok === true,
      model: runMeta.model ?? task.byoa?.model ?? null,
      usedTokens: runMeta.usedTokens ?? null,
      eventsCount: runMeta.eventsCount ?? 0,
      error: exit?.error ?? null,
      reportedError: briefCliError(runMeta.lastError ?? exit?.error),
    }
    if (typeof runMeta.usedTokens === 'number' && runMeta.usedTokens > 0) {
      task.budget = { ...(task.budget ?? {}), usedTokens: runMeta.usedTokens, tokensUnknown: false }
      this.ev('axio.task.budget.used', {
        goalId: task.goalId,
        taskId: task.taskId,
        payload: { usedTokens: runMeta.usedTokens, tokensUnknown: false, stoppedBy },
      })
    }
    this.store.upsertTask(task)

    if (cancelled) {
      this.setTask(task, 'blocked', 'cancelled by operator: BYOA adapter stopped; task will not be retried automatically')
      this.finishTask(task)
      return
    }
    if (timedOut) {
      // Retrying would hold a worker slot for another full limit; the operator decides.
      this.setTask(task, 'blocked', `${task.executor} exceeded the ${Math.round(this.byoaTimeoutMs / 1000)}s timeout and was stopped; no automatic retry (change the limit with AXIO_BYOA_TIMEOUT_MS)`)
      this.finishTask(task)
      return
    }
    if (exit?.modelRefused === true) {
      const adapter = this.executors?.get(task.executor) ?? null
      const refusedModel = task.byoa?.model ?? runMeta.model ?? task.spec?.model ?? adapter?.defaultModel ?? null
      const tried = [...new Set([...(task.modelFallback?.tried ?? []), ...(typeof refusedModel === 'string' && refusedModel ? [refusedModel] : [])])]
      const { code = null, retryAt = null } = exit.refusal ?? {}
      if (typeof refusedModel === 'string' && refusedModel) {
        this.ev('axio.model.cooldown', {
          goalId: task.goalId,
          taskId: task.taskId,
          payload: { ...cooldownFor({ agentId: task.executor, model: refusedModel, code, retryAt }), model: refusedModel, code },
        })
      }
      const next = adapter?.supportsModel === false ? null : fallbackModelsFor(task.executor, this.env, task.spec?.fallbackModels)
        .find((candidate) => !tried.includes(candidate) && adapter?.allowsModel?.(candidate) !== false && !isCoolingDown(this.store.state.modelCooldowns, task.executor, candidate))
      if (next) {
        this.#switchByoaModel(task, { from: refusedModel, to: next, reason: task.byoa.reportedError ?? 'model refused', tried })
        this.dispatchByoa(task)
        return
      }
      const resets = Number.isFinite(retryAt) ? ` (the provider says to try again at ${new Date(retryAt).toISOString()})` : ''
      this.setTask(task, 'blocked', `${task.executor} was refused by its model${resets}: ${task.byoa.reportedError}; no automatic retry (choose another model or wait for the quota)`)
      this.finishTask(task)
      return
    }
    if (exit?.ok === true) {
      this.setTask(task, 'verifying', `${task.executor} exit 0`)
      await this.ackWritesFromDisk(task, 'byoa-exit')
      await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts}`))
      this.store.upsertTask(task)
      if (this.#gateSiblingConflict(task)) return
      await this.verifyTask(task)
      return
    }
    const cause = `${task.executor} exit code=${exit?.code ?? 'null'}${task.byoa.reportedError ? `: ${task.byoa.reportedError}` : ''}`
    await this.reconcileByoa(task, cause)
  }

  /** Cancel an accepted or running BYOA/DSH/dispatcher task through the engine. */
  async cancelTask(taskId, { reason = 'cancelled by operator' } = {}) {
    const task = this.#requireTask(taskId)
    if (task.status === 'cancelled') return { ok: true, taskId: task.taskId, status: 'cancelled', alreadyCancelled: true }
    if (task.status === 'accepted') {
      this.setTask(task, 'cancelled', reason)
      this.finishTask(task)
      return { ok: true, taskId: task.taskId, status: task.status }
    }
    if (task.status === 'running') {
      const entry = this.activeByoaHandles.get(task.taskId)
      if (entry?.handle?.cancel) {
        task.supervisedStop = true
        this.store.upsertTask(task)
        const exit = await entry.handle.cancel()
        return { ok: true, taskId: task.taskId, status: task.status, cancelled: exit?.cancelled === true, exitCode: exit?.code ?? null, signal: exit?.signal ?? null }
      }
      if (task.executor === 'axio-dispatcher' && typeof this.dispatcher?.requestCancel === 'function') {
        const ack = this.dispatcher.requestCancel(task.taskId)
        return { ok: ack?.requested === true, taskId: task.taskId, ...ack }
      }
    }
    return { ok: false, taskId: task.taskId, status: task.status, reason: `task ${task.taskId} cannot be cancelled in state ${task.status}` }
  }

  /** Exit của worker B (được gọi từ exitPromise) — xác định verifying/interrupted. */
  async onDshExit(task, exit) {
    if (!['running'].includes(task.status)) return // đã recovery xử lý
    task.workerExited = true
    // G1.3 (native → canonical): parse headless output TRƯỚC khi ghi event để
    // sessionId/final summary của phiên DSH vào canonical journal (correlation
    // list có `sessionId`; rebuild giữ được bằng chứng native). Read the evidence
    // file line by line when present; keep the tail fallback for direct callers.
    let native = null
    if (typeof exit?.outPath === 'string' && exit.outPath) {
      try { native = await readHeadlessOutput(exit.outPath) } catch { native = null }
    }
    if (native === null) native = summarizeHeadlessText(exit?.stdoutTail)
    const usage = native.usage
    const timedOut = exit?.timedOut === true
    const timeoutMs = Number.isFinite(Number(exit?.timeoutMs)) && Number(exit.timeoutMs) > 0 ? Number(exit.timeoutMs) : this.dshTimeoutMs
    task.dsh.exitCode = exit.code
    task.dsh.signal = exit.signal ?? null
    task.dsh.final = native
    this.ev('axio.task.worker.exit', {
      goalId: task.goalId, taskId: task.taskId,
      payload: {
        attempt: task.attempts, code: exit.code, signal: exit.signal ?? null,
        timedOut,
        sessionId: native.sessionId ?? null,
        finalText: typeof native.finalText === 'string' && native.finalText.length > 0 ? native.finalText.slice(0, 500) : null,
        reason: timedOut ? `timeout after ${timeoutMs} ms` : (native.reason ?? null),
        toolCalls: native.toolCalls ?? null,
        usage: usage?.known === true ? usage : null,
      },
    })
    // G1.3: đóng trace loop ownership của attempt này — stoppedBy phản ánh đúng
    // nguyên nhân (final / timeout / cancelled bởi supervised stop / crash). Không đóng khi
    // task đã rơi ra khỏi running (recovery đã xử lý) — trace giữ nguyên như lúc đó.
    const loopStoppedBy = timedOut ? 'timeout' : exit.code === 0 && !exit.killed ? 'final' : task.supervisedStop === true ? 'cancelled' : `worker-exit-${exit.code ?? 'null'}`
    if (task.loopOwner?.open === true) {
      task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: loopStoppedBy, exitCode: exit.code ?? null, signal: exit.signal ?? null, sessionId: native.sessionId ?? null }
      this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    }
    // R3: nghiệm thu dispatch của attempt dsh tại cửa duy nhất (exit 0 = settle;
    // crash/killed vẫn settle với outcome tương ứng để ledger đóng nhất quán).
    this.settleAttempt(task, task.dispatchRecord?.dispatchId, { stoppedBy: loopStoppedBy })
    // Usage từ stream headless (cộng mọi bước) vào cùng trường budget/event mà
    // dispatcher dùng — UI và budget đọc được. Thiếu usage ⇒ giữ UNKNOWN, không bịa.
    if (usage?.known === true && typeof usage.totalTokens === 'number') {
      task.budget = { ...(task.budget ?? {}), usedTokens: usage.totalTokens, tokensUnknown: false }
      this.ev('axio.task.budget.used', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { usedTokens: usage.totalTokens, tokensUnknown: false, stoppedBy: loopStoppedBy },
      })
    }
    if (timedOut) {
      this.store.upsertTask(task)
      this.setTask(task, 'blocked', `dsh-agent-loop exceeded the ${timeoutMs} ms timeout and was stopped; no automatic retry (change the limit with AXIO_DSH_TIMEOUT_MS)`)
      this.finishTask(task)
      return
    }
    if (exit.code === 0 && !exit.killed) {
      // Xong bình thường — ack journal theo đĩa rồi sang verifying.
      this.setTask(task, 'verifying', 'worker exit 0')
      await this.ackWritesFromDisk(task, 'worker-exit')
      await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts}`))
      this.store.upsertTask(task)
      await this.verifyTask(task)
    } else if (task.supervisedStop === true) {
      // An operator stopped this worker through the command plane. That is a
      // deliberate terminal decision, not a crash: retrying would restart work
      // the operator just stopped and burn a retry for it.
      this.setTask(task, 'interrupted', `worker stopped by supervisor (signal=${exit.signal ?? null})`)
      this.store.upsertTask(task)
      this.setTask(task, 'blocked', 'stopped by supervisor: task will not be retried automatically')
      this.finishTask(task)
    } else {
      this.setTask(task, 'interrupted', `worker exit code=${exit.code} killed=${exit.killed} signal=${exit.signal ?? null}`)
      this.store.upsertTask(task)
      // GATE 2 (RECOVERY §1 đầy đủ): crash CÓ KIỂM SOÁT khi bridge còn sống ⇒
      // chạy 7 bước recovery NGAY (bước 2 kiểm đĩa → resume an toàn) — không để
      // task treo ở interrupted chờ restart (gap lộ ở runtime R3, đã vá ở ranh giới).
      // GATE 2.1: await để caller (exitPromise handler/test) thấy trạng thái terminal.
      await this.reconcileDsh(task, `worker exit code=${exit.code} killed=${exit.killed} (bridge still alive)`)
    }
  }

  /**
   * RECONCILE (Q3) — với task B running mà worker chết (crash có kiểm soát):
   * đọc journal + đĩa, quyết ack/retry/fail-closed, KHÔNG double-write.
   */
  async reconcileDsh(task, cause) {
    // R4: retry đi qua dispatchTask — mở dispatch_id MỚI (attempt+1) trên
    // ledger thay vì tái sử dụng dispatch đã settled (tránh double-settle).
    return await this.#reconcileDiskEffects(task, cause, () => this.dispatchTask(task))
  }

  /** Reconcile an interrupted/failed dispatcher run using the same disk-evidence contract. */
  async reconcileDispatcher(task, cause) {
    return await this.#reconcileDiskEffects(task, cause, () => this.dispatchTask(task))
  }

  /** Reconcile an interrupted/failed BYOA CLI run using the same disk-evidence contract. */
  async reconcileByoa(task, cause) {
    return await this.#reconcileDiskEffects(task, cause, () => this.dispatchTask(task))
  }

  async #reconcileDiskEffects(task, cause, onRetry) {
    // Phát hiện crash luôn ghi interrupted trước (không nhảy cóc — RECOVERY bước 1).
    if (task.status === 'running') this.setTask(task, 'interrupted', cause)
    this.setTask(task, 'recovering', cause)
    const workDir = this.taskDir(task)
    const observation = reviewWorkspace(task.workspaceBefore, inventoryWorkspace(workDir), task.spec?.writes ?? [])
    if (!observation.complete || observation.outOfScope.length) {
      if (this.#taskMode(task) === 'worktree') {
        this.quarantineWorkspace(task, 'original workspace inventory missing or undeclared changes detected')
      }
      this.setTask(task, 'blocked', `original workspace inventory missing or undeclared changes detected; no automatic retry. Previous error: ${cause}`)
      this.finishTask(task)
      return
    }
    let anyAmbiguous = false
    for (const w of task.sideEffects) {
      if (w.acknowledgedAt) continue
      const found = inspectWrite({ path: w.path, expectedSha256: w.expectedSha256 }, workDir)
      if (found.state === 'written') {
        // WRITE ĐÃ XẢY RA NHƯNG CHƯA GHI ACKNOWLEDGMENT — reconcile acknowledgment
        // từ trạng thái đĩa (hash khớp), KHÔNG ghi lại.
        w.acknowledgedAt = new Date().toISOString()
        w.reconciledFrom = cause
        this.ev('axio.task.reconciled', {
          goalId: task.goalId, taskId: task.taskId,
          payload: { writeId: w.writeId, path: w.path, state: 'written', hash: found.hash, reconciledFrom: cause, doubleWrite: false },
        })
      } else if (found.state === 'absent') {
        this.ev('axio.task.reconciled', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, state: 'absent' } })
      } else {
        anyAmbiguous = true
        this.ev('axio.task.reconciled', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, state: 'ambiguous', reason: found.reason ?? null } })
      }
    }
    this.store.upsertTask(task)

    // FAIL-CLOSED: không chứng minh được write có xảy ra (hash lệch / file đọc lỗi).
    if (anyAmbiguous) {
      this.setTask(task, 'blocked', `write could not be proven (ambiguous) — fail-closed, manual inspection required, NO automatic retry. Previous error: ${cause}`)
      this.finishTask(task)
      return
    }
    const allAcked = task.sideEffects.every((w) => w.acknowledgedAt)
    if (allAcked) {
      // Side-effect đã đủ → KHÔNG chạy lại worker (không double-write) → verify.
      // (GATE 2.1: verifyTask ASYNC — await để caller thấy verdict chốt, không treo verifying.)
      this.setTask(task, 'verifying', 'reconcile: side effects already on disk — resuming with verify, not re-running the worker')
      await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts}`))
      await this.verifyTask(task)
      return
    }
    // Chưa write → retry CÓ GIỚI HẠN + tôn trọng budget (attempts ≤ maxAttempts).
    if (task.attempts < task.maxAttempts) {
      this.log(`recovery retry ${task.taskId} attempt ${(task.attempts ?? 0) + 1}/${task.maxAttempts}`)
      await onRetry()
    } else {
      this.setTask(task, 'blocked', `retry limit reached (${task.attempts}/${task.maxAttempts}) — escalating, no further retries. Last error: ${cause}`)
      this.finishTask(task)
    }
  }

  /** Close the loop a dead bridge process left open; only valid once its worker is proven gone. */
  #closeDeadLoop(task) {
    if (task.loopOwner?.open !== true) return
    task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: 'bridge-restart' }
    this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    this.store.upsertTask(task)
  }

  /** Keep all queued workspace consumers stopped until the uncertain writer is resolved. */
  quarantine(task, reason = null) {
    if (this.#taskMode(task) === 'worktree') {
      this.quarantineWorkspace(task, 'unsettled worker attempt')
      this.setTask(task, 'blocked', reason ?? 'worker outcome or ownership unknown; task worktree quarantined')
      this.finishTask(task)
      return
    }
    this.store.state.workspaceQuarantined = true
    this.ev('axio.workspace.quarantined', { goalId: task.goalId, taskId: task.taskId, payload: { reason: 'unsettled worker attempt', attempt: task.spawnIntent?.attempt ?? null } })
    this.setTask(task, 'blocked', reason ?? 'worker outcome or ownership unknown; workspace quarantined')
    this.finishTask(task)
  }

  workerUnsettled(task) {
    if (this.executors?.has(task.executor)) {
      return Boolean(
        this.activeByoaHandles.has(task.taskId)
        || (task.spawnIntent && (!task.byoa || task.spawnIntent.attempt !== task.byoa.attempt || task.workerExited !== true)),
      )
    }
    return Boolean((task.dsh?.pid && this.dsh?.isAlive?.(task.dsh.pid)) || (task.spawnIntent && (!task.dsh?.pid || task.spawnIntent.attempt !== task.dsh.attempt)))
  }

  /** Start a bounded discussion between registered CLI participants. */
  startDiscuss(params = {}) {
    return this.discuss.start(params)
  }

  /** Append one participant turn; the active turn fence rejects stale writers. */
  appendDiscussTurn(params = {}) {
    return this.discuss.appendTurn(params)
  }

  /** Stop a running discussion and cancel its current participant process. */
  async stopDiscuss(params = {}) {
    return await this.discuss.stop(params)
  }

  /** Approve the minutes of a closed discussion; never creates a goal. */
  approveDiscuss(params = {}) {
    return this.discuss.approve(params)
  }

  /** Drain every owned asynchronous operation before releasing writer ownership. */
  track(operation) {
    const tracked = Promise.resolve(operation)
    this.operations.add(tracked)
    void tracked.then(() => this.operations.delete(tracked), () => this.operations.delete(tracked))
    return tracked
  }

  /**
   * Resume verification without repeating writes; unknown live worker ownership blocks redispatch.
   * Recovery can include a whole worker run, so tasks with a worktree of their own recover side by
   * side. Tasks that share the project directory still go one at a time.
   */
  async recoverOnBoot() {
    this.discuss?.recover?.()
    const tasks = [...this.store.state.tasks]
    const isolated = (task) => this.#taskMode(task) === 'worktree' && Boolean(task.workspace?.dir)
    const inOrder = async () => {
      for (const task of tasks) if (!isolated(task)) await this.#recoverTask(task)
    }
    await Promise.all([inOrder(), ...tasks.filter(isolated).map((task) => this.#recoverTask(task))])
    this.reconcileOrphanedWorktrees()
    this.scheduleReady()
  }

  async #recoverTask(task) {
    if (task.status === 'verifying') {
      if (this.workerUnsettled(task)) { this.quarantine(task); return }
      if (task.executor === 'dsh-agent-loop' || task.executor === 'axio-dispatcher' || this.executors?.has(task.executor)) await this.verifyTask(task)
      else { this.setTask(task, 'blocked', 'unsupported executor verification interrupted'); this.finishTask(task) }
    } else if (['running', 'recovering', 'interrupted'].includes(task.status) && task.executor === 'dsh-agent-loop') {
      const live = task.dsh?.pid && this.dsh.isAlive(task.dsh.pid)
      if (live || (task.spawnIntent && (!task.dsh?.pid || task.dsh.attempt !== task.spawnIntent.attempt))) {
        this.quarantine(task)
      } else await this.reconcileDsh(task, 'boot: worker no longer alive; inspect recorded inventory and effects')
    } else if (['running', 'recovering', 'interrupted'].includes(task.status) && task.executor === 'axio-dispatcher') {
      this.#closeDeadLoop(task)
      await this.reconcileDispatcher(task, 'boot: dispatcher in-process loop terminated; inspect recorded inventory and effects')
    } else if (['running', 'recovering', 'interrupted'].includes(task.status) && this.executors?.has(task.executor)) {
      if (task.spawnIntent && task.spawnIntent.attempt !== task.byoa?.attempt) { this.quarantine(task); return }
      if (task.loopOwner?.open === true && isProcessAlive(task.byoa?.pid)) {
        this.quarantine(task, `${task.executor} from a previous bridge session may still be running (pid ${task.byoa.pid}); not re-running to avoid two writers`)
        return
      }
      this.#closeDeadLoop(task)
      await this.reconcileByoa(task, `boot: ${task.executor} stopped with the previous bridge session`)
    } else if (['running', 'recovering', 'interrupted'].includes(task.status) && task.executor === AXIO_CORE_EXECUTOR_ID) {
      this.#closeDeadLoop(task)
      this.setTask(task, 'blocked', 'axio-core stopped with the previous bridge session; no automatic retry')
      this.finishTask(task)
    }
  }

  /** Poll mỗi nhịp: task running → liveness check. */
  async tick() {
    if (this.stopped || this.ticking) return
    this.ticking = true
    try {
    this.scheduleReady()
    const tasks = [...this.store.state.tasks]
    for (const task of tasks) {
      if (task.status === 'running' && task.executor === 'dsh-agent-loop') {
        // The owned exit callback records a supervised stop and settles the task.
        if (task.supervisedStop === true) continue
        // Lease/expiry: worker process phải còn sống; lease hết hạn mà pid chết → interrupted.
        const alive = this.isAlive(task.dsh?.pid)
        if (!alive && task.dsh?.pid) {
          // exitPromise có thể chưa resolve (process zombie ngắn) — đợi 1 nhịp
          // qua interrupted: onDshExit sẽ bỏ qua nếu status đã đổi.
          this.setTask(task, 'interrupted', `worker pid ${task.dsh.pid} is gone (no expected exit)`)
          this.store.upsertTask(task)
          await this.reconcileDsh(task, `worker pid ${task.dsh.pid} is gone`)
        }
      }
      // R5: executor in-process (dispatcher/BYOA) không có pid ngoài để kiểm liveness,
      // nên lease của nó được gia hạn bằng heartbeat khi loop owner còn mở — task CÓ
      // heartbeat thì không bao giờ bị reaper thu hồi (cli_run hợp lệ tới cap 300s an toàn).
      const inProcessExecutor = task.executor !== 'dsh-agent-loop'
      if (task.status === 'running' && inProcessExecutor && task.lease?.owner === this.store.state.instanceId && task.loopOwner?.open === true
        // Renew once a third of the TTL is spent. A renewal on every tick filled the journal of a long
        // run with heartbeats, and each one made every open client reload its projection.
        && task.lease.expiresAt - Date.now() <= this.taskLeaseTtlMs * 2 / 3) {
        this.heartbeatTaskLease(task)
      }
      // R5 reaper (MẶC ĐỊNH TẮT — bật bằng AXIO_TASK_LEASE_REAPER=1): task in-process đang
      // running mà lease đã hết hạn KHÔNG có heartbeat gia hạn ⇒ fail-closed: interrupted
      // + quarantine workspace (worktree giữ lại để forensics, không release). Idempotent:
      // chỉ tác động khi status còn running; mọi thay đổi đi qua ev() single-writer nên
      // replay journal cho cùng trạng thái cuối. dsh-agent-loop giữ cơ chế pid liveness ở trên.
      if (this.leaseReaperEnabled && task.status === 'running' && inProcessExecutor && task.lease?.owner === this.store.state.instanceId && task.lease.expiresAt <= Date.now()) {
        this.ev('axio.task.lease.expired', { goalId: task.goalId, taskId: task.taskId, payload: { lease: task.lease, reaper: 'axio-task-lease-reaper' } })
        this.setTask(task, 'interrupted', `task lease expired at ${new Date(task.lease.expiresAt).toISOString()} without a heartbeat (reaper enabled)`)
        this.store.upsertTask(task)
        if (task.workspace?.dir) this.quarantineWorkspace(task, 'lease expired without heartbeat (reaper)')
        this.releaseTaskWorkspace(task, 'lease-expired-no-heartbeat')
      }
    }
    } finally { this.ticking = false }
  }

  /**
   * Verify Task — node chạy THẬT trên artifact (RECOVERY §2.1.2: không nhận claim).
   * checks: file-exists · sha256-equals · contains · html-runtime-smoke; every declared `node:test` file is run too.
   * GATE 2.1 (P1 — JEV-R-005 điều kiện 3): sau verify chạy INDEPENDENT REVIEWER
   * diff-aware (chỉ đọc bằng chứng đĩa — diff thật + verify evidence; KHÔNG đọc
   * claim worker). APPROVED ⇒ done; REJECT ⇒ chặn goal DONE + repair CÓ GIỚI HẠN
   * (spec.maxReviewerRepairs, mặc định 1) — hết ngân sách ⇒ failed (fail-closed).
   */
  async verifyTask(task) {
    // R7: re-entry guard đọc claim durable (axio.task.verify.started) thay vì Set
    // in-proc — started sau bootSeq của process này = verify đang bay (409 fail-
    // closed); started từ process cũ = stale, recovery được phép chạy lại node.
    const inFlight = task.verifyInFlight ?? null
    if (this.stopped || this.workerUnsettled(task) || (inFlight && inFlight.seq > this.bootSeq)) {
      const error = new Error('worker is live, unsettled or verification already active'); error.code = 'worker-not-settled'; error.status = 409; throw error
    }
    this.ev('axio.task.verify.started', { goalId: task.goalId, taskId: task.taskId, payload: { attempt: task.attempts ?? null } })
    let verifyCompleted = false
    try {
    this.setTask(task, 'verifying', 'running verify plan (bridge, code)')
    // TEST WINDOW (R1 runtime): giữ verify đầu tiên của process này trong một
    // khoảng chờ để harness kill được host giữa verifying rồi chứng minh boot
    // recovery dùng lại baseline đã ghi. Mặc định 0 — deployment không bao giờ
    // đặt biến này; one-shot, đối xứng với AXIO_FAUX_SLOW_FINISH_MS phía worker.
    const slowVerify = Number(process.env.AXIO_FAUX_SLOW_VERIFY_MS ?? 0)
    if (slowVerify > 0) {
      delete process.env.AXIO_FAUX_SLOW_VERIFY_MS
      await new Promise((resolve) => setTimeout(resolve, slowVerify))
    }
    const workDir = this.taskDir(task)
    const results = []
    let passed = true
    const checkedRuntimePaths = new Set()
    for (const check of task.verify?.checks ?? []) {
      const full = path.isAbsolute(check.path) ? check.path : path.join(workDir, check.path)
      let ok = false
      let detail = null
      if (check.type === 'file-exists') {
        ok = fs.existsSync(full)
        detail = ok ? null : `thiếu ${check.path}`
      } else if (check.type === 'sha256-equals') {
        try {
          const hash = sha256(fs.readFileSync(full))
          ok = hash === check.sha256
          detail = ok ? null : `sha256 lệch (disk ${hash.slice(0, 12)})`
        } catch (error) { detail = String(error) }
      } else if (check.type === 'contains') {
        try {
          const text = fs.readFileSync(full, 'utf8')
          ok = text.includes(check.text)
          detail = ok ? null : `không chứa chuỗi yêu cầu: ${JSON.stringify(String(check.text).replace(/\s+/g, ' ').trim().slice(0, 160))}`
        } catch (error) { detail = String(error) }
      } else if (check.type === 'html-runtime-smoke') {
        checkedRuntimePaths.add(path.resolve(full))
        const rt = await verifyHtmlRuntime({
          workDir,
          htmlPath: check.path,
          enableBrowser: this.env?.AXIO_VERIFY_BROWSER !== '0',
          // 12s default thieu hoi khi full-suite dua Chromium cung luc (do that:
          // "Timed out loading index.html" → verify fail oan → repair them 1 lan).
          timeoutMs: Number(this.env?.AXIO_VERIFY_BROWSER_TIMEOUT_MS ?? 30_000),
        })
        ok = rt.ok
        detail = rt.detail
      } else {
        ok = false
        detail = `check khong ho tro: ${check.type}`
      }
      results.push({ type: check.type, path: check.path, ok, detail })
      if (!ok) passed = false
    }
    for (const w of task.spec?.writes ?? []) {
      if (typeof w?.path !== 'string' || !/\.(html?)$/i.test(w.path)) continue
      const full = path.isAbsolute(w.path) ? path.resolve(w.path) : path.resolve(workDir, w.path)
      if (checkedRuntimePaths.has(full) || !fs.existsSync(full)) continue
      let html = ''
      try { html = fs.readFileSync(full, 'utf8') } catch { continue }
      if (!/<script\b/i.test(html)) continue
      checkedRuntimePaths.add(full)
      const rt = await verifyHtmlRuntime({
        workDir,
        htmlPath: w.path,
        enableBrowser: this.env?.AXIO_VERIFY_BROWSER !== '0',
        timeoutMs: Number(this.env?.AXIO_VERIFY_BROWSER_TIMEOUT_MS ?? 30_000),
      })
      results.push({ type: 'html-runtime-smoke', path: w.path, ok: rt.ok, detail: rt.detail })
      if (!rt.ok) passed = false
    }
    const runVitest = taskVerifyEnabled(task, 'vitest', this.env)
    const runTypes = taskVerifyEnabled(task, 'types', this.env)
    for (const testPath of new Set((task.spec?.writes ?? []).map((w) => w?.path))) {
      if (typeof testPath !== 'string') continue
      const full = path.resolve(workDir, testPath)
      const type = isNodeTestFile(full) ? 'node-test' : runVitest && isVitestFile(full) ? 'vitest' : null
      if (type === null) continue
      const run = type === 'vitest'
        ? await verifyVitest({ workDir, projectDir: this.#projectDirOf(task), testPath, env: task.spec?.env })
        : await verifyNodeTest({ workDir, testPath, env: task.spec?.env })
      results.push({ type, path: testPath, ok: run.ok, detail: run.detail, ...(run.conclusive ? {} : { conclusive: false }) })
      if (!run.ok) passed = false
    }
    if (runTypes) {
      const files = (task.spec?.writes ?? []).map((w) => w?.path).filter((file) => typeof file === 'string')
      const run = await verifyTypes({ workDir, projectDir: this.#projectDirOf(task), files })
      if (run) results.push({ type: 'types', path: 'tsconfig.json', ok: run.ok, detail: run.detail, ...(run.conclusive ? {} : { conclusive: false }) })
      if (run?.ok === false) passed = false
    }
    task.verify.passed = passed
    task.verify.results = results
    task.verify.ranAt = new Date().toISOString()
    task.verify.source = 'bridge-node'
    this.ev('axio.task.verify', { goalId: task.goalId, taskId: task.taskId, payload: { source: 'bridge-node', passed, results } })
    verifyCompleted = true
    // DIFF THẬT (GATE 2 điều kiện 2) capture TRƯỚC review — reviewer chấm trên
    // diff thật, không chấm trên thiếu hụt (fail-closed khi không có diff).
    await this.captureArtifactDiff(task)
    // R7 checkpoint-per-step: node verify hoàn tất — chốt git+journal checkpoint
    // để replay/resume roll-forward từ đây, không re-run node thành công.
    await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts ?? '?'}`))
    if (this.stopped) return

    // INDEPENDENT REVIEWER (G2.1 P1 + P5): deterministic first; when
    // reviewerMode === 'deterministic+llm' and deterministic approves, run layer-2
    // LLM judge fail-closed (errors/timeouts/unparseable/same-model -> rejected).
    const detReview = parseReviewerVerdict(reviewTaskBDiff({ task, spec: task.spec, verify: task.verify, artifact: task.artifact }))
    let review = detReview
    if (this.reviewerMode === 'deterministic+llm' && detReview.verdict === 'approved') {
      const rawLlm = await runLayer2LlmReview({
        task,
        spec: task.spec,
        verify: task.verify,
        artifact: task.artifact,
        llmReviewer: this.llmReviewer,
        env: this.env,
      })
      review = parseReviewerVerdict(rawLlm)
      review.checks = {
        ...review.checks,
        deterministicApproved: true,
        reviewerMode: 'deterministic+llm',
      }
    }
    const maxRepairs = Number.isFinite(task.spec?.maxReviewerRepairs) ? task.spec.maxReviewerRepairs : 1
    // History is derived state owned by the journal fold, which records this
    // review when the event below is appended. Building it here as well would
    // double-count every review.
    task.review = {
      reviewer: review.reviewer,
      verdict: review.verdict,
      blockers: review.blockers,
      checks: review.checks,
      reviewedAt: review.reviewedAt,
      repairs: task.review?.repairs ?? 0,
      maxRepairs,
      history: task.review?.history ?? [],
    }
    this.ev('axio.task.review', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { reviewer: review.reviewer, verdict: review.verdict, blockers: review.blockers, checks: review.checks, repairs: task.review.repairs, maxRepairs },
    })
    // R7 checkpoint-per-step: node review chốt verdict — checkpoint trước khi
    // bước vào merge/release/done để rollback được về đúng trạng thái đã chấm.
    await this.#maybeAutoCheckpoint(task, this.#autoCheckpointMessage(task, `checkpoint after attempt ${task.attempts ?? '?'}`))

    if (passed && review.verdict === 'approved') {
      task.verdict = 'verified'
      // R4: task có gate resolved (conflict đã chốt) — merge worktree branch
      // vào targetBranch trước khi release để hợp nhất diff theo resolution.
      if (task.gate?.status === 'resolved' && task.workspace?.branch && this.#taskMode(task) === 'worktree') {
        try {
          const mergeRes = this.mergeTask(task.taskId, {})
          if (mergeRes?.ok === false) {
            const targetStatus = canTransition(task.status, 'blocked') ? 'blocked' : 'failed'
            this.setTask(task, targetStatus, `gate-resolved merge conflict: ${(mergeRes.conflicts ?? []).join(', ') || mergeRes.code || 'merge failed'}`)
            this.finishTask(task)
            return
          }
        } catch (error) {
          const msg = String(error?.message ?? error)
          this.log(`gate-resolved merge failed: ${msg}`)
          const targetStatus = canTransition(task.status, 'blocked') ? 'blocked' : 'failed'
          this.setTask(task, targetStatus, `gate-resolved merge failed: ${msg.slice(0, 160)}`)
          this.finishTask(task)
          return
        }
      }
      if (!this.shouldRetainWorktree(task)) {
        if (this.store.state.tasks.some((t) => t.goalId === task.goalId && t.dependencies?.includes(task.name))) {
          try { this.#commitPendingWork(task, 'checkpoint for dependent tasks') } catch (error) {
            this.log(`checkpoint for dependents of ${task.taskId} failed: ${String(error?.message ?? error)}`)
          }
        }
        this.releaseTaskWorkspace(task, 'verified')
      }
      this.setTask(task, 'done', 'verify plan PASS (node) + reviewer APPROVED (independent disk evidence)')
      this.finishTask(task)
      return
    }
    // REJECT chặn goal DONE + mở repair CÓ GIỚI HẠN — không repair vô hạn.
    const canRepair = task.artifact?.workspace?.complete === true && task.artifact.workspace.outOfScope.length === 0 && task.review.repairs < maxRepairs && task.attempts < task.maxAttempts
    if (canRepair) {
      task.review.repairs += 1
      const nextAttempt = task.attempts + 1
      this.ev('axio.task.repair', {
        goalId: task.goalId, taskId: task.taskId,
        payload: { cause: review.blockers, repairs: task.review.repairs, maxRepairs, nextAttempt, bounded: true },
      })
      this.store.upsertTask(task)
      this.setTask(task, 'recovering', `reviewer REJECT — bounded repair (${task.review.repairs}/${maxRepairs})`)
      // R4: repair đi qua dispatchTask — mở dispatch_id MỚI (attempt+1) trên
      // ledger; dispatch cũ đã settled không bị settle lần hai.
      void this.track(this.dispatchTask(task)).catch((error) => {
        this.log(`repair dispatch failed for ${task.taskId}: ${String(error)}`)
        if (['accepted', 'running', 'verifying', 'recovering'].includes(task.status)) {
          this.setTask(task, 'blocked', 'repair dispatch failed; inspect evidence before retry')
          this.finishTask(task)
        }
      })
      return
    }
    task.verdict = 'rejected'
    // A CLI can report a model error and still exit 0; then that error is why the work is missing.
    const cliError = this.executors?.has(task.executor) ? task.byoa?.reportedError : null
    this.setTask(task, 'failed', `reviewer REJECT (${review.blockers.map((b) => b.code).join(',') || 'unknown'}) — repair budget exhausted (${task.review.repairs}/${maxRepairs}) or attempt budget exhausted (${task.attempts}/${task.maxAttempts}), fail-closed${cliError ? `. ${task.executor} reported error: ${cliError}` : ''}`)
    this.finishTask(task)
    } catch (error) {
      this.log(`verifyTask failed for ${task.taskId}: ${String(error?.message ?? error)}`)
      if (task.status === 'verifying' || canTransition(task.status, 'blocked')) {
        const targetStatus = canTransition(task.status, 'blocked') ? 'blocked' : 'failed'
        this.setTask(task, targetStatus, `verify failed: ${String(error?.message ?? error).slice(0, 160)}`)
        this.finishTask(task)
      }
      throw error
    } finally {
      // R7: verify chết giữa chừng trong process này (exception/stop trước khi
      // kịp emit axio.task.verify) → xóa claim durable để attempt kế tiếp không
      // bị chặn vĩnh viễn. Đường hoàn tất bình thường clear qua fold của event
      // trạng thái settle (done/failed/blocked/recovering — store.js) — không
      // emit trùng; event axio.task.verify giữa pipeline KHÔNG clear claim.
      if (!verifyCompleted) {
        this.ev('axio.task.verify.abandoned', { goalId: task.goalId, taskId: task.taskId, payload: { reason: 'verify interrupted before completion' } })
      }
    }
  }

  /**
   * Capture diff thật cho side-effect của task B: `git diff --no-index` (đọc-thuần,
   * không mutate workspace). Kết quả vào task.artifact + event axio.task.artifact.diff.
   */
  async captureArtifactDiff(task) {
    const workDir = this.taskDir(task)
    const writes = task.sideEffects ?? []
    const after = inventoryWorkspace(workDir)
    const siblingWrites = this.#taskMode(task) === 'shared'
      ? (this.store.state.tasks ?? [])
          .filter((t) => t.goalId === task.goalId && t.taskId !== task.taskId)
          .flatMap((t) => t.spec?.writes ?? [])
      : []
    const workspace = reviewWorkspace(task.workspaceBefore, after, [...(task.spec?.writes ?? []), ...siblingWrites])
    this.ev('axio.task.workspace.review', { goalId: task.goalId, taskId: task.taskId, payload: workspace })
    if (this.#taskMode(task) === 'worktree' && workspace.complete && workspace.outOfScope.length > 0) {
      this.quarantineWorkspace(task, 'out-of-scope write detected during verification')
    }
    const files = []
    for (const w of writes) {
      const full = path.isAbsolute(w.path) ? w.path : path.join(workDir, w.path)
      let sizeBytes = null
      let diskSha256 = null
      try { diskSha256 = sha256(fs.readFileSync(full)) } catch { /* absent — verify đã ghi FAIL */ }
      try { sizeBytes = fs.statSync(full).size } catch { /* absent — verify đã ghi FAIL */ }
      const diff = sizeBytes == null ? { source: 'absent', text: null, truncated: false, reason: 'file does not exist on disk' } : diffEvidence(await gitDiffForFile(full))
      files.push({ path: w.path, sha256: w.expectedSha256, diskSha256, sizeBytes, diff })
      this.ev('axio.task.artifact.diff', {
        goalId: task.goalId, taskId: task.taskId,
        // GATE 3 (JEV-R-006): diffText đi vào event (cắt 4000 ký tự như state capture)
        // ⇒ Graph Replay dựng lại được NỘI DUNG diff tại mọi seq; event cũ không mang
        // diffText ⇒ UI hiển thị UNKNOWN (không suy diễn).
        payload: { path: w.path, sizeBytes, diffSource: diff.source, diffChars: diff.text?.length ?? 0, truncated: diff.truncated === true, diffText: typeof diff.text === 'string' ? diff.text.slice(0, 4000) : null },
      })
    }
    task.artifact = { source: 'git diff --no-index', capturedAt: new Date().toISOString(), files, workspace }
    this.store.upsertTask(task)
  }

  /** ack journal từ đĩa sau khi worker exit 0 (bình thường). */
  async ackWritesFromDisk(task, cause) {
    const workDir = this.taskDir(task)
    for (const w of task.sideEffects) {
      if (w.acknowledgedAt) continue
      const found = inspectWrite({ path: w.path, expectedSha256: w.expectedSha256 }, workDir)
      if (found.state === 'ambiguous' && w.reconcileState === 'replanned') {
        // R4b: side effect đã replanned theo gate — planned sha cũ không còn là
        // hợp đồng; đĩa khớp newPlannedSha ⇒ ack theo hợp đồng mới, giữ
        // reconcileState='replanned' để reviewer đối chiếu qua replanned event.
        const replanOk = w.replannedNewSha != null && found.hash === w.replannedNewSha
        if (replanOk) {
          w.acknowledgedAt = new Date().toISOString()
          w.reconciledFrom = cause
        } else {
          w.reconcileState = 'ambiguous'
        }
        continue
      }
      if (found.state === 'written') {
        w.acknowledgedAt = new Date().toISOString()
        w.reconciledFrom = cause
        this.ev('axio.task.side_effect.acked', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, hash: found.hash, cause } })
      } else if (found.state === 'absent') {
        // exit 0 nhưng artifact không có ⇒ verify sẽ fail (không im lặng).
        this.ev('axio.task.reconciled', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, state: 'absent', cause } })
      } else {
        // Đĩa không khớp planned sha256 — đánh dấu lên side effect để reviewer
        // fail-closed (P1): verify/diff có thể nhìn ổn, nhưng planned-vs-disk
        // không chứng minh được write nào đã xảy ra theo hợp đồng.
        w.reconcileState = 'ambiguous'
        this.ev('axio.task.reconciled', { goalId: task.goalId, taskId: task.taskId, payload: { writeId: w.writeId, path: w.path, state: 'ambiguous', reason: found.reason ?? null, cause } })
      }
    }
    this.store.upsertTask(task)
  }

  /**
   * Worktree-retained (R1): task terminal KHÔNG thành công (blocked/failed) hoặc
   * bị reviewer REJECT — giữ worktree lại trên đĩa kèm event nhãn để operator
   * debug, dọn bằng POST /worktrees/gc thay vì âm thầm xóa mất bằng chứng.
   */
  #retainWorktreeIfFailed(task) {
    if (!task?.workspace?.dir || task.workspace.status === 'released' || task.workspace.status === 'retained') return
    const failedOrRejected = ['blocked', 'failed'].includes(task.status)
      || task.review?.verdict === 'rejected'
    if (!failedOrRejected) return
    task.workspace.status = 'retained'
    task.workspace.retainedAt = new Date().toISOString()
    this.ev('axio.task.workspace.retained', {
      goalId: task.goalId,
      taskId: task.taskId,
      payload: { dir: task.workspace.dir, branch: task.workspace.branch, reason: task.statusReason ?? task.review?.verdict ?? task.status },
    })
    this.store.upsertTask(task)
  }

  /**
   * Worktree GC (R1): release retained worktree của task đã terminal khi
   * operator xác nhận không cần debug nữa. Idempotent theo allocator.release.
   * R5 GC Guard: goal còn task đang chạy (hoặc gate đang mở) thì KHÔNG thu hồi
   * worktree nào của goal đó — retained có thể là workspace của task được mở
   * lại sau gate resolution; thu hồi lúc này là mất bằng chứng đang sống.
   * @returns {number} số worktree đã dọn.
   */
  gcRetainedWorktrees() {
    const activeGoalIds = new Set(
      (this.store.state.tasks ?? [])
        .filter((t) => ['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(t.status) || t.gate?.status === 'open')
        .map((t) => t.goalId),
    )
    let released = 0
    for (const task of this.store.state.tasks ?? []) {
      if (!task?.workspace || task.workspace.status !== 'retained') continue
      if (activeGoalIds.has(task.goalId)) {
        this.ev('axio.task.workspace.gc_skipped', {
          goalId: task.goalId,
          taskId: task.taskId,
          payload: { dir: task.workspace.dir, reason: 'goal still has active work or an open gate' },
        })
        continue
      }
      this.releaseTaskWorkspace(task, 'gc')
      released++
    }
    return released
  }

  /**
   * R5 GC Guard: số retained worktree đang bị giữ lại vì goal còn work active
   * hoặc gate mở — operator dùng để đối chiếu released + skipped với tổng retained.
   * @returns {number} số worktree bị guard giữ lại.
   */
  countGcSkippedWorktrees() {
    const activeGoalIds = new Set(
      (this.store.state.tasks ?? [])
        .filter((t) => ['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(t.status) || t.gate?.status === 'open')
        .map((t) => t.goalId),
    )
    return (this.store.state.tasks ?? [])
      .filter((t) => t?.workspace?.status === 'retained' && activeGoalIds.has(t.goalId))
      .length
  }

  /**
   * R4 Decision Gate: resolución đầu tiên cho một gate được chấp nhận
   * (first-resolution-wins) và mở lại task để dispatchTask chạy lại với
   * workspace đã dọn conflict; resolution thứ hai vào cùng gate bị từ chối.
   * R4b: operator/resolver cấp KÈM `writes` mới (nội dung hợp nhất theo
   * resolution) qua admission — newPlannedSha tính từ hợp đồng merge mới này
   * (KHÔNG đọc đĩa rồi gán ngược), replanned event đóng dấu thay đổi hợp đồng.
   * @param {object} options - gateId, resolution và writes hợp nhất (tùy chọn).
   * @returns {object} { ok: true } hoặc { ok: false, status, code, error }.
   */
  resolveGate({ gateId, resolution, writes: mergedWrites } = {}) {
    const task = (this.store.state.tasks ?? []).find((t) => t.gate?.gateId === gateId)
    if (!task) return { ok: false, status: 404, code: 'GATE_NOT_FOUND', error: `gate not found: ${gateId}` }
    if (task.gate.status !== 'open') {
      // R5 stale fence: phản hồi kèm currentHeadSeq để caller trễ đối chiếu log
      // và tự phát hiện request của nó đã stale thay vì retry mù.
      return { ok: false, status: 409, code: 'GATE_ALREADY_RESOLVED', currentHeadSeq: this.store.state.eventSeq, error: `gate ${gateId} already resolved with "${task.gate.resolution ?? ''}" (first-resolution-wins)` }
    }
    task.gate.status = 'resolved'
    task.gate.resolution = resolution
    task.gate.resolvedAt = new Date().toISOString()
    this.ev('team/gate', {
      goalId: task.goalId, taskId: task.taskId,
      payload: { version: 1, teamId: task.goalId, gateId, type: task.gate.type, status: 'resolved', resolution },
    })
    // R4: task blocked là terminal — resolution tái tạo task từ ledger: store
    // fold team/gate resolved trả task về 'accepted' (rebuild khớp replay).
    task.status = 'accepted'
    task.statusReason = `gate resolved: ${resolution}`
    task.gate.conflictCleared = true
    // Resolution đi vào prompt worker (spec.description) để redispatch thực
    // hiện đúng hợp nhất đã chốt; task.spec được persist qua upsertTask.
    if (task.spec) {
      task.spec = { ...task.spec, description: `${task.spec.description ?? ''}\n\nTEAM GATE RESOLUTION (bắt buộc thực hiện): ${resolution}` }
    }
    // R4b: hợp đồng side-effect thay đổi theo resolution — phát replanned event
    // (payload tối thiểu Gemini chốt) cho mỗi write trùng path gate bao phủ.
    // Thẩm quyền: chỉ khi gateId resolved này chứa path đó; store.js fold sự
    // kiện để replay tái dựng; reviewer đọc replanned gỡ blocker planned cũ.
    for (const w of task.spec?.writes ?? []) {
      if (!task.gate.paths?.includes(w.path)) continue
      const prev = (task.sideEffects ?? []).find((effect) => effect.path === w.path)
      const supersedesPlannedSha = prev?.expectedSha256 ?? null
      // R4b chốt (a): newPlannedSha KHÓA từ hợp đồng merge mới (spec.writes do
      // operator/resolver cấp qua admission — resolveGate ghi đè content theo
      // resolution TRƯỚC khi tính sha); CẤM đọc đĩa rồi gán ngược làm planned.
      const mergedContent = (mergedWrites ?? []).find((mw) => mw?.path === w.path)
      const plannedContent = mergedContent && typeof mergedContent.content === 'string' ? mergedContent.content : (w.content ?? '')
      const newPlannedSha = sha256(plannedContent)
      const replanPayload = {
        version: 1, teamId: task.goalId, taskId: task.taskId,
        dispatchId: task.dispatchRecord?.dispatchId ?? null, gateId: task.gate.gateId,
        path: w.path, supersedesPlannedSha, newPlannedSha, baseRev: task.dispatchRecord?.baseRev ?? 0,
        mergedContent: plannedContent,
      }
      task.sideEffects = (task.sideEffects ?? []).some((effect) => effect.path === w.path)
        ? task.sideEffects.map((effect) => effect.path === w.path
          ? { ...effect, expectedSha256: newPlannedSha, reconcileState: 'replanned', replannedFrom: task.gate.gateId, replannedDispatchId: task.dispatchRecord?.dispatchId ?? null, replannedSupersedesSha: supersedesPlannedSha, replannedNewSha: newPlannedSha }
          : effect)
        : [...(task.sideEffects ?? []), { writeId: writeIdOf(task, (task.sideEffects ?? []).length), path: w.path, content: plannedContent, expectedSha256: newPlannedSha, acknowledgedAt: null, reconciledFrom: null, reconcileState: 'replanned', replannedFrom: task.gate.gateId, replannedDispatchId: task.dispatchRecord?.dispatchId ?? null, replannedSupersedesSha: supersedesPlannedSha, replannedNewSha: newPlannedSha }]
      task.replannedEvents = [...(task.replannedEvents ?? []), replanPayload]
      // R4c: đồng bộ hợp đồng ghi (spec.writes.content) theo plannedContent —
      // prompt writeContract của attempt kế khớplanned, NIM không tự đoán.
      const specWrite = (task.spec.writes ?? []).find((sw) => sw.path === w.path)
      if (specWrite) specWrite.content = plannedContent
      this.ev('axio.task.side_effect.replanned', {
        goalId: task.goalId, taskId: task.taskId,
        payload: replanPayload,
      })
    }
    this.store.upsertTask(task)
    // Gate conflict chặn TRƯỚC loopOwner close — đóng owner cũ ở đây để
    // redispatch không bị chặn "loop owner chưa đóng".
    if (task.loopOwner?.open === true) {
      task.loopOwner = { ...task.loopOwner, open: false, closedAt: new Date().toISOString(), stoppedBy: 'gate-resolved' }
      this.ev('axio.task.loop.owner', { goalId: task.goalId, taskId: task.taskId, payload: { ...task.loopOwner } })
    }
    this.store.upsertTask(task)
    void this.track(this.dispatchTask(task)).catch((error) => { this.log(`gate redispatch failed: ${String(error)}`) })
    return { ok: true }
  }

  /** Task terminal → ghi verdict hợp nhất goal (một nguồn: goalVerdict). */
  finishTask(task) {
    this.#retainWorktreeIfFailed(task)
    this.scheduleReady()
    const goal = this.store.getGoal(task.goalId)
    if (!goal) return
    const tasks = goal.tasks.map((id) => this.store.getTask(id)).filter(Boolean)
    const verdict = goalVerdict(tasks)
    if (verdict && verdict !== goal.verdict) {
      goal.verdict = verdict
      goal.verdictAt = new Date().toISOString()
      this.store.upsertGoal(goal)
      // VERIFY EVIDENCE trong verdict (GATE 2 mục 8): mỗi task kèm nguồn verify +
      // kết quả + reviewer/blockers + permission — người đọc verdict trả lời được
      // "kết luận này dựa vào bằng chứng nào" mà không phải đi tìm lại.
      this.ev('axio.verdict.issued', {
        goalId: goal.goalId,
        payload: {
          verdict,
          tasks: tasks.map((t) => ({
            taskId: t.taskId, status: t.status, executor: t.executor, verdict: t.verdict,
            verify: { source: t.verify?.source ?? null, passed: t.verify?.passed ?? null },
            reviewer: t.review ?? null,
            review: t.review
              ? { reviewer: t.review.reviewer, verdict: t.review.verdict, blockers: t.review.blockers, repairs: t.review.repairs, maxRepairs: t.review.maxRepairs }
              : null,
            permission: t.permission ? { mode: t.permission.mode, decision: t.permission.decision, sideEffectBlocked: t.permission.sideEffectBlocked === true } : null,
          })),
        },
      })
      // R8 eval per-run: mỗi run chốt một bản eval tổng hợp (thống kê run + bằng
      // chứng repair/gate/dispatch) — phát MỘT LẦN khi verdict lần đầu chốt.
      this.#emitRunEval(goal, tasks, verdict)
    }
  }

  /**
   * R8 eval per-run: tổng hợp số liệu của run (task theo trạng thái, repair,
   * attempt, token đã dùng, gate/dispatch từ journal) thành event
   * `axio.run.eval` durable — replay/rebuild tái lập được mà không đọc state.
   * @param {object} goal
   * @param {Array<object>} tasks
   * @param {string} verdict
   */
  #emitRunEval(goal, tasks, verdict) {
    const goalDispatches = this.store.eventsSince(0, Number.MAX_SAFE_INTEGER).filter((e) => e.type === 'team/dispatch' && e.goalId === goal.goalId)
    const goalGates = this.store.eventsSince(0, Number.MAX_SAFE_INTEGER).filter((e) => e.type === 'team/gate' && e.goalId === goal.goalId)
    const byStatus = {}
    for (const t of tasks) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1
    const repairs = tasks.reduce((sum, t) => sum + (t.review?.repairs ?? 0), 0)
    const attempts = tasks.reduce((sum, t) => sum + (t.attempts ?? 1), 0)
    const tokensKnown = tasks.every((t) => t.budget?.usedTokens == null || typeof t.budget?.usedTokens === 'number')
    const tokensUsed = tokensKnown
      ? tasks.reduce((sum, t) => sum + (typeof t.budget?.usedTokens === 'number' ? t.budget.usedTokens : 0), 0)
      : null
    this.ev('axio.run.eval', {
      goalId: goal.goalId,
      payload: {
        version: 1,
        verdict,
        tasks: { total: tasks.length, byStatus },
        repairs,
        attempts,
        dispatches: { total: goalDispatches.length, settled: goalDispatches.filter((e) => e.payload?.status === 'settled').length },
        gates: goalGates.length,
        tokensUsed,
        tokensKnown,
      },
    })
  }

  refreshGoalVerdict(goalId) {
    const goal = this.store.getGoal(goalId)
    if (goal) this.finishTask(this.store.getTask(goal.tasks[0]) ?? { goalId, taskId: 'none' })
  }

  /** Probe current active project directory, Git repository status, branch, and worktree posture. */
  getProjectInfo() {
    const dir = path.resolve(this.dirs.dshWork)
    const isGit = isGitRepository(dir)
    let branch = null
    if (isGit) {
      try {
        const out = execFileSync('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        }).trim()
        branch = out && out !== 'HEAD' ? out : null
      } catch {
        branch = null
      }
    }
    return {
      path: dir,
      name: path.basename(dir) || dir,
      isGit,
      branch,
      workspaceMode: this.workspaceMode,
      maxWorkers: this.maxWorkers,
    }
  }

  #otherProjectReason(task) {
    return `waiting for project ${this.#projectDirOf(task)} to be selected again; open project is ${path.resolve(this.dirs.dshWork)}`
  }

  /** Tasks that still own a worker, a verifier or a recovery in the active project. */
  #activeTasks() {
    return this.store.state.tasks.filter((t) => ['running', 'verifying', 'recovering', 'interrupted'].includes(t.status) || this.activeByoaHandles.has(t.taskId))
  }

  /**
   * Switch the active orchestrator workspace (`dirs.dshWork`) to a real local directory or repo.
   * Recomputes policy roots, dispatcher workDir, and worktree/shared allocator safely.
   * Refused with PROJECT_BUSY while any task is active: those settings are shared by every task.
   */
  setProject({ dir, createDir = false, initGit = false, workspaceMode = 'auto' } = {}) {
    if (typeof dir !== 'string' || !dir.trim()) {
      return { ok: false, status: 400, code: 'INVALID_PATH', error: 'project path must be a nonempty string' }
    }
    const resolved = path.resolve(dir.trim())
    const active = this.#activeTasks()
    const changesMode = ['shared', 'worktree'].includes(workspaceMode) && workspaceMode !== this.workspaceMode
    if (active.length > 0 && (changesMode || !sameDirectory(resolved, this.dirs.dshWork))) {
      return {
        ok: false,
        status: 409,
        code: 'PROJECT_BUSY',
        error: `project ${path.resolve(this.dirs.dshWork)} (mode ${this.workspaceMode}) still has ${active.length} running task(s); wait for them to finish or stop them before switching to ${resolved}`,
      }
    }
    if (createDir) {
      fs.mkdirSync(resolved, { recursive: true })
    } else if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      return { ok: false, status: 404, code: 'NOT_FOUND', error: `directory does not exist: ${resolved}` }
    }

    let isGit = isGitRepository(resolved)
    if (initGit && !isGit) {
      try {
        execFileSync('git', ['init', '-b', 'main'], { cwd: resolved, stdio: 'pipe', windowsHide: true })
      } catch {
        execFileSync('git', ['init'], { cwd: resolved, stdio: 'pipe', windowsHide: true })
      }
      isGit = true
    }
    if (isGit) {
      let hasCommit = false
      try {
        execFileSync('git', ['-C', resolved, 'rev-parse', '--verify', 'HEAD'], { stdio: 'ignore', windowsHide: true })
        hasCommit = true
      } catch {
        hasCommit = false
      }
      if (!hasCommit && initGit) {
        try {
          execFileSync('git', ['-C', resolved, 'config', 'user.email'], { stdio: 'ignore', windowsHide: true })
        } catch {
          execFileSync('git', ['-C', resolved, 'config', 'user.email', 'axioren@local'], { stdio: 'ignore', windowsHide: true })
          execFileSync('git', ['-C', resolved, 'config', 'user.name', 'AXIOREN'], { stdio: 'ignore', windowsHide: true })
        }
        execFileSync('git', ['-C', resolved, 'commit', '--allow-empty', '-m', 'chore: initialize AXIOREN project'], { stdio: 'pipe', windowsHide: true })
      }
    }

    const reqMode = typeof workspaceMode === 'string' ? workspaceMode : 'auto'
    if (reqMode === 'worktree' && !isGit) {
      return { ok: false, status: 422, code: 'NOT_A_GIT_REPO', error: 'worktree mode requires a Git repository (enable initGit or pick a Git repo)' }
    }
    // R2: 'auto' (UI goal không khai mode) KHÔNG được đè mode launcher — nếu
    // đè, mỗi goal vào workspace non-git hạ toàn bộ engine về shared và tắt
    // worktree isolation của các goal sau (đã tái hiện runtime: boot worktree
    // → goal non-git → dispatch shared). 'auto' kế thừa mode hiện hành;
    // non-git + worktree hiện hành → allocator fail-loud NOT_A_GIT cho task
    // đó thay vì âm thầm shared.
    const nextMode = reqMode === 'shared' ? 'shared' : reqMode === 'worktree' ? 'worktree' : this.workspaceMode

    this.dirs = { ...this.dirs, dshWork: resolved }
    this.policy = resolvePolicyConfig({ dirs: this.dirs, scratchRoot: this._scratchRoot })
    if (this.dispatcher) {
      this.dispatcher.workDir = resolved
      this.dispatcher.policy = this.policy
    }
    this.workspaceMode = nextMode
    // Isolated tasks can run side by side, but a limit the user set stays.
    if (nextMode === 'worktree' && this.maxWorkers < 4 && this.env?.AXIO_MAX_WORKERS === undefined) this.maxWorkers = 4
    const initialWorkRoot = this.dirs?.workRoot ? path.resolve(this.dirs.workRoot).toLowerCase() : ''
    const nextWorktreesRoot = initialWorkRoot && resolved.toLowerCase() !== initialWorkRoot
      ? path.join(os.tmpdir(), 'axio-worktrees', sha256(resolved).slice(0, 10))
      : this.worktreesRoot
    this.allocator = new WorkspaceAllocator({
      mode: nextMode,
      env: this.env,
      repoDir: resolved,
      worktreesRoot: nextWorktreesRoot,
      log: this.log,
    })

    const info = this.getProjectInfo()
    this.log(`project switched -> ${info.path} (git=${info.isGit}, mode=${info.workspaceMode}, maxWorkers=${info.maxWorkers})`)
    return { ok: true, project: info }
  }

  start(intervalMs = 2000) {
    this.timers.push(setInterval(() => {
      void this.track(this.tick()).catch(error => { this.log(`monitor stopped: ${String(error)}`); this.stop() })
    }, intervalMs))
  }

  async stop() {
    this.stopped = true
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    const discussDone = this.discuss?.shutdown?.()
    for (const entry of this.activeByoaHandles.values()) {
      try { await entry.handle?.cancel?.() } catch { /* best-effort cancel on stop */ }
    }
    this.activeByoaHandles.clear()
    await this.dsh?.dispose?.()
    await this.dispatcher?.dispose?.()
    if (discussDone) await discussDone
    while (this.operations.size) await Promise.allSettled([...this.operations])
  }
}

/** Whether two paths name the same directory; Windows paths compare case-insensitively. */
function sameDirectory(a, b) {
  const norm = (dir) => process.platform === 'win32' ? path.resolve(dir).toLowerCase() : path.resolve(dir)
  return norm(a) === norm(b)
}

/** Without this a CLI worker that misses a tool or a sibling's file searches the whole machine for it. */
const CLI_WORKER_SCOPE = 'Work only inside the current directory. Finished work of earlier tasks is already here. If a tool or file named above is missing, continue without it; do not look for it elsewhere on this machine. Without a shell, do not try to run the checks: they run after you finish, and you get any failure back. If AGENTS.md exists here, read it first and follow it.'

/** Prompt of a CLI worker; a repair attempt also gets what the last one failed on. */
function externalWorkerPrompt(task) {
  if (task.spec?.prompt !== undefined || task.spec?.description !== undefined) {
    const files = (task.spec.writes ?? []).map((write) => write?.path).filter((file) => typeof file === 'string' && file !== '')
    const allowed = files.length > 0 ? ['', `Create or change only these files; a change to any other file is rejected: ${files.join(', ')}`] : []
    return [task.spec.prompt ?? task.spec.description, ...allowed, ...buildRepairLines(task), '', CLI_WORKER_SCOPE].join('\n')
  }
  return buildDshPrompt(task)
}

/** Requested per-task NIM model for the DSH worker, validated before any patch or spawn. */
function dshModelRequest(task) {
  const raw = [task.spec?.dispatcher?.model, task.spec?.model]
    .find((value) => value !== undefined && value !== null && value !== '')
  if (raw === undefined) return { ok: true, model: null }
  const trimmed = typeof raw === 'string' ? raw.trim() : null
  if (trimmed === null || !isValidDshWorkerModel(trimmed)) {
    return {
      ok: false,
      error: `invalid model for dsh-agent-loop: ${JSON.stringify(String(raw).slice(0, 120))} (expected a NIM model id)`,
    }
  }
  return { ok: true, model: trimmed }
}

/**
 * Prompt Task B: task description, the allowed write paths, and repair feedback.
 * Exact file content is requested only for a pinned write on a task without a
 * description; otherwise the worker implements the description in the workspace.
 * @param {object} task Task with `spec.description` and `spec.writes`.
 * @returns {string}
 */
export function buildDshPrompt(task) {
  const description = typeof task.spec?.description === 'string' ? task.spec.description.trim() : ''
  const writes = Array.isArray(task.spec?.writes) ? task.spec.writes : []
  const lines = []
  if (description) lines.push(description)
  else if (typeof task.title === 'string' && task.title.trim()) lines.push(task.title.trim())
  if (writes.length > 0) {
    lines.push('', 'Allowed files to write in the current workspace (only these paths):')
    for (const write of writes) {
      const filePath = typeof write?.path === 'string' ? write.path : ''
      if (!filePath) continue
      if (!description && write?.unpinned !== true) {
        lines.push(`- ${filePath} with EXACT content between the === markers (copy it verbatim):`, '===', String(write?.content ?? ''), '===')
      } else {
        lines.push(`- ${filePath}`)
      }
    }
  }
  lines.push(...buildRepairLines(task))
  return lines.join('\n').trim() || String(task.title ?? task.name ?? '')
}
