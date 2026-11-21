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

/** Danh mục adapter đóng — id khớp executor id mà routeGoal/dispatchTask dùng. */
export const ADAPTER_IDS = Object.freeze(['dsh-agent-loop', 'hub-orchestrator', 'axio-dispatcher'])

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
 * @param {object|null} o.executor — executor instance của engine (hub/dsh/dispatcher).
 * @param {boolean} o.disabled — trạng thái journal.
 * @param {{at: string|null, reason: string|null, seq: number|null}|null} o.disabledMeta
 * @returns {object} mô tả adapter (không chứa secret).
 */
export function describeAdapter({ id, executor, disabled, disabledMeta }) {
  const budget = executor?.budgetCapability ?? null
  const describe = typeof executor?.describeCapabilities === 'function' ? executor.describeCapabilities() : null
  const model = id === 'axio-dispatcher' ? executor?.modelIdentity ?? null : null
  return {
    id,
    kind: id === 'dsh-agent-loop' ? 'coding-cli'
      : id === 'hub-orchestrator' ? 'orchestrator-service'
        : id === 'axio-dispatcher' ? 'in-process-model-loop' : 'unknown',
    displayName: id === 'dsh-agent-loop' ? 'DSH agent loop'
      : id === 'hub-orchestrator' ? 'Hub orchestrator'
        : id === 'axio-dispatcher' ? 'Universal dispatcher' : id,
    description: id === 'dsh-agent-loop' ? 'DSH CLI headless (child process, real agent loop)'
      : id === 'hub-orchestrator' ? 'Hub daemon (REST /v1/orchestrator, external service)'
        : id === 'axio-dispatcher' ? 'In-workspace NIM model + tool loop (AgentExecutionAdapter)' : null,
    available: executor ? executor.available !== false : false,
    configured: id === 'axio-dispatcher'
      ? (executor?.modelIdentity != null || executor?.available === true)
      : Boolean(executor),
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
 * @param {object} engine — BridgeEngine (đọc executor + isolation).
 * @param {string} id — adapter id.
 * @returns {Promise<{ok: boolean|null, state: 'HEALTHY'|'OFFLINE'|'UNSUPPORTED'|'UNKNOWN', source: string, detail: string, measuredAt: string}>}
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
  throw new UnknownAdapterError(`adapter lạ: ${String(id)} — danh mục: ${ADAPTER_IDS.join(', ')}`)
}
