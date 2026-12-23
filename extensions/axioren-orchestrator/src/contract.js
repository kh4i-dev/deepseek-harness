// contract.js — AXIOREN task/routing contract: MOT NGUON cho axioren-orchestrator.
//
// Nguồn hợp đồng (bộ docs canonical AXIOREN, commit 2e11bb42):
//   - ADAPTIVE_ROUTING.md  §2 (8 tiêu chí) + §3 (quy tắc ràng buộc) + §4 (phân loại lỗi)
//   - RECOVERY_AND_VERIFICATION.md §1 (7 bước recovery, 3 cấm) + §2 (evidence-before-completion)
//   - CAPABILITY_CONTRACTS.md §5-6 (5 cấm dual-owner; 1 goal-DSH ↔ 1 run, idempotent)
//
// Quyết định GATE 1 (JEV-R-003 Q1): plugin dùng PROJECTION RIENG (events JSONL +
// state JSON trong home của plugin) — KHÔNG ghi `axio/hub-task.*` vào session log
// DSH. Lý do ghi tại README.md §"Quyết định projection". Tất cả event type dưới
// đây sống trong projection của plugin, không trong session log.

export {
  BYOA_EXECUTORS,
  DEFAULT_EXECUTOR_ID,
  EXECUTORS,
  ROUTE_RULES,
  resolveDefaultExecutor,
  routeCriteria,
  preferredAgentOf,
  verificationBlock,
  decideRoute,
  evaluateExecutorEligibility,
  routeGoal,
} from './routing/router.js'

/** Trạng thái task — machine hop le duy nhất (RECOVERY §1: khong co trang thai khac). */
export const STATUSES = [
  'accepted', 'running', 'interrupted', 'recovering', 'verifying', 'done', 'merge_conflict', 'blocked', 'failed', 'cancelled',
]

/** Chuyển trạng thái hợp lệ — một nguồn; mọi transition phải qua canTransition().
 * GATE 2.1 (P1 — JEV-R-005 điều kiện 3): `verifying → recovering` là đường REPAIR
 * CÓ GIỚI HẠN khi reviewer REJECT (chặn goal DONE; repair không vượt ngân sách
 * `spec.maxReviewerRepairs` — hết ngân sách ⇒ failed, không loop). */
const TRANSITIONS = {
  accepted: ['running', 'blocked', 'cancelled'],
  running: ['verifying', 'interrupted', 'blocked', 'failed', 'cancelled', 'done'],
  interrupted: ['recovering', 'blocked', 'cancelled'],
  recovering: ['running', 'verifying', 'blocked'],
  verifying: ['done', 'blocked', 'failed', 'recovering'],
  done: ['merge_conflict'],
  merge_conflict: ['done', 'failed'],
  blocked: [],
  failed: [],
  cancelled: [],
}

export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to)
}


/** Idempotency key của một side-effect (write) — dùng cho journal + double-write check. */
export function writeIdOf(task, index) {
  return `${task.idempotencyKey}:w${index + 1}`
}

/** Verdict hợp nhất của goal từ trạng thái task (một nguồn; caller chỉ đọc). */
export function goalVerdict(tasks) {
  if (tasks.length === 0) return null
  if (tasks.some((t) => t.status === 'failed')) return 'rejected'
  if (tasks.some((t) => t.status === 'blocked')) return 'blocked'
  if (tasks.every((t) => t.status === 'done')) return 'verified'
  return null
}

/** Phân loại lỗi (ADAPTIVE_ROUTING §4) từ dấu hiệu — dùng bởi recovery. */
export function classifyFailure(sign) {
  if (sign.exitCode !== undefined && sign.exitCode !== null && sign.exitCode !== 0) return 'infrastructure/crash'
  if (sign.noProcess === true) return 'infrastructure/crash'
  if (sign.hubUnreachable === true) return 'infrastructure/crash'
  if (sign.shaMismatch === true) return 'unknown'
  if (sign.timeout === true) return 'timeout'
  return 'unknown'
}

export const WORKSPACE_MODES = ['shared', 'worktree']

export const WORKSPACE_EVENT_TYPES = {
  ALLOCATED: 'axio.task.workspace.allocated',
  RELEASED: 'axio.task.workspace.released',
  QUARANTINED: 'axio.task.workspace.quarantined',
}

/**
 * Project a task's workspace allocation lifecycle from canonical journal events.
 * @param {Array<object>} events Task events (in order or unordered with `seq`).
 * @returns {{ mode: string|null, dir: string|null, branch: string|null, baseRef: string|null, status: string, quarantined: boolean, allocatedAt: string|null, releasedAt: string|null } | null}
 */
export function projectTaskWorkspace(events) {
  const wsEvents = (Array.isArray(events) ? events : [])
    .filter((e) => e && (
      e.type === WORKSPACE_EVENT_TYPES.ALLOCATED
      || e.type === WORKSPACE_EVENT_TYPES.RELEASED
      || e.type === WORKSPACE_EVENT_TYPES.QUARANTINED
    ))
    .slice()
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
  if (wsEvents.length === 0) return null
  let state = {
    mode: null,
    dir: null,
    branch: null,
    baseRef: null,
    status: 'allocated',
    quarantined: false,
    allocatedAt: null,
    releasedAt: null,
  }
  for (const ev of wsEvents) {
    const p = ev.payload ?? {}
    if (ev.type === WORKSPACE_EVENT_TYPES.ALLOCATED) {
      state = {
        mode: p.mode ?? state.mode,
        dir: p.dir ?? state.dir,
        branch: p.branch ?? null,
        baseRef: p.baseRef ?? null,
        ...(p.baseSha ? { baseSha: p.baseSha } : {}),
        ...(p.repoDir ? { repoDir: p.repoDir } : {}),
        status: 'allocated',
        quarantined: false,
        allocatedAt: ev.at ?? state.allocatedAt,
        releasedAt: null,
      }
    } else if (ev.type === WORKSPACE_EVENT_TYPES.RELEASED) {
      state = {
        ...state,
        mode: p.mode ?? state.mode,
        dir: p.dir ?? state.dir,
        branch: p.branch ?? state.branch,
        baseRef: p.baseRef ?? state.baseRef,
        status: 'released',
        releasedAt: ev.at ?? state.releasedAt,
      }
    } else if (ev.type === WORKSPACE_EVENT_TYPES.QUARANTINED) {
      state = {
        ...state,
        mode: p.mode ?? state.mode,
        dir: p.dir ?? state.dir,
        branch: p.branch ?? state.branch,
        baseRef: p.baseRef ?? state.baseRef,
        status: 'quarantined',
        quarantined: true,
      }
    }
  }
  return state
}
