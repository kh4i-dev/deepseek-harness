// adapter-registry.js — G2 (REVIEW-12): Apps Center là bộ quản lý adapter THẬT.
//
// MỘT NGUỒN cho describe/probe/enable/disable của từng executor. Nguyên tắc:
//   - Describe đọc capability TỰ TUYÊN BỐ của executor (budgetCapability /
//     describeCapabilities) + catalog tĩnh; không bịa capability không có.
//   - Probe là phản hồi runtime THẬT (DSH spawn gate, dispatcher config);
//     probe không được thì báo UNKNOWN/UNSUPPORTED — không giả HEALTHY.
//   - Enable/disable là SỰ KIỆN journal (một writer qua engine.ev()) — state
//     sống sót restart bằng replay (cùng khuôn dispatchGate). Disable chỉ chặn
//     ADMISSION MỚI; task đang chạy không bị ngắt (operator stop riêng).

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
  antigravity: {
    kind: 'coding-cli',
    displayName: 'Antigravity CLI',
    description: 'Google Antigravity CLI (agy BYOA external coding agent)',
  },
})

/** Danh mục adapter đóng — id khớp executor id mà routeGoal/dispatchTask dùng. */
export const ADAPTER_IDS = Object.freeze(['dsh-agent-loop', 'axio-dispatcher', 'axio-core', ...BYOA_EXECUTORS])

/** Adapter id lạ ⇒ lỗi có cấu trúc (routes trả 404-equivalent, không crash Apps). */
export class UnknownAdapterError extends Error {
  constructor(message) { super(message); this.name = 'UnknownAdapterError'; this.code = 'adapter-unknown' }
}

/**
 * Replay trạng thái enable/disable từ journal — sự kiện SAU CÙNG id thắng.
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
 * @param {object|null} [o.executor] — executor instance của engine (dsh/dispatcher/BYOA).
 * @param {object|null} [o.engine] — optional BridgeEngine (used to inspect engine.executors for BYOA).
 * @param {boolean} o.disabled — trạng thái journal.
 * @param {{at: string|null, reason: string|null, seq: number|null}|null} o.disabledMeta
 * @returns {object} mô tả adapter (không chứa secret).
 */
export function describeAdapter({ id, executor = null, disabled, disabledMeta, engine = null }) {
  const byoaMeta = BYOA_META[id] ?? null
  const resolvedExecutor = executor ?? (byoaMeta ? engine?.executors?.get?.(id) ?? null : (id === 'axio-core' ? engine?.axioCore ?? null : null))
  const dshStatus = id === 'dsh-agent-loop' && engine ? dshAgentLoopAvailability(engine) : null
  const budget = resolvedExecutor?.budgetCapability ?? null
  const describe = typeof resolvedExecutor?.describeCapabilities === 'function' ? resolvedExecutor.describeCapabilities() : null
  const model = id === 'axio-dispatcher' || id === 'axio-core' ? resolvedExecutor?.modelIdentity ?? null : null
  return {
    id,
    kind: id === 'dsh-agent-loop' ? 'coding-cli'
      : id === 'axio-dispatcher' || id === 'axio-core' ? 'in-process-model-loop'
        : byoaMeta?.kind ?? 'unknown',
    displayName: id === 'dsh-agent-loop' ? 'DSH agent loop'
      : id === 'axio-dispatcher' ? 'Universal dispatcher'
        : id === 'axio-core' ? 'axio-core standalone loop'
          : resolvedExecutor?.label ?? byoaMeta?.displayName ?? id,
    description: id === 'dsh-agent-loop' ? 'DSH CLI headless (child process, real agent loop)'
      : id === 'axio-dispatcher' ? 'In-workspace NIM model + tool loop (AgentExecutionAdapter)'
        : id === 'axio-core' ? 'Standalone direct/orchestrated loop, đúng 3 primitive exec/run_plan/subloop (opt-in)'
          : byoaMeta?.description ?? null,
    ...(byoaMeta ? { binary: resolvedExecutor?.binary ?? null } : {}),
    available: dshStatus ? dshStatus.available : (resolvedExecutor ? resolvedExecutor.available !== false : false),
    configured: id === 'axio-dispatcher' || id === 'axio-core'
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
 * Single source for whether the dsh-agent-loop adapter is ready: a configured
 * CLI entry, a real worker model patch, and passing spawn isolation. Plain
 * executor doubles in tests without an explicit model signal stay usable.
 * @param {object} engine BridgeEngine with `dsh` executor and `isolation`.
 * @returns {{available: boolean, state: 'HEALTHY'|'OFFLINE'|'UNSUPPORTED', reason: string|null}}
 */
export function dshAgentLoopAvailability(engine) {
  const executor = engine?.dsh ?? null
  if (!executor || !executor.cliEntry) {
    return { available: false, state: 'UNSUPPORTED', reason: 'dsh executor is not configured' }
  }
  if (executor.modelConfigured === false) {
    return {
      available: false,
      state: 'OFFLINE',
      reason: executor.modelUnavailableReason ?? 'no real model configured for dsh-agent-loop: missing NIM API key (NENE_KEY_NVIDIA)',
    }
  }
  if (engine.isolation?.ok !== true) {
    return { available: false, state: 'OFFLINE', reason: 'isolation is not ok — spawn blocked' }
  }
  return { available: true, state: 'HEALTHY', reason: null }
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
    : id === 'axio-dispatcher' ? engine.dispatcher
      : id === 'axio-core' ? engine.axioCore : null
  if (id === 'dsh-agent-loop') {
    const status = dshAgentLoopAvailability(engine)
    if (status.available) {
      return {
        ok: true,
        state: 'HEALTHY',
        source: 'spawn gate config (cliEntry + isolation + worker model)',
        detail: `cliEntry=${String(executor.cliEntry)}; isolation ok; model patch configured; spawn probe deferred to dispatch`,
        measuredAt,
      }
    }
    return {
      ok: false,
      state: status.state === 'UNSUPPORTED' ? 'UNSUPPORTED' : 'OFFLINE',
      source: 'spawn gate config (cliEntry + isolation + worker model)',
      detail: status.reason,
      measuredAt,
    }
  }
  if (id === 'axio-dispatcher' || id === 'axio-core') {
    const source = id === 'axio-core' ? 'axio-core model config' : 'dispatcher model config'
    if (!executor || executor.available !== true) {
      return { ok: false, state: 'UNSUPPORTED', source, detail: 'no model key (AXIO_CORE_API_KEY/NENE_KEY_NVIDIA) — executor unavailable, no faux fallback', measuredAt }
    }
    const model = executor.modelIdentity
    return { ok: true, state: 'HEALTHY', source, detail: `model ${model?.model ?? 'unknown'} configured through NIM; the probe does not call it, to save quota`, measuredAt }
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
        detail: probe?.reason ?? `${id} CLI (${adapter.binary ?? id}) is not installed or failed --version`,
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
  throw new UnknownAdapterError(`unknown adapter: ${String(id)} — catalog: ${ADAPTER_IDS.join(', ')}`)
}
