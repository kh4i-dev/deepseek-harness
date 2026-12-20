// agent-execution-adapter.js — G1 (REVIEW-12) AgentExecutionAdapter contract.
//
// G1.2: một execution attempt có ĐÚNG MỘT authoritative loop owner. Adapter này
// là chủ vòng duy nhất cho đường 'axio-dispatcher' — bọc ToolDispatcher.runLoop
// và từ chối start lần hai khi vòng còn chạy (LoopOwnerError) — bằng chứng cấu
// trúc cho G1-A01 (không có nested loop song song cho cùng attempt).
// Capability metadata (G1 architectural decision): TỪNG capability khai
// supported/unsupported tường minh kèm lý do; khai thiếu/lạ là lỗi lúc dựng
// adapter (fail loud), không âm thầm bỏ qua. cancel() khai thật theo declaration
// — unsupported thì KHÔNG giả vờ hủy.
// Cancellation (G1.4): cơ chế DỪNG HỢP TÁC ở đây — requestCancel() yêu cầu vòng
// dừng tại ranh giới kế tiếp: KHÔNG bắt đầu model call/tool mới sau khi yêu
// cầu; call đang giữa chừng hoàn tất tự nhiên; tool_call đã phát mà chưa chạy
// bị BỎ (không side effect sau cancel), stoppedBy='cancelled'. Đường operator
// → plane (task.cancel) → bridge-engine → executor.requestCancel → đây ĐÃ
// WIRED (round 5); production khai cancellation supported với lý do trung thực.

export const AGENT_CAPABILITIES = Object.freeze([
  'nativeToolCalling',
  'streaming',
  'usageSignals',
  'permissionInterception',
  'cancellation',
  'sessionPersistence',
  'modelProviderSelection',
  'structuredExecutionEvents',
])

/** Capability khai thiếu/sai id ⇒ dựng adapter phải fail, không chạy với declaration lỏng. */
export class CapabilityDeclarationError extends Error {
  constructor(message) { super(message); this.name = 'CapabilityDeclarationError'; this.code = 'capability-declaration-invalid' }
}

/** Vòng đang chạy mà start lần hai ⇒ owner conflict (G1-A01 structural guard). */
export class LoopOwnerError extends Error {
  constructor(message) { super(message); this.name = 'LoopOwnerError'; this.code = 'loop-owner-conflict' }
}

/** runId theo một format duy nhất — engine và adapter cùng nguồn ID này. */
export function newRunId() {
  return `axio-run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Chuẩn hóa capability declarations thành danh sách ĐỦ 8 mục (thứ tự danh mục đóng).
 * @param {object} declarations — { capabilityId: { supported, reason } } cho ĐỦ AGENT_CAPABILITIES.
 * @returns {Array<{id: string, supported: boolean, reason: string|null}>}
 */
export function declareCapabilities(declarations) {
  if (declarations === null || typeof declarations !== 'object' || Array.isArray(declarations)) {
    throw new CapabilityDeclarationError('capability declarations phải là object { capabilityId: { supported, reason } }')
  }
  const unknown = Object.keys(declarations).filter((id) => !AGENT_CAPABILITIES.includes(id))
  if (unknown.length > 0) throw new CapabilityDeclarationError(`capability lạ: ${unknown.join(', ')} — danh mục đóng: ${AGENT_CAPABILITIES.join(', ')}`)
  const missing = AGENT_CAPABILITIES.filter((id) => !(id in declarations))
  if (missing.length > 0) throw new CapabilityDeclarationError(`capability chưa khai: ${missing.join(', ')}`)
  return AGENT_CAPABILITIES.map((id) => {
    const d = declarations[id]
    return { id, supported: d?.supported === true, reason: typeof d?.reason === 'string' && d.reason.length > 0 ? d.reason : null }
  })
}

/**
 * @param {object} o
 * @param {() => object} o.createDispatcher — dựng ToolDispatcher cho MỘT vòng
 *   (policy + adapters theo task); mỗi vòng một instance, adapter sở hữu vòng đời đó.
 * @param {object} o.capabilities — declarations ĐỦ 8 capability (see declareCapabilities).
 * @param {string} [o.executorId] — id executor sở hữu vòng (correlation G1.3);
 *   mặc định 'axio-dispatcher' vì adapter này gắn với đường dispatcher.
 * @param {(line: string) => void} [o.log]
 */
export function createDispatcherExecutionAdapter({ createDispatcher, capabilities, executorId = 'axio-dispatcher', log = () => {} }) {
  const declared = declareCapabilities(capabilities)
  let active = null // { loopId, attemptId, startedAt } — null khi không vòng nào đang chạy
  let lastLoopId = null // loopId vòng gần nhất (giữ cả khi vòng lỗi giữa chừng)
  let lastRun = null // run gần nhất (đã stamp correlation + capabilities)
  return {
    /** Capability metadata — mỗi mục kèm supported + lý do (G1: declaration bắt buộc). */
    describeCapabilities: () => declared.map((c) => ({ ...c })),
    get loopActive() { return active !== null },
    get loopId() { return active?.loopId ?? lastLoopId },
    /**
     * Chạy MỘT vòng hội thoại có tool — cấm vòng thứ hai trên cùng adapter khi
     * vòng trước chưa kết thúc. runId do caller (engine) cấp để correlation
     * goalId/taskId/attemptId khớp canonical journal; thiếu thì adapter tự cấp.
     */
    async start({ callModel, messages, maxTurns = 6, runId = null, attemptId = null, unfinished = null } = {}) {
      if (typeof callModel !== 'function') throw new TypeError('callModel phải là function')
      if (active !== null) {
        throw new LoopOwnerError(`loop ${active.loopId} (attempt ${active.attemptId ?? 'null'}) đang chạy — một attempt chỉ MỘT loop owner (G1.2/G1-A01)`)
      }
      const loopId = typeof runId === 'string' && runId.length > 0 ? runId : newRunId()
      const dispatcher = createDispatcher()
      lastLoopId = loopId
      active = { loopId, attemptId, startedAt: new Date().toISOString(), cancelRequested: false }
      log(`loop owner: ${loopId} attempt=${attemptId ?? 'null'}`)
      try {
        const run = await dispatcher.runLoop({ callModel, messages, maxTurns, unfinished, shouldStop: () => active?.cancelRequested === true })
        // Correlation G1.3: stamp bộ ID correlation vào từng receipt — runId/
        // attemptId (engine cấp), executorId (adapter sở hữu vòng), modelRequestId
        // (id model call phát ra tool_call, từ m1 của turn chứa receipt). Journal
        // qua engine.ev() là writer DUY NHẤT đưa chúng vào canonical events.
        for (const turn of run.turns) {
          for (const receipt of turn.receipts) {
            receipt.runId = loopId
            receipt.attemptId = attemptId ?? null
            receipt.executorId = executorId
            receipt.modelRequestId = turn.m1_api_accepted?.id ?? null
          }
        }
        lastRun = { ...run, loopId, attemptId, capabilities: declared }
        return lastRun
      } finally { active = null }
    },
    /**
     * usage() — nguồn cho contract usage(): tổng usage TỪNG call của vòng gần
     * nhất, usageSource là model response (m1), không đoán. Thiếu usage ở bất kỳ
     * turn nào ⇒ known=false (UNKNOWN — không bịa 0, đúng luật budget G1.4).
     */
    usage() {
      if (!lastRun) return { known: false, totalTokens: null, reason: 'chưa có vòng chạy nào', usageSource: null, turns: 0 }
      let total = 0
      let known = true
      for (const turn of lastRun.turns) {
        const t = turn.usage?.total_tokens ?? turn.usage?.totalTokens ?? null
        if (typeof t === 'number' && Number.isFinite(t) && t >= 0) total += t
        else known = false
      }
      return {
        known,
        totalTokens: known ? total : null,
        reason: known ? null : 'thiếu usage từ model response ở ít nhất một turn',
        usageSource: 'model response usage per call (m1_api_accepted.id gắn turn)',
        turns: lastRun.turns.length,
      }
    },
    /**
     * Yêu cầu dừng hợp tác vòng đang chạy (G1.4) — hiệu lực tại ranh giới kế
     * tiếp (trước model call/tool execute); đơn vị đang chạy hoàn tất. Đây là
     * primitive nội bộ; capability 'cancellation' hướng operator vẫn theo
     * declaration của caller cho tới khi đường wiring tồn tại.
     */
    requestCancel() {
      if (active === null) return { requested: false, reason: 'không có vòng đang chạy' }
      active.cancelRequested = true
      return { requested: true, loopId: active.loopId }
    },
    /** cancel() phản ánh đúng declaration — unsupported thì trả lời supported:false. */
    async cancel() {
      const c = declared.find((x) => x.id === 'cancellation')
      return c?.supported === true
        ? { supported: true }
        : { supported: false, reason: c?.reason ?? 'cancellation chưa được khai supported' }
    },
    /** dispose chỉ khi không vòng nào đang chạy — không giết vòng của attempt khác. */
    async dispose() {
      if (active !== null) throw new LoopOwnerError(`không dispose khi loop ${active.loopId} đang chạy`)
    },
  }
}
