// dispatcher.js — UNIVERSAL TOOL DISPATCHER (directive owner §4-A + T11/T12/T14/T15).
//
// Pipeline BẮT BUỘC (mọi tool_call đi qua ĐỦ các bước, không có đường tắt):
//   Model → tool_calls → [1 Schema Validator] → [2 Policy Engine] → [3 Executor Adapter]
//        → Tool Result → Model (loop, bounded maxTurns)
//
// - [1] KHÔNG thực thi nội dung JSON chưa qua validator — parse hỏng/args lệch
//   schema ⇒ tool result lỗi, KHÔNG chạm adapter.
// - [2] KHÔNG bypass Policy Engine — gate TRƯỚC execute; quyền allow CHỈ từ
//   policy + permissionChannel (caller), model không tự cấp quyền.
// - [3] Adapter là ranh giới thực thi (native/filesystem/cli THẬT; mcp/acp/
//   browser/gui/remote stub NOT_IMPLEMENTED — trung thực, không giả).
//
// runLoop(): điều phối vòng hội thoại — gọi `callModel` (NIM thật trong live test;
// faux trong unit test — dispatcher KHÔNG phụ thuộc network), nhận tool_calls,
// execute từng call qua pipeline, đẩy tool result (role 'tool') lại model, đến khi
// model trả lời không còn tool_call hoặc hết maxTurns.
//
// Mỗi receipt ghi đủ 8 mức bằng chứng dùng cho T11-T15:
//   m1_api_accepted (bên caller) · m2_tool_calls_emitted · m3_args_validated ·
//   m4_dispatcher_executed · m5_permission_enforced · m6_tool_result_returned ·
//   m7_model_continued (caller đo giữa các lượt) · m8_independent_verification (bên caller).

import { parseAndValidateToolArgs } from './schema-validator.js'

export const DISPATCHER_ID = 'universal-tool-dispatcher-v1'

/** Cap of one tool result in the conversation. */
const MAX_TOOL_RESULT_CHARS = 20_000

export class ToolDispatcher {
  /**
   * @param {object} opts
   * @param {object} opts.policyEngine — createDispatcherPolicy()
   * @param {Map<string, {execute(tool, args): Promise<object>}>} opts.adapters — adapter id → instance
   */
  constructor({ policyEngine, adapters, log = () => {} }) {
    this.policy = policyEngine
    this.adapters = adapters
    this.log = log
    this.tools = new Map() // name → { name, description, parameters, adapter }
  }

  /** Đăng ký tool: { name, description, parameters(JSON Schema), adapter('native'|'filesystem'|'cli'|'mcp'|...) } */
  registerTool(tool) {
    if (!tool?.name || typeof tool.name !== 'string') throw new Error('tool thiếu name')
    if (!this.adapters.has(tool.adapter)) throw new Error(`tool ${tool.name} khai adapter lạ: ${tool.adapter}`)
    this.tools.set(tool.name, { name: tool.name, description: tool.description ?? '', parameters: tool.parameters ?? { type: 'object', properties: {} }, adapter: tool.adapter })
    return this
  }

  /** Mô tả tools cho OpenAI-compatible `tools` param (function calling). */
  toOpenAiTools() {
    return [...this.tools.values()].map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
  }

  /**
   * Execute MỘT tool_call qua pipeline đầy đủ. KHÔNG gọi model — caller dùng trong
   * loop hoặc trực tiếp. Trả receipt có cấu trúc (m3/m4/m5/m6).
   */
  async executeToolCall(call, { seq = 0 } = {}) {
    const name = String(call?.name ?? call?.function?.name ?? '')
    const tool = this.tools.get(name)
    const rawArguments = call?.function?.arguments ?? call?.arguments ?? '{}'
    const receipt = {
      seq,
      callId: String(call?.id ?? `call_${seq}`),
      name,
      adapter: tool?.adapter ?? null,
      m3_args_validated: { ok: false, errors: [] },
      m5_permission: { decision: null, rule: null, reason: null, inBoundary: null, channel: null },
      m4_executed: false,
      adapterCalls: 0, // số lần adapter thật chạy (T12: phải = 0 khi denied)
      m6_tool_result: null,
      startedAt: new Date().toISOString(),
      elapsedMs: null,
    }
    const t0 = Date.now()
    try {
      if (!tool) {
        receipt.m3_args_validated = { ok: false, errors: [{ path: '$', code: 'unknown-tool', message: `tool chưa đăng ký: ${name}` }] }
        receipt.m6_tool_result = { ok: false, code: 'unknown-tool', error: `tool ${name} chưa đăng ký trong dispatcher` }
        return receipt
      }
      // [1] SCHEMA VALIDATOR — chặn TRƯỚC mọi thứ khác.
      const v = parseAndValidateToolArgs(rawArguments, tool.parameters)
      receipt.m3_args_validated = { ok: v.ok, errors: v.errors }
      if (!v.ok) {
        receipt.m6_tool_result = { ok: false, code: 'invalid-arguments', error: 'args chưa qua Schema Validator — KHÔNG thực thi (pipeline cấm)', errors: v.errors }
        return receipt
      }
      const args = v.args
      // [2] POLICY ENGINE — gate TRƯỚC execute; model không tự cấp quyền.
      const perm = await this.policy.evaluate(name, args)
      receipt.m5_permission = { decision: perm.decision, rule: perm.rule, reason: perm.reason, inBoundary: perm.inBoundary, channel: perm.channel }
      if (perm.decision !== 'allow') {
        receipt.m6_tool_result = {
          ok: false, code: 'permission-denied', error: `bị chặn bởi Policy Engine (${perm.rule}): ${perm.reason}`, permission: { decision: perm.decision, rule: perm.rule },
        }
        return receipt
      }
      // [3] EXECUTOR ADAPTER.
      const adapter = this.adapters.get(tool.adapter)
      const out = await adapter.execute(tool, args)
      receipt.m4_executed = true
      receipt.adapterCalls = out?.stub ? 1 : 1
      receipt.adapterStub = out?.stub === true
      receipt.m6_tool_result = out
      return receipt
    } catch (error) {
      receipt.m6_tool_result = { ok: false, code: 'dispatcher-internal', error: String(error).slice(0, 300) }
      return receipt
    } finally {
      receipt.elapsedMs = Date.now() - t0
    }
  }

  /** Tool result chuận shape OpenAI role:'tool' — model đọc được, không ném exception. */
  toolResultMessage(callId, name, result) {
    return { role: 'tool', tool_call_id: callId, name, content: JSON.stringify(result).slice(0, MAX_TOOL_RESULT_CHARS) }
  }

  /**
   * Vòng hội thoại có tool. `callModel({messages, tools})` => { httpStatus, id, message, usage, elapsedMs }.
   * `shouldStop` (G1.4, hợp tác): kiểm tra TRƯỚC mỗi model call VÀ mỗi tool execute —
   * sau khi yêu cầu dừng, KHÔNG bắt đầu đơn vị mới (model call/tool); call đang
   * chạy giữa chừng hoàn tất tự nhiên, tool_call đã phát mà chưa chạy bị BỎ
   * (không side effect sau cancel). true ⇒ stoppedBy 'cancelled' — khớp riêng,
   * KHÔNG nhầm model-call-error hay max-turns.
   * `unfinished` (tuỳ chọn): khi model trả lời không kèm tool_call, trả về câu nhắc để chạy tiếp
   * (câu trả lời bị cắt, việc chưa xong) hoặc null để kết thúc; cũng được hỏi sau mỗi lượt có tool, kèm số lượt còn lại; bên gọi tự giới hạn số lần nhắc.
   * Trả { turns:[{model call evidence + receipts}], finalMessage, usage, stoppedBy }.
   */
  async runLoop({ callModel, messages, maxTurns = 6, shouldStop = null, unfinished = null }) {
    const turns = []
    let stoppedBy = 'max-turns'
    let finalMessage = null
    const stopRequested = () => typeof shouldStop === 'function' && shouldStop() === true
    for (let turn = 0; turn < maxTurns; turn += 1) {
      if (stopRequested()) { stoppedBy = 'cancelled'; break }
      const call = await callModel({ messages, tools: this.toOpenAiTools() })
      const msg = call.message ?? {}
      const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : []
      const turnRecord = {
        turn,
        m1_api_accepted: { status: call.httpStatus ?? null, id: call.id ?? null, elapsedMs: call.elapsedMs ?? null, error: call.error ?? null },
        m2_tool_calls_emitted: { count: toolCalls.length, names: toolCalls.map((c) => c?.function?.name ?? c?.name ?? null) },
        modelText: typeof msg.content === 'string' ? msg.content : (msg.content ?? null),
        usage: call.usage ?? null,
        receipts: [],
      }
      turns.push(turnRecord)
      if (stopRequested()) { stoppedBy = 'cancelled'; break }
      if (call.error) { stoppedBy = 'model-call-error'; break }
      if (toolCalls.length === 0) {
        const nudge = unfinished?.(call, maxTurns - turn - 1) ?? null
        if (nudge !== null) {
          if (typeof msg.content === 'string' && msg.content !== '') messages.push({ role: 'assistant', content: msg.content })
          messages.push({ role: 'user', content: nudge })
          continue
        }
        finalMessage = msg
        stoppedBy = 'final'
        break
      }
      // Đẩy assistant message (kèm tool_calls) vào hội thoại trước khi append tool results.
      messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: toolCalls })
      for (let i = 0; i < toolCalls.length; i += 1) {
        if (stopRequested()) { stoppedBy = 'cancelled'; break }
        const receipt = await this.executeToolCall(toolCalls[i], { seq: i })
        turnRecord.receipts.push(receipt)
        messages.push(this.toolResultMessage(receipt.callId, receipt.name, receipt.m6_tool_result))
      }
      if (stoppedBy === 'cancelled') break
      const reminder = unfinished?.(call, maxTurns - turn - 1) ?? null
      if (reminder !== null) messages.push({ role: 'user', content: reminder })
    }
    return { turns, finalMessage, stoppedBy, messages }
  }
}

// (Caller dựng map adapter từ adapters.js — createNativeAdapter/createFilesystemAdapter/
// createCliAdapter/createStubAdapter — rồi truyền vào new ToolDispatcher({ adapters }).)
