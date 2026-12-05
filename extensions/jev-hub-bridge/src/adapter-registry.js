// adapter-registry.js — G2 (REVIEW-12): Apps Center là bộ quản lý adapter THẬT.
//
// MỘT NGUỒN cho describe/probe/enable/disable của từng executor. Nguyên tắc:
//   - Describe đọc capability TỰ TUYÊN BỐ của executor (budgetCapability /
//     describeCapabilities) + catalog tĩnh; không bịa capability không có.
//   - Probe là phản hồi runtime THẬT (hub health, DSH spawn gate, dispatcher
//     config); probe không được thì báo UNKNOWN — không giả HEALTHY.
//   - Enable/disable là SỰ KIỆN journal (một writer qua engine.ev()) — state
//     sống sót restart bằng replay (cùng khuôn dispatchGate). Disable chỉ chặn
//     ADMISSION MỚI; task đang chạy không bị ngắt (operator stop riêng).
//   - UNKNOWN ≠ OFFLINE ≠ UNSUPPORTED ≠ HEALTHY: bốn trạng thái phân biệt,
//     mỗi cái kèm nguồn (source) và thời điểm đo (measuredAt).

import { BYOA_EXECUTORS } from './contract.js'

const BYOA_META = Object.freeze({
  'claude-code': {
    kind: 'coding-cli',
    displayName: 'Claude Code CLI',
    description: 'Anthropic Claude Code CLI (BYOA external coding agent)',
  },
  codex: {
    kind: 'coding-cli',
    displayName: 'Codex CLI',
    description: 'OpenAI Codex CLI (BYOA external coding agent)',
  },
  opencode: {
    kind: 'coding-cli',
    displayName: 'OpenCode CLI',
    description: 'OpenCode CLI (BYOA external coding agent)',
  },
  'gemini-cli': {
    kind: 'coding-cli',
    displayName: 'Gemini CLI',
    description: 'Google Gemini CLI (BYOA external coding agent)',
  },
})

/** Danh mục adapter đóng — id khớp executor id mà routeGoal/dispatchTask dùng. */
export const ADAPTER_IDS = Object.freeze(['dsh-agent-loop', 'hub-orchestrator', 'axio-dispatcher', ...BYOA_EXECUTORS])

/** Adapter id lạ ⇒ lỗi có cấu trúc (routes trả 404-equivalent, không crash Apps). */
export class UnknownAdapterError extends Error {
  constructor(message) { super(message); this.name = 'UnknownAdapterError'; this.code = 'adapter-unknown' }
}

/**
 * Replay trạng thái enable/disable từ journal — sự kiện SAO CÙNG id thắng.
 * @param {Array} events — canonical events (seq tăng dần).
 * @returns {Map<string, {disabled: boolean, at: string|null, seq: number|null, reason: string|null, requestId: string|null}>}
 */
export function adapterDisabledState(events) {
  const state = new Map()
  for (const e of Array.isArray(events) ? events : []) {
    const id = e?.payload?.adapterId
    if (typeof id !== 'string') continue
    if (e.type === 'axio.adapter.disabled') {
      state.set(id, { disabled: true, at: e.at ?? null, seq: e.seq ?? null, reason: e.payload?.reason ?? null, requestId: e.payload?.requestId ?? null })
    } else if (e.type === 'axio.adapter.enabled') {
      state.set(id, { disabled: false, at: e.at ?? null, seq: e.seq ?? null, reason: null, requestId: e.payload?.requestId ?? null })
    }
  }
  return state
}

/**
 * Describe MỘT adapter — metadata trung thực từ executor + catalog route.
 * @param {object} o
 * @param {string} o.id — adapter id (ADAPTER_IDS).
 * @param {object|null} [o.executor] — executor instance của engine (hub/dsh/dispatcher/BYOA).
 * @param {object|null} [o.engine] — optional BridgeEngine (used to inspect engine.executors for BYOA).
 * @param {boolean} o.disabled — trạng thái journal.
 * @param {{at: string|null, reason: string|null, seq: number|null}|null} o.disabledMeta
 * @returns {object} mô tả adapter (không chứa secret).
 */
export function describeAdapter({ id, executor = null, disabled, disabledMeta, engine = null }) {
  const byoaMeta = BYOA_META[id] ?? null
  const resolvedExecutor = executor ?? (byoaMeta ? engine?.executors?.get?.(id) ?? null : null)
  const budget = resolvedExecutor?.budgetCapability ?? null
  const describe = typeof resolvedExecutor?.describeCapabilities === 'function' ? resolvedExecutor.describeCapabilities() : null
  const model = id === 'axio-dispatcher' ? resolvedExecutor?.modelIdentity ?? null : null
  return {
    id,
    kind: id === 'dsh-agent-loop' ? 'coding-cli'
      : id === 'hub-orchestrator' ? 'orchestrator-service'
        : id === 'axio-dispatcher' ? 'in-process-model-loop'
          : byoaMeta?.kind ?? 'unknown',
    displayName: id === 'dsh-agent-loop' ? 'DSH agent loop'
      : id === 'hub-orchestrator' ? 'Hub orchestrator'
        : id === 'axio-dispatcher' ? 'Universal dispatcher'
          : resolvedExecutor?.label ?? byoaMeta?.displayName ?? id,
    description: id === 'dsh-agent-loop' ? 'DSH CLI headless (child process, real agent loop)'
      : id === 'hub-orchestrator' ? 'Hub daemon (REST /v1/orchestrator, external service)'
        : id === 'axio-dispatcher' ? 'In-workspace NIM model + tool loop (AgentExecutionAdapter)'
          : byoaMeta?.description ?? null,
    ...(byoaMeta ? { binary: resolvedExecutor?.binary ?? null } : {}),
    available: resolvedExecutor ? resolvedExecutor.available !== false : false,
    configured: id === 'axio-dispatcher'
      ? (resolvedExecutor?.modelIdentity != null || resolvedExecutor?.available === true)
      : Boolean(resolvedExecutor),
    model: model,
    budget: budget ? { hardCap: budget.hardCap === true, usageSignal: budget.usageSignal === true, reason: budget.reason ?? null } : null,
    capabilities: describe,
    disabled: disabled === true,
    disabledReason: disabled === true ? disabledMeta?.reason ?? null : null,
    disabledAt: disabled === true ? disabledMeta?.at ?? null : null,
  }
}

/**
 * Probe runtime THẬT của một adapter — không ném; lỗi probe là kết quả trung thực.
 * @param {object} engine — BridgeEngine (đọc executor + isolation + executors registry).
 * @param {string} id — adapter id.
 * @returns {Promise<{ok: boolean|null, state: 'HEALTHY'|'OFFLINE'|'UNSUPPORTED'|'UNKNOWN', source: string, detail: string, measuredAt: string, version?: string|null, binaryPath?: string|null}>}
 */
export async function probeAdapter(engine, id) {
  const measuredAt = new Date().toISOString()
  const executor = id === 'dsh-agent-loop' ? engine.dsh
    : id === 'hub-orchestrator' ? engine.hub
      : id === 'axio-dispatcher' ? engine.dispatcher : null
  if (id === 'hub-orchestrator') {
    try {
      await engine.hub.health()
      return { ok: true, state: 'HEALTHY', source: 'hub.health() probe', detail: 'hub answered its health check', measuredAt }
    } catch (error) {
      return { ok: false, state: 'OFFLINE', source: 'hub.health() probe', detail: String(error?.message ?? error).slice(0, 200), measuredAt }
    }
  }
  if (id === 'dsh-agent-loop') {
    const ok = Boolean(executor && executor.cliEntry) && engine.isolation?.ok === true
    return ok
      ? { ok: true, state: 'HEALTHY', source: 'spawn gate config (cliEntry + isolation)', detail: `cliEntry=${String(executor.cliEntry)}; isolation ok; spawn probe deferred to dispatch`, measuredAt }
      : { ok: false, state: executor ? 'OFFLINE' : 'UNSUPPORTED', source: 'spawn gate config (cliEntry + isolation)', detail: executor ? 'isolation chưa ok — spawn bị chặn' : 'dsh executor không được cấu hình', measuredAt }
  }
  if (id === 'axio-dispatcher') {
    if (!executor || executor.available !== true) {
      return { ok: false, state: 'UNSUPPORTED', source: 'dispatcher model config', detail: 'không có model key (NENE_KEY_NVIDIA) — executor unavailable, không faux', measuredAt }
    }
    const model = executor.modelIdentity
    return { ok: true, state: 'HEALTHY', source: 'dispatcher model config', detail: `model ${model?.model ?? 'unknown'} cấu hình qua NIM; live ping không chạy trong probe (tránh tốn quota)`, measuredAt }
  }
  if (BYOA_META[id]) {
    const adapter = engine?.executors?.get?.(id) ?? null
    if (!adapter || typeof adapter.detect !== 'function') {
      return {
        ok: false,
        state: 'OFFLINE',
        source: `executorRegistry.get(${id})`,
        detail: `${id} adapter is not registered or not installed`,
        version: null,
        binaryPath: null,
        measuredAt,
      }
    }
    try {
      const probe = await adapter.detect()
      if (probe?.available === true) {
        const version = probe.version ?? null
        const binaryPath = probe.binaryPath ?? null
        const detail = [version ? `version=${version}` : null, binaryPath ? `binaryPath=${binaryPath}` : null]
          .filter(Boolean)
          .join('; ') || `${id} CLI detected`
        return { ok: true, state: 'HEALTHY', source: `${id}.detect()`, detail, version, binaryPath, measuredAt }
      }
      return {
        ok: false,
        state: 'OFFLINE',
        source: `${id}.detect()`,
        detail: `${id} CLI (${adapter.binary ?? id}) is not installed or failed --version`,
        version: probe?.version ?? null,
        binaryPath: probe?.binaryPath ?? null,
        measuredAt,
      }
    } catch (error) {
      return {
        ok: false,
        state: 'OFFLINE',
        source: `${id}.detect()`,
        detail: String(error?.message ?? error).slice(0, 200),
        version: null,
        binaryPath: null,
        measuredAt,
      }
    }
  }
  throw new UnknownAdapterError(`adapter lạ: ${String(id)} — danh mục: ${ADAPTER_IDS.join(', ')}`)
}
