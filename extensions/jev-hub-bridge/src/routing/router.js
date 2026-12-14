// routing/router.js — Adaptive 8-criteria deterministic router (ADAPTIVE_ROUTING.md §2-4).
// Single source of truth for executor catalog, deterministic rules, and route decisions.

/** BYOA CLI executor identifiers supported by the bridge ExecutorRegistry. */
export const BYOA_EXECUTORS = Object.freeze(['claude-code', 'codex', 'opencode', 'gemini-cli', 'antigravity'])

/** Executor catalog — mỗi executor một capability record (routing đọc, không hardcode model). */
export const EXECUTORS = {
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
    toolSupport: ['single-file', 'multi-file', 'dag', 'independent-verify', 'review', 'fs-write', 'fs-read', 'tool-loop', 'budget-session'],
    latency: 'low',
    contextCapacity: 'medium',
    costModel: 'session-tokens',
  },
  // Pha 2: axio-core standalone loop — opt-in, chạy bằng đúng 3 primitive
  // (exec/run_plan/subloop); direct = fast-path không worktree, orchestrated = worktree + lease.
  'axio-core': {
    id: 'axio-core',
    title: 'axio-core standalone loop (direct/orchestrated, 3 primitive: exec/run_plan/subloop)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'tool-loop', 'plan-replay'],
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
  antigravity: {
    id: 'antigravity',
    title: 'Antigravity CLI (agy BYOA external coding agent)',
    toolSupport: ['single-file', 'multi-file', 'shell', 'fs-write', 'worktree', 'byoa'],
    latency: 'medium',
    contextCapacity: 'large',
    costModel: 'external-cli',
  },
}

/**
 * Executor mặc định cho rule R2 (task không chỉ định executor tường minh). Pha 3a: lật mặc định
 * sang 'axio-core'; rollback 2 lớp — (1) preferredAgent/spec tường minh 'dsh-agent-loop' vẫn đi
 * luồng cũ, (2) env.defaultExecutor (từ AXIO_DEFAULT_EXECUTOR) override. Giá trị lạ fail-closed.
 */
export const DEFAULT_EXECUTOR_ID = 'axio-core'
export function resolveDefaultExecutor(env = {}) {
  const id = env?.defaultExecutor ?? DEFAULT_EXECUTOR_ID
  if (id !== 'axio-core' && id !== 'dsh-agent-loop') {
    throw new Error(`default executor không hợp lệ: ${JSON.stringify(id)} (chỉ 'axio-core' | 'dsh-agent-loop' qua AXIO_DEFAULT_EXECUTOR)`)
  }
  return id
}

/** 8 tiêu chí routing (ADAPTIVE_ROUTING §2) — dữ liệu cho MỘT quyết định route. */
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
  if (id === 'axio-core') {
    if (env?.axioCoreAvailable === false) return false
    if (fromMap !== undefined) {
      if (fromMap !== true) return false
      if (registryHasAvailable(env, id)) return true
      return false
    }
    if (env?.axioCoreAvailable === true) return true
    return registryHasAvailable(env, id)
  }
  // BYOA: availableAgents khai sẵn là nguồn khả dụng; registry (nếu có) phải không mâu thuẫn.
  if (fromMap !== undefined) {
    if (fromMap !== true) return false
    if (!env?.executorRegistry) return true
    return registryHasAvailable(env, id)
  }
  return registryHasAvailable(env, id)
}

function registryHasAvailable(env, id) {
  const registry = env?.executorRegistry ?? null
  const regAdapter = typeof registry?.get === 'function' ? registry.get(id) : null
  const regHas = typeof registry?.has === 'function' ? registry.has(id) : Boolean(regAdapter)
  if (registry) return Boolean(regHas) && regAdapter?.available !== false
  return false
}

/**
 * Bộ quy tắc routing deterministic có thứ tự (ADAPTIVE_ROUTING §2 "quy tắc tổng hợp"):
 * phủ từ trên xuống; rule đầu khớp thắng. Caller chỉ khai NGHIỆP VỤ; router quyết executor.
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
    reason: 'part khai spec.dispatcher ⇒ universal dispatcher chạy vòng model/tool có policy trong workspace',
  },
  {
    id: 'R1-multi-step-dispatcher',
    when: (part) => part.complexity === 'multi-step',
    executor: 'axio-dispatcher',
    reason: 'nhiều bước / DAG / cần verify độc lập ⇒ Universal dispatcher (native AXIOREN)',
  },
  {
    id: 'R2-single-file-write',
    when: (part) => part.complexity === 'trivial' || part.complexity === 'focused',
    executor: null,
    resolveExecutor: (part, env) => resolveDefaultExecutor(env),
    reason: 'một artifact đơn, latency thấp ⇒ axio-core mặc định (rollback: AXIO_DEFAULT_EXECUTOR=dsh-agent-loop hoặc preferredAgent tường minh)',
  },
]

/**
 * Khối verification của MỘT quyết định route (verify/review là capability first-class).
 */
export function verificationBlock(part, chosen) {
  // axio-core cũng do engine.verifyTask() verify (engine.js:1463) ⇒ verifySource vẫn là bridge-node.
  const bridgeVerified = chosen === 'dsh-agent-loop' || chosen === 'axio-dispatcher' || chosen === 'axio-core' || BYOA_EXECUTORS.includes(chosen)
  return {
    needsIndependentVerify: part.needsIndependentVerify === true,
    verifySource: bridgeVerified ? 'bridge-node' : null,
    checksPlanned: Array.isArray(part.verifyChecks)
      ? part.verifyChecks.length
      : (Array.isArray(part.spec?.verifyChecks) ? part.spec.verifyChecks.length : 0),
  }
}

function unavailableReason(executorId, isDisabled, isPreferred = false) {
  if (isDisabled) {
    return `${executorId} được rule chọn nhưng adapter đang bị operator disable (Apps Center) ⇒ KHÔNG fallback mù, task blocked`
  }
  if (executorId === 'dsh-agent-loop') {
    return 'dsh-agent-loop được chọn theo rule nhưng DSH CLI không khả dụng (tiêu chí 8) ⇒ KHÔNG fallback mù, task blocked'
  }
  if (executorId === 'axio-dispatcher') {
    return 'axio-dispatcher được chọn theo rule nhưng không có model thật (thiếu NIM key) ⇒ KHÔNG fallback mù, task blocked'
  }
  if (executorId === 'axio-core') {
    return 'axio-core được chọn theo rule nhưng adapter không khả dụng (thiếu NIM key) ⇒ KHÔNG fallback mù, task blocked'
  }
  if (isPreferred) {
    return `${executorId} được yêu cầu qua preferredAgent nhưng agent không khả dụng (tiêu chí 8) ⇒ KHÔNG fallback mù, task blocked`
  }
  return `${executorId} không khả dụng`
}

function availabilityLabel(executorId, env, disabledAdapters) {
  if (!executorId) {
    return env.dshAvailable === true ? 'dsh-ok' : 'dsh-unavailable'
  }
  if (disabledAdapters.has(executorId)) return `${executorId}:operator-disabled`
  if (executorId === 'dsh-agent-loop') return env.dshAvailable === true ? 'dsh-ok' : 'dsh-unavailable'
  if (executorId === 'axio-dispatcher') return env.dispatcherAvailable === true ? 'dispatcher-ok' : 'dispatcher-unavailable'
  if (executorId === 'axio-core') return env.axioCoreAvailable === true ? 'axio-core-ok' : 'axio-core-unavailable'
  return isAgentAvailable(executorId, env) ? `${executorId}-ok` : `${executorId}-unavailable`
}

/**
 * Evaluate whether a candidate executor satisfies toolNeeds, availability, and context constraints.
 * @param {string} executorId Candidate executor id.
 * @param {object} part Goal part specification.
 * @param {object} env Runtime environment flags.
 * @param {Set<string>} disabledAdapters Disabled adapter ids.
 * @param {{ isPreferred?: boolean }} [options] Routing context flags.
 * @returns {{ eligible: boolean, missingTools: string[], disabled: boolean, infraOk: boolean, reason: string|null }}
 */
export function evaluateExecutorEligibility(executorId, part, env = {}, disabledAdapters = new Set(), { isPreferred = false } = {}) {
  const known = isKnownExecutor(executorId, env)
  if (!known) {
    const reason = isPreferred
      ? `${executorId} được yêu cầu qua preferredAgent nhưng không thuộc danh mục executor hợp lệ ⇒ KHÔNG fallback mù, task blocked`
      : `unknown executor ${executorId}`
    return { eligible: false, missingTools: [], disabled: false, infraOk: false, reason }
  }
  const spec = EXECUTORS[executorId] ?? null
  const disabled = disabledAdapters.has(executorId)
  const infraOk = isAgentAvailable(executorId, env)
  const needs = Array.isArray(part.toolNeeds) ? part.toolNeeds : []
  const toolSupport = spec?.toolSupport ?? []
  const missingTools = spec ? needs.filter((tool) => !toolSupport.includes(tool)) : []
  if (missingTools.length > 0) {
    return {
      eligible: false,
      missingTools,
      disabled,
      infraOk,
      reason: `${executorId} thiếu toolSupport bắt buộc (${missingTools.join(', ')})`,
    }
  }
  if (disabled || !infraOk) {
    return {
      eligible: false,
      missingTools: [],
      disabled,
      infraOk,
      reason: unavailableReason(executorId, disabled, isPreferred),
    }
  }
  return { eligible: true, missingTools: [], disabled: false, infraOk: true, reason: null }
}

function selectFallbackCandidate(primaryId, part, env, disabledAdapters) {
  if (part.needsIndependentVerify === true || part.complexity === 'multi-step') return null
  const order = Object.keys(EXECUTORS).filter((id) => id !== primaryId)
  for (const candidate of order) {
    const check = evaluateExecutorEligibility(candidate, part, env, disabledAdapters)
    if (check.eligible) return candidate
  }
  return null
}

function formatHistoricalSuccess(executorId, env) {
  const stats = executorId ? env.historicalStats?.[executorId] : null
  if (stats && Number.isFinite(stats.samples) && stats.samples >= 5 && Number.isFinite(stats.passRate)) {
    return `passRate=${stats.passRate.toFixed(2)}(n=${stats.samples})`
  }
  return 'chua-du-mau'
}

function formatBudgetCriterion(part, chosen) {
  const base = chosen && EXECUTORS[chosen]?.costModel && chosen !== 'dsh-agent-loop' && chosen !== 'axio-dispatcher'
    ? EXECUTORS[chosen].costModel
    : 'session-tokens(axio)'
  if (part.tokenBudget === 0) return `${base}:budget-zero`
  if (typeof part.tokenBudget === 'number' && part.tokenBudget > 0) return `${base}:cap=${part.tokenBudget}`
  return base
}

/**
 * Decide executor route deterministically for one goal part using the 8 canonical criteria.
 * @param {object} part Goal part payload.
 * @param {object} [env] Runtime availability and historical metrics.
 * @returns {{ ruleId: string, chosen: string|null, fallback: string|null, criteria: object, verification: object, reason: string }}
 */
export function decideRoute(part, env = {}) {
  const disabledAdapters = env.disabledAdapters instanceof Set
    ? env.disabledAdapters
    : new Set(env.disabledAdapters ?? [])

  const rule = ROUTE_RULES.find((r) => {
    try { return r.when(part) === true } catch { return false }
  })
  const primary = typeof rule?.resolveExecutor === 'function' ? rule.resolveExecutor(part, env) : (rule?.executor ?? null)
  const isPreferred = rule?.id === 'R-preferred-agent' && primary !== null
  let chosen = primary
  let reason = rule?.reason ?? 'khong rule khop'
  if (isPreferred) {
    reason = `part khai preferredAgent=${primary} ⇒ route theo agent được chỉ định`
  }
  const fallbackCandidate = primary && !isPreferred
    ? selectFallbackCandidate(primary, part, env, disabledAdapters)
    : null

  if (chosen !== null) {
    const eligibility = evaluateExecutorEligibility(chosen, part, env, disabledAdapters, { isPreferred })
    if (!eligibility.eligible) {
      if (!isPreferred && part.allowFallback === true && fallbackCandidate) {
        chosen = fallbackCandidate
        reason = `${eligibility.reason}; fallback có kiểm soát sang ${fallbackCandidate}`
      } else {
        chosen = null
        reason = eligibility.reason
      }
    }
  }

  const criteria = routeCriteria({
    complexity: part.complexity,
    capabilities: chosen ? (EXECUTORS[chosen]?.title ?? chosen) : 'khong-chon',
    toolSupport: chosen ? (EXECUTORS[chosen]?.toolSupport ?? []).join('+') : 'khong-chon',
    historicalSuccess: formatHistoricalSuccess(chosen, env),
    costTokenBudget: formatBudgetCriterion(part, chosen),
    latency: part.maxLatency ?? (chosen ? (EXECUTORS[chosen]?.latency ?? 'unknown') : 'unknown'),
    contextCapacity: part.contextSize ?? (chosen ? (EXECUTORS[chosen]?.contextCapacity ?? 'unknown') : 'unknown'),
    availability: availabilityLabel(chosen ?? primary, env, disabledAdapters),
  })

  return {
    ruleId: chosen === null ? (rule?.id ?? 'no-rule') : rule.id,
    chosen,
    fallback: chosen && fallbackCandidate && fallbackCandidate !== chosen ? fallbackCandidate : null,
    criteria,
    verification: verificationBlock(part, chosen),
    reason,
  }
}

/**
 * Route một goal thành danh sách task. Mỗi part của goal là NGHIỆP VỤ;
 * executor do ROUTE_RULES + 8 tiêu chí quyết. Trả { tasks, routeDecisions }.
 *
 * @param {object} goal  { goalId, text, parts: [{name, kind, complexity, toolNeeds?, needsIndependentVerify?, preferredAgent?, spec}] }
 * @param {object} [env] { dshAvailable: boolean, dispatcherAvailable?: boolean, availableAgents?, executorRegistry?, disabledAdapters?: Set<string>|string[] }
 */
export function routeGoal(goal, env = {}) {
  const tasks = []
  const routeDecisions = []
  const now = new Date().toISOString()
  for (const part of goal.parts ?? []) {
    const decision = decideRoute(part, env)
    const verifyChecks = part.verifyChecks ?? part.spec?.verifyChecks ?? []
    // R4b: task ghi file mà planner không khai verify plan — thêm file-exists
    // mặc định cho mỗi write để reviewer có bằng chứng verify (results=0 gây
    // verify-evidence-invalid fail-closed oan).
    const effectiveVerifyChecks = Array.isArray(verifyChecks) && verifyChecks.length > 0
      ? verifyChecks
      : (part.spec?.writes ?? []).filter((w) => w?.path).map((w) => ({ type: 'file-exists', path: w.path }))
    const taskId = `axio-${goal.goalId}-${part.name}`
    const task = {
      taskId,
      goalId: goal.goalId,
      name: part.name,
      kind: part.kind,
      executor: decision.chosen, // null ⇒ blocked ngay khi dispatch
      idempotencyKey: `axio:${goal.goalId}:${part.name}`,
      title: part.title ?? part.name,
      spec: part.spec ?? {},
      complexity: part.complexity ?? 'unknown',
      dependencies: Array.isArray(part.dependsOn) ? part.dependsOn.map(String) : [],
      status: decision.chosen === null ? 'blocked' : 'accepted',
      statusReason: decision.chosen === null ? decision.reason : null,
      attempts: 0,
      maxAttempts: part.maxAttempts ?? 2,
      sideEffects: [],
      budget: { tokenBudget: part.tokenBudget ?? null, usedTokens: null, tokensUnknown: true },
      verify: { checks: effectiveVerifyChecks, passed: null, ranAt: null, source: null },
      dsh: null,
      workspace: null,
      lease: null,
      verdict: null,
    }
    tasks.push(task)
    routeDecisions.push({
      at: now,
      taskId,
      ruleId: decision.ruleId,
      chosen: decision.chosen,
      fallback: decision.fallback,
      criteria: decision.criteria,
      verification: decision.verification,
      reason: decision.reason,
    })
  }
  return { tasks, routeDecisions }
}
