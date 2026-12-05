// contract.js — AXIOREN task/routing contract: MOT NGUON cho jev-hub-bridge.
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

/** BYOA CLI executor identifiers supported by the bridge ExecutorRegistry. */
export const BYOA_EXECUTORS = Object.freeze(['claude-code', 'codex', 'opencode', 'gemini-cli'])

/** Executor catalog — mỗi executor một capability record (routing đọc, không hardcode model). */
export const EXECUTORS = {
  'hub-orchestrator': {
    id: 'hub-orchestrator',
    title: 'Hub orchestrator (service ngoai, DAG + verify/review + budget run)',
    toolSupport: ['dag', 'multi-file', 'independent-verify', 'review', 'worktree', 'budget-run'],
    latency: 'high',
    contextCapacity: 'large',
    costModel: 'run-budget',
  },
  'dsh-agent-loop': {
    id: 'dsh-agent-loop',
    title: 'DSH agent-loop (mot process con headless, CLI tools that)',
    toolSupport: ['single-file', 'shell', 'fs-write', 'quick'],
    latency: 'low',
    contextCapacity: 'medium',
    costModel: 'session-tokens',
  },
  'axio-dispatcher': {
    id: 'axio-dispatcher',
    title: 'Universal dispatcher (vong model/tool co policy trong workspace)',
    toolSupport: ['single-file', 'fs-write', 'fs-read', 'tool-loop', 'budget-session'],
    latency: 'low',
    contextCapacity: 'medium',
    costModel: 'session-tokens',
  },
  'claude-code': {
    id: 'claude-code',
    title: 'Claude Code CLI (BYOA external coding agent)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'byoa'],
    latency: 'medium',
    contextCapacity: 'large',
    costModel: 'external-cli',
  },
  codex: {
    id: 'codex',
    title: 'Codex CLI (BYOA external coding agent)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'byoa'],
    latency: 'medium',
    contextCapacity: 'large',
    costModel: 'external-cli',
  },
  opencode: {
    id: 'opencode',
    title: 'OpenCode CLI (BYOA external coding agent)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'byoa'],
    latency: 'medium',
    contextCapacity: 'large',
    costModel: 'external-cli',
  },
  'gemini-cli': {
    id: 'gemini-cli',
    title: 'Gemini CLI (BYOA external coding agent)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'byoa'],
    latency: 'medium',
    contextCapacity: 'large',
    costModel: 'external-cli',
  },
}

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

/** 8 tiêu chí routing (ADAPTIVE_ROUTING §2) — dữ liệu có thể cung cấp cho MỘT quyết định route. */
export function routeCriteria(input) {
  return {
    c1_complexity: input.complexity ?? 'unknown',
    c2_modelCapabilities: input.capabilities ?? 'unknown',
    c3_toolSupport: input.toolSupport ?? 'unknown',
    // Historical chưa đủ mẫu — luật §5.3: no-op nhưng phải ghi rõ trong quyết định.
    c4_historicalSuccess: input.historicalSuccess ?? 'chua-du-mau',
    c5_costTokenBudget: input.costTokenBudget ?? 'unknown',
    c6_latency: input.latency ?? 'unknown',
    c7_contextCapacity: input.contextCapacity ?? 'unknown',
    c8_availability: input.availability ?? 'unknown',
  }
}

/** Resolve an explicit preferred agent requested on a part or its spec. */
export function preferredAgentOf(part) {
  const raw = part?.preferredAgent ?? part?.spec?.preferredAgent ?? null
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readAvailableAgentsEntry(availableAgents, id) {
  if (availableAgents === undefined || availableAgents === null) return undefined
  if (availableAgents instanceof Set) return availableAgents.has(id)
  if (availableAgents instanceof Map) {
    if (!availableAgents.has(id)) return false
    const entry = availableAgents.get(id)
    return entry === true || entry?.available === true
  }
  if (Array.isArray(availableAgents)) return availableAgents.includes(id)
  if (typeof availableAgents === 'object') {
    if (!Object.prototype.hasOwnProperty.call(availableAgents, id)) return false
    const entry = availableAgents[id]
    return entry === true || entry?.available === true
  }
  return undefined
}

function isKnownExecutor(id, env) {
  return Boolean(EXECUTORS[id]) || Boolean(env?.executorRegistry?.has?.(id))
}

function isAgentAvailable(id, env) {
  const fromMap = readAvailableAgentsEntry(env?.availableAgents, id)
  if (id === 'hub-orchestrator') {
    if (env?.hubAvailable === false) return false
    if (env?.hubAvailable === true) return fromMap !== false
    return fromMap === true
  }
  if (id === 'dsh-agent-loop') {
    if (env?.dshAvailable === false) return false
    if (env?.dshAvailable === true) return fromMap !== false
    return fromMap === true
  }
  if (id === 'axio-dispatcher') {
    if (env?.dispatcherAvailable === false) return false
    if (env?.dispatcherAvailable === true) return fromMap !== false
    return fromMap === true
  }
  const registry = env?.executorRegistry ?? null
  const regAdapter = typeof registry?.get === 'function' ? registry.get(id) : null
  const regHas = typeof registry?.has === 'function' ? registry.has(id) : Boolean(regAdapter)
  if (fromMap !== undefined) {
    if (fromMap !== true) return false
    if (registry && (!regHas || regAdapter?.available === false)) return false
    return true
  }
  if (registry) {
    return Boolean(regHas) && regAdapter?.available !== false
  }
  return false
}

/**
 * Bộ quy tắc routing deterministic có thứ tự (ADAPTIVE_ROUTING §2 "quy tắc tổng hợp"):
 * phủ từ trên xuống; rule đầu khớp thắng. Caller không được hardcode executor —
 * caller chỉ khai NGHIỆP VỤ (kind); router quyết executor.
 */
export const ROUTE_RULES = [
  {
    id: 'R-preferred-agent',
    when: (part) => preferredAgentOf(part) !== null,
    executor: null,
    resolveExecutor: (part) => preferredAgentOf(part),
    reason: 'part khai preferredAgent ⇒ route theo agent được chỉ định',
  },
  {
    id: 'R0-dispatcher-tool-loop',
    when: (part) => Boolean(part.spec?.dispatcher),
    executor: 'axio-dispatcher',
    reason: 'part khai spec.dispatcher ⇒ universal dispatcher chạy vòng model/tool có policy trong workspace (REVIEW-11 P2 vertical slice)',
  },
  {
    id: 'R1-dag-multi-step-verify',
    when: (part) => part.complexity === 'multi-step'
      && (part.needsIndependentVerify === true || (part.toolNeeds ?? []).includes('dag')),
    executor: 'hub-orchestrator',
    reason: 'nhiều bước có thứ tự/không phụ thuộc + cần verify/review độc lập theo run ⇒ Hub orchestrator',
  },
  {
    id: 'R2-single-file-write',
    when: (part) => part.complexity === 'trivial' || part.complexity === 'focused',
    executor: 'dsh-agent-loop',
    reason: 'một artifact đơn, latency thấp, CLI đủ ⇒ DSH agent-loop',
  },
]

/**
 * Khối verification của MỘT quyết định route (GATE 2 mục 8 — verify/review như
 * capability first-class): quyết định route phải khai RÕ cách kết quả sẽ được
 * kiểm chứng và bởi ai — executor 'hub-orchestrator' mang verify/review ĐỘC LẬP
 * của Hub (verify.js + reviewer fail-closed), 'dsh-agent-loop' và các BYOA
 * executor mang verify bridge-side (node chạy check trên artifact). Caller không
 * được tự chọn nguồn — dữ liệu này đi vào event `axio.route.decided`.
 */
export function verificationBlock(part, chosen) {
  const bridgeVerified = chosen === 'dsh-agent-loop' || BYOA_EXECUTORS.includes(chosen)
  return {
    needsIndependentVerify: part.needsIndependentVerify === true,
    verifySource: chosen === 'hub-orchestrator' ? 'hub' : bridgeVerified ? 'bridge-node' : null,
    checksPlanned: Array.isArray(part.verifyChecks) ? part.verifyChecks.length : (Array.isArray(part.spec?.verifyChecks) ? part.spec.verifyChecks.length : 0),
  }
}

/**
 * Route một goal thành danh sách task. Mỗi part của goal là NGHIỆP VỤ;
 * executor do ROUTE_RULES quyết. Trả { tasks, routeDecisions }.
 *
 * @param {object} goal  { goalId, text, parts: [{name, kind, complexity, toolNeeds?, needsIndependentVerify?, preferredAgent?, spec}] }
 * @param {object} env   { hubAvailable: boolean, dshAvailable: boolean, availableAgents?, executorRegistry?, ... }
 */
export function routeGoal(goal, env = {}) {
  const tasks = []
  const routeDecisions = []
  const disabledAdapters = env.disabledAdapters instanceof Set ? env.disabledAdapters : new Set(env.disabledAdapters ?? [])
  const hubAvail = env.hubAvailable === true
  const dshAvail = env.dshAvailable === true

  for (const part of goal.parts ?? []) {
    const rule = ROUTE_RULES.find((r) => {
      try { return r.when(part) === true } catch { return false }
    })
    let chosen = typeof rule?.resolveExecutor === 'function' ? rule.resolveExecutor(part) : (rule?.executor ?? null)
    const intended = chosen
    let reason = rule?.reason ?? 'khong rule khop'
    if (rule?.id === 'R-preferred-agent' && chosen) {
      reason = `part khai preferredAgent=${chosen} ⇒ route theo agent được chỉ định`
    }

    // G2: adapter bị operator disable (Apps Center) ⇒ không nhận task mới; lý do
    // ghi rõ thay vì availability mù — không fallback sang executor khác.
    if (chosen !== null && disabledAdapters.has(chosen)) {
      const disabledId = chosen
      chosen = null
      reason = `${disabledId} được rule chọn nhưng adapter đang bị operator disable (Apps Center) ⇒ KHÔNG fallback mù, task blocked`
    } else if (chosen !== null && !isKnownExecutor(chosen, env)) {
      const unknownId = chosen
      chosen = null
      reason = `${unknownId} được yêu cầu qua preferredAgent nhưng không thuộc danh mục executor hợp lệ ⇒ KHÔNG fallback mù, task blocked`
    } else if (chosen !== null && !isAgentAvailable(chosen, env)) {
      // Availability chặn: executor chọn mà hạ tầng không sống ⇒ dừng có verdict rõ (không rơi mù sang executor khác).
      const unavailableId = chosen
      chosen = null
      if (unavailableId === 'hub-orchestrator') {
        reason = 'hub-orchestrator được chọn theo rule nhưng Hub service không khả dụng (tiêu chí 8) ⇒ KHÔNG fallback mù, task blocked'
      } else if (unavailableId === 'dsh-agent-loop') {
        reason = 'dsh-agent-loop được chọn theo rule nhưng DSH CLI không khả dụng (tiêu chí 8) ⇒ KHÔNG fallback mù, task blocked'
      } else if (unavailableId === 'axio-dispatcher') {
        reason = 'axio-dispatcher được chọn theo rule nhưng không có model thật (thiếu NIM key) ⇒ KHÔNG fallback mù, task blocked'
      } else {
        reason = `${unavailableId} được yêu cầu qua preferredAgent nhưng agent không khả dụng (tiêu chí 8) ⇒ KHÔNG fallback mù, task blocked`
      }
    }

    const costTokenBudget = chosen === 'hub-orchestrator'
      ? 'run-budget(hub)'
      : (chosen && EXECUTORS[chosen]?.costModel && chosen !== 'dsh-agent-loop' && chosen !== 'axio-dispatcher'
          ? EXECUTORS[chosen].costModel
          : 'session-tokens(dsh)')
    const availabilityLabel = chosen === 'hub-orchestrator'
      ? (hubAvail || isAgentAvailable('hub-orchestrator', env) ? 'hub-ok' : 'hub-unavailable')
      : chosen === 'dsh-agent-loop'
        ? (dshAvail || isAgentAvailable('dsh-agent-loop', env) ? 'dsh-ok' : 'dsh-unavailable')
        : chosen
          ? `${chosen}-ok`
          : intended === 'hub-orchestrator'
            ? 'hub-unavailable'
            : intended && intended !== 'dsh-agent-loop'
              ? `${intended}-unavailable`
              : (dshAvail ? 'dsh-ok' : 'dsh-unavailable')

    const criteria = routeCriteria({
      complexity: part.complexity,
      capabilities: chosen ? (EXECUTORS[chosen]?.title ?? chosen) : 'khong-chon',
      toolSupport: chosen ? (EXECUTORS[chosen]?.toolSupport ?? []).join('+') : 'khong-chon',
      historicalSuccess: 'chua-du-mau',
      costTokenBudget,
      latency: chosen ? (EXECUTORS[chosen]?.latency ?? 'unknown') : 'unknown',
      contextCapacity: chosen ? (EXECUTORS[chosen]?.contextCapacity ?? 'unknown') : 'unknown',
      availability: availabilityLabel,
    })
    // Verify checks: MỘT quy tắc đọc — part.verifyChecks (cấp part) hoặc
    // part.spec.verifyChecks (khuôn driver GATE 2 dùng) — khớp verificationBlock().
    // BUG GATE 2.1 đã vá: trước đây routeGoal chỉ đọc part.verifyChecks trong khi
    // driver khai trong spec ⇒ task.verify.checks rỗng ⇒ verify "pass" khuyết
    // (results=0) — reviewer P1 bắt được ca này (verify-evidence-invalid).
    const verifyChecks = part.verifyChecks ?? part.spec?.verifyChecks ?? []
    const taskId = `axio-${goal.goalId}-${part.name}`
    const task = {
      taskId,
      goalId: goal.goalId,
      name: part.name,
      kind: part.kind,
      executor: chosen, // null ⇒ blocked ngay khi dispatch
      idempotencyKey: `axio:${goal.goalId}:${part.name}`,
      title: part.title ?? part.name,
      spec: part.spec ?? {},
      complexity: part.complexity ?? 'unknown',
      // GATE 2.1 (P2 — projection chuẩn hoá): phụ thuộc nghiệp vụ khai ở part,
      // đi vào planned event để projection dựng lại được từ events.jsonl.
      dependencies: Array.isArray(part.dependsOn) ? part.dependsOn.map(String) : [],
      status: chosen === null ? 'blocked' : 'accepted',
      statusReason: chosen === null ? reason : null,
      attempts: 0,
      maxAttempts: part.maxAttempts ?? 2,
      sideEffects: [],
      budget: { tokenBudget: part.tokenBudget ?? null, usedTokens: null, tokensUnknown: true },
      verify: { checks: verifyChecks, passed: null, ranAt: null, source: null },
      hub: null,
      dsh: null,
      workspace: null,
      lease: null,
      verdict: null,
    }
    tasks.push(task)
    routeDecisions.push({
      at: new Date().toISOString(),
      taskId,
      ruleId: chosen === null ? (rule?.id ?? 'no-rule') : rule.id,
      chosen,
      criteria,
      verification: verificationBlock(part, chosen),
      reason,
    })
  }
  return { tasks, routeDecisions }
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
