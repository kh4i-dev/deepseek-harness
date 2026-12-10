// axio-dispatcher.js — EXECUTOR "axio-dispatcher": universal dispatcher vào
// application path (ChatGPT REVIEW-11 Q3 — vertical slice P2).
//
// Một task do executor này chạy đi đúng pipeline BẮT BUỘC của dispatcher:
//   Model (NIM thật khi có key; KHÔNG faux trong live) → tool_calls
//   → Schema Validator → Policy Engine → Executor Adapter (filesystem THẬT)
//   → Tool Result → Model (loop, bounded maxTurns + tokenBudget).
//
// KHÔNG fallback faux: thiếu model key ⇒ executor unavailable (router chặn,
// task blocked có verdict rõ) — trung thực thay vì giả vờ chạy thật.
// Ranh giới: policy là MỘT nguồn (policy.js qua engine); dispatcher policy gate
// TRƯỚC + filesystem adapter gate LẠI (phòng thủ sâu, đúng khuôn GATE 2.1).
// Usage: NIM trả usage từng call ⇒ usedTokens đếm THẬT; chạm tokenBudget ⇒
// dừng TRƯỚC call tiếp theo; không bảo đảm giới hạn request đang chạy.

import path from 'node:path'
import { ToolDispatcher } from './dispatcher/dispatcher.js'
import { createDispatcherPolicy } from './dispatcher/policy-engine.js'
import { createFilesystemAdapter } from './dispatcher/adapters.js'
import { createDispatcherExecutionAdapter, declareCapabilities } from './dispatcher/agent-execution-adapter.js'
import { NimClient, nimCallModel } from './nim-client.js'
import { ROOT_KINDS, toLongPath, withinDir } from './policy.js'

function scopePolicyToDir(basePolicy, workDir) {
  const dirNorm = toLongPath(workDir).toLowerCase()
  const roots = Array.isArray(basePolicy?.roots) ? basePolicy.roots : []
  if (roots.some((r) => withinDir(dirNorm, r.root))) return basePolicy
  return {
    mode: basePolicy?.mode ?? 'deny',
    roots: [...roots, { kind: ROOT_KINDS.WORKSPACE, root: dirNorm }],
  }
}

// G1 capability metadata (REVIEW-12) cho đường axio-dispatcher: khai ĐỦ 8
// capability; unsupported phải khai thật — không quảng cáo streaming/cancel/
// session persistence mà runtime không có. declareCapabilities fail loud khi
// thiếu/lạ nên declaration này là bắt buộc, không trang trí.
export const DISPATCHER_EXECUTION_CAPABILITIES = {
  nativeToolCalling: { supported: true, reason: 'model phát OpenAI tool_calls; pipeline validate → policy → adapter thực thi trong tiến trình bridge' },
  streaming: { supported: false, reason: 'NimClient là request/response, không streaming' },
  usageSignals: { supported: true, reason: 'NIM trả usage mỗi call; budget dừng TRƯỚC call tiếp theo khi chạm ngưỡng' },
  permissionInterception: { supported: true, reason: 'Policy Engine gate TRƯỚC adapter execute; model không tự cấp quyền' },
  cancellation: { supported: true, reason: 'hợp tác (G1.4): sau yêu cầu cancel KHÔNG bắt đầu unit mới (model call/tool); call đang giữa chừng hoàn tất; vòng kết thúc stoppedBy cancelled ⇒ task blocked cancelled-by-operator' },
  sessionPersistence: { supported: false, reason: 'transcript chỉ tồn tại trong bộ nhớ của vòng; receipts vào journal qua engine (một writer)' },
  modelProviderSelection: { supported: true, reason: 'NimClient cấu hình model qua env AXIO_DISPATCHER_MODEL' },
  structuredExecutionEvents: { supported: true, reason: 'receipts m1–m6 + axio.dispatcher.run qua engine.ev() — không writer thứ hai' },
}

const FS_TOOLS = [
  {
    name: 'fs_write',
    description: 'Ghi một file văn bản vào workspace của task. Chỉ path tương đối trong workspace.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'đường dẫn tương đối trong workspace' },
        content: { type: 'string', description: 'nội dung văn bản đầy đủ của file' },
      },
      required: ['file_path', 'content'],
    },
    adapter: 'filesystem',
  },
  {
    name: 'fs_read',
    description: 'Đọc một file văn bản trong workspace.',
    parameters: {
      type: 'object',
      properties: { file_path: { type: 'string', description: 'đường dẫn tương đối trong workspace' } },
      required: ['file_path'],
    },
    adapter: 'filesystem',
  },
  {
    name: 'fs_list',
    description: 'Liệt kê file trong một thư mục của workspace.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'thư mục tương đối trong workspace (mặc định: workspace root)' } },
    },
    adapter: 'filesystem',
  },
]

const SWARM_TOOLS = [
  {
    name: 'swarm_post',
    description: 'Đăng tin nhắn lên Swarm Shared Board của goal hiện tại để thông báo DOM IDs, exports hoặc hợp đồng API cho các worker khác.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'Tên subtask nhận hoặc "all" (mặc định: "all")' },
        topic: { type: 'string', description: 'Chủ đề ngắn (mặc định: "contract")' },
        body: { type: 'string', description: 'Nội dung hợp đồng hoặc thông tin chia sẻ cho đồng đội' },
      },
      required: ['body'],
    },
    adapter: 'swarm',
  },
  {
    name: 'swarm_read',
    description: 'Đọc các tin nhắn từ Swarm Shared Board của goal hiện tại do các worker khác gửi.',
    parameters: {
      type: 'object',
      properties: {
        sinceSeq: { type: 'number', description: 'Chỉ đọc các tin nhắn sau event seq này (mặc định: 0)' },
      },
    },
    adapter: 'swarm',
  },
]

function createSwarmToolAdapter({ swarm, task }) {
  return {
    id: 'swarm',
    async execute(tool, args) {
      const toolName = typeof tool === 'string' ? tool : tool?.name
      try {
        if (toolName === 'swarm_post') {
          const res = swarm.post({
            goalId: task.goalId,
            taskId: task.taskId,
            from: task.name ?? task.taskId,
            to: args?.to ?? 'all',
            topic: args?.topic ?? 'contract',
            body: String(args?.body ?? ''),
          })
          return { ok: true, seq: res.seq, message: res.message }
        }
        if (toolName === 'swarm_read') {
          const res = swarm.read({
            goalId: task.goalId,
            sinceSeq: Number(args?.sinceSeq ?? 0),
            to: task.name ?? null,
          })
          return { ok: res.ok !== false, headSeq: res.headSeq, messages: res.messages }
        }
        return { ok: false, code: 'UNKNOWN_SWARM_TOOL', error: `unknown swarm tool ${toolName}` }
      } catch (error) {
        return { ok: false, code: 'SWARM_ERROR', error: String(error?.message ?? error) }
      }
    },
  }
}

export class DispatcherExecutor {
  /**
   * @param {object} o
   * @param {{mode:string, roots:Array<{kind:string,root:string}>, workspaceDir?:string}} o.policy — config từ resolvePolicyConfig (MỘT nguồn với engine).
   * @param {string} o.workDir — workspace của task (cùng gốc verify/review đọc).
   * @param {object|null} o.nim — NimClient đã cấu hình key; null ⇒ executor unavailable.
   * @param {Function|null} [o.callModel] — seam test: thay NIM bằng callModel giả
   *   (cùng shape { httpStatus, id, message, usage, elapsedMs }). Production
   *   KHÔNG bao giờ truyền — chỉ unit test loop với model deterministic.
   * @param {(line: string) => void} [o.log]
   */
  constructor({ policy, workDir, nim = null, callModel = null, maxTokens = 8192, log = () => {} }) {
    this.policy = policy
    this.workDir = workDir
    this.nim = nim
    this.callModel = callModel
    this.maxTokens = maxTokens
    this.log = log
    this.activeRuns = new Map() // taskId → execution adapter của vòng đang chạy (G1.4 cancel seam)
    this._nimByModel = new Map()
    this._nimCacheStats = { hits: 0, misses: 0 }
  }

  /** Resolve or reuse a cached NimClient for any model ID without logging credentials. */
  #nimClientForModel(requested) {
    if (this.nim === null) return null
    const id = typeof requested === 'string' ? requested.trim() : ''
    if (!id) return null
    if (id === this.nim.model) {
      this._nimCacheStats.hits += 1
      return this.nim
    }
    let client = this._nimByModel.get(id)
    if (!client) {
      this._nimCacheStats.misses += 1
      client = new NimClient({
        apiKey: this.nim.apiKey,
        baseUrl: this.nim.baseUrl,
        model: id,
        timeoutMs: this.nim.timeoutMs,
        maxRetries: this.nim.maxRetries,
        maxConcurrent: this.nim.maxConcurrent,
        circuitThreshold: this.nim.circuitThreshold,
        log: this.log,
      })
      this._nimByModel.set(id, client)
    } else {
      this._nimCacheStats.hits += 1
    }
    return client
  }

  /** Get NimClient cache hit rate statistics. */
  getNimCacheStats() {
    const total = this._nimCacheStats.hits + this._nimCacheStats.misses
    return {
      hits: this._nimCacheStats.hits,
      misses: this._nimCacheStats.misses,
      totalRequests: total,
      hitRate: total > 0 ? this._nimCacheStats.hits / total : 0,
      cachedModels: [...this._nimByModel.keys()],
    }
  }

  /** Resolve or reuse a cached NimClient for any model ID (public API for planner). */
  getNimClientForModel(requested) {
    return this.#nimClientForModel(requested)
  }

  /** Resolve a NimClient for the task's requested model. */
  #nimClientForTask(task) {
    return this.#nimClientForModel(task?.spec?.dispatcher?.model ?? task?.spec?.model)
  }

  /** Router chỉ chọn executor này khi có model thật; KHÔNG faux fallback. */
  get available() {
    return this.nim !== null || this.callModel !== null
  }

  /** Configured model identity for durable run evidence; injected test callers have no provider identity. */
  get modelIdentity() {
    return this.nim === null ? null : { provider: 'nvidia-nim', model: this.nim.model }
  }

  /**
   * G2: capability metadata cho adapter registry — chuận hoá bảng khai báo tĩnh
   * thành danh sách ĐỦ 8 mục (fail loud khi thiếu/lạ), cùng nguồn với adapter.
   */
  describeCapabilities() {
    return declareCapabilities(DISPATCHER_EXECUTION_CAPABILITIES)
  }

  /**
   * P2-08 runtime: loop đếm usage từng call (NIM trả usage) và dừng TRƯỚC call
   * tiếp theo khi chạm tokenBudget ⇒ không bảo đảm hard cap cho request đang chạy; không có model ⇒ không
   * usage ⇒ usageSignal false (trung thực, không quảng cáo enforce ảo).
   */
  get budgetCapability() {
    return {
      hardCap: false,
      usageSignal: this.nim !== null || this.callModel !== null,
      reason: 'measured usage stops subsequent calls at the budget; an in-flight request can exceed it because input tokens are not reserved',
    }
  }

  async dispose() { /* in-process executor: không có process con nào sở hữu */ }

  /**
   * G1.4 cancel seam: yêu cầu dừng hợp tác vòng ĐANG CHẠY của task — đường
   * operator → command plane (`task.cancel`) → bridge-engine port → đây →
   * adapter.requestCancel(). Vòng dừng tại ranh giới kế tiếp (KHÔNG unit mới);
   * run trả stoppedBy 'cancelled' và engine kết thúc task blocked
   * 'cancelled by operator'. Không vòng đang chạy ⇒ requested:false có lý do.
   */
  requestCancel(taskId) {
    const execution = this.activeRuns.get(taskId)
    if (!execution) return { requested: false, reason: `no active dispatcher run for task ${String(taskId)}` }
    return execution.requestCancel()
  }

  /**
   * Chạy vòng model/tool cho task. Caller (engine) đã gate permission theo
   * spec.writes + snapshot inventory; executor chạy trong CÙNG workspace nên
   * verify/review đọc được artifact.
   * G1.2: vòng chạy DƯỚI AgentExecutionAdapter — một attempt chỉ một loop owner
   * (start lần hai khi vòng đang chạy ⇒ LoopOwnerError); runId do engine cấp để
   * correlation khớp canonical journal (G1.3).
   * @param {object} task
   * @param {{runId?: string|null, cwd?: string|null, policy?: object|null}} [ids] — correlation + per-task workspace cwd do engine cấp.
   * @returns {Promise<{ok: boolean, runId: string|null, stoppedBy: string, usedTokens: number|null, turns: number, toolCalls: number, receipts: Array, finalText: string|null, error: string|null}>}
   */
  async execute(task, { runId = null, cwd = null, policy = null, swarm = null } = {}) {
    if (this.nim === null && this.callModel === null) return { ok: false, runId: null, stoppedBy: 'unavailable', usedTokens: 0, turns: 0, toolCalls: 0, receipts: [], finalText: null, error: 'axio-dispatcher không có model: thiếu NIM key (không fallback faux)' }
    const workDir = cwd ? path.resolve(cwd) : this.workDir
    const effectivePolicy = policy ?? (cwd ? scopePolicyToDir(this.policy, workDir) : this.policy)
    const execution = createDispatcherExecutionAdapter({
      createDispatcher: () => {
        const adapters = new Map([['filesystem', createFilesystemAdapter({ policy: effectivePolicy, workspaceDir: workDir })]])
        if (swarm) adapters.set('swarm', createSwarmToolAdapter({ swarm, task }))
        const dispatcher = new ToolDispatcher({
          policyEngine: createDispatcherPolicy({ policy: effectivePolicy, workspaceDir: workDir, writeApproval: 'allow' }),
          adapters,
          log: this.log,
        })
        for (const tool of FS_TOOLS) dispatcher.registerTool(tool)
        if (swarm) for (const tool of SWARM_TOOLS) dispatcher.registerTool(tool)
        return dispatcher
      },
      capabilities: DISPATCHER_EXECUTION_CAPABILITIES,
      log: this.log,
    })

    const nimForTask = this.#nimClientForTask(task)
    const tokenBudget = typeof task.budget?.tokenBudget === 'number' ? task.budget.tokenBudget : null
    const maxTokens = task.spec?.dispatcher?.maxTokens ?? this.maxTokens
    const callTimeoutMs = Number.isInteger(task.spec?.dispatcher?.callTimeoutMs) && task.spec.dispatcher.callTimeoutMs > 0
      ? task.spec.dispatcher.callTimeoutMs
      : undefined
    const primaryModel = nimForTask?.model ?? this.nim?.model ?? task?.spec?.dispatcher?.model ?? null
    const rawFallbacks = Array.isArray(task.spec?.dispatcher?.fallbackModels) ? task.spec.dispatcher.fallbackModels : []
    const modelOrder = primaryModel
      ? [primaryModel, ...new Set(rawFallbacks.map((m) => (typeof m === 'string' ? m.trim() : '')).filter((m) => m && m !== primaryModel))]
      : []
    let activeIdx = 0
    let usedTokens = 0
    let usageKnown = true
    let returnedModel = primaryModel
    let budgetStopped = false

    const invokeModel = (client, modelId, input) => {
      if (this.callModel) {
        return this.callModel({ ...input, model: modelId })
      }
      return nimCallModel(client, { maxTokens, temperature: 0.2, timeoutMs: callTimeoutMs })(input)
    }

    const recordUsage = (call, { allowUnknownOnError = false } = {}) => {
      if (typeof call?.model === 'string' && call.model.trim() !== '') returnedModel = call.model
      const total = (call?.usage?.total_tokens ?? call?.usage?.totalTokens ?? null)
      if (typeof total === 'number' && Number.isFinite(total) && total >= 0) usedTokens += total
      else if (!(allowUnknownOnError && call?.error)) usageKnown = false
    }

    const callModel = async (input) => {
      // P2-08 hard cap runtime: chặn TRƯỚC call khi đã chạm ngân sách — không
      // úp mở "đã truyền xuống"; usage đã đo THẬT từ model response.
      if (tokenBudget !== null && (!usageKnown || usedTokens >= tokenBudget)) {
        budgetStopped = true
        return { httpStatus: null, id: null, message: {}, usage: null, elapsedMs: null, error: `token budget ${tokenBudget} reached — loop stops before the next model call` }
      }
      let activeModelId = modelOrder[activeIdx] ?? primaryModel
      let activeClient = this.callModel ? null : this.#nimClientForModel(activeModelId)
      let call = await invokeModel(activeClient, activeModelId, input)
      recordUsage(call, { allowUnknownOnError: activeIdx + 1 < modelOrder.length })

      // Model timeout / 429 / 5xx failover: switch automatically to remaining fallbackModels.
      while (call?.error && !budgetStopped && activeIdx + 1 < modelOrder.length) {
        const prevModel = activeModelId
        activeIdx += 1
        activeModelId = modelOrder[activeIdx]
        returnedModel = activeModelId
        const reason = String(call.error).slice(0, 140)
        this.log?.(`axio-dispatcher failover: ${prevModel} -> ${activeModelId} (${reason})`)
        try {
          swarm?.post?.({
            from: 'dispatcher',
            to: task.taskId,
            topic: 'failover',
            body: `Model failover: ${prevModel} → ${activeModelId} (${reason})`,
          })
        } catch { /* advisory notification */ }
        activeClient = this.callModel ? null : this.#nimClientForModel(activeModelId)
        call = await invokeModel(activeClient, activeModelId, input)
        recordUsage(call, { allowUnknownOnError: activeIdx + 1 < modelOrder.length })
      }
      if (call?.error) usageKnown = false
      return call
    }

    const contractWrites = task.spec?.writes ?? []
    const fallbackChecks = contractWrites.length === 0
      ? (task.spec?.verifyChecks ?? []).filter((c) => typeof c?.path === 'string' && c.path.trim())
      : []
    const writeContract = contractWrites.length > 0
      ? contractWrites.map((w) => (
        w.content
          ? `- ${w.path}: file PHẢI tồn tại và PHẢI chứa nguyên văn dòng: "${String(w.content).slice(0, 200)}"`
          : `- ${w.path}: file PHẢI tồn tại và có nội dung hoàn chỉnh trong workspace`
      )).join('\n')
      : (fallbackChecks.length > 0
        ? fallbackChecks.map((c) => `- ${c.path}: file PHẢI tồn tại theo tiêu chí verify trong workspace`).join('\n')
        : '- (không có khai báo write cụ thể — hãy ghi artifact mô tả kết quả vào output.md)')
    const failedChecks = (task.verify?.results ?? []).filter((r) => r && r.ok === false)
    const reviewBlockers = task.review?.blockers ?? []
    const isRepair = (task.review?.repairs ?? 0) > 0 || failedChecks.length > 0 || reviewBlockers.length > 0
    const repairLines = []
    if (isRepair && (failedChecks.length > 0 || reviewBlockers.length > 0)) {
      repairLines.push(
        '',
        'REPAIR FEEDBACK (bắt buộc sửa dứt điểm các lỗi kiểm thử/duyệt dưới đây rồi ghi lại file hoàn chỉnh):',
      )
      for (const fc of failedChecks) {
        repairLines.push(`- [verify:${fc.type}] ${fc.path}: ${fc.detail ?? 'failed'}`)
      }
      for (const b of reviewBlockers) {
        repairLines.push(`- [reviewer:${b.code}] ${b.detail ?? ''}`)
      }
      repairLines.push(
        'Hướng dẫn sửa: Đọc lại các file hiện có trong workspace (ví dụ bằng fs_read). Nếu HTML nạp <script src="app.js"> thường (không có type="module"), KHÔNG dùng `export`/`import`; nếu dùng `type="module"`, phải đảm bảo không gọi hàm module-scope từ inline HTML handler mà không gắn `window.*`. Đảm bảo DOM ID/selector khớp giữa HTML và JS.',
      )
    }
    const messages = [
      {
        role: 'system',
        content: [
          'Bạn là executor tool-loop của AXIOREN. Workspace là thư mục hiện hành; mọi path tool là TƯƠNG ĐỐI trong workspace.',
          'Hợp đồng write đã khai (bắt buộc tuân thủ):',
          writeContract,
          ...(swarm ? ['Swarm board khả dụng: gọi swarm_read để đọc interface/ID/export từ worker khác trước khi viết và gọi swarm_post chia sẻ hợp đồng bạn vừa tạo.'] : []),
          'Viết code đầy đủ sẵn sàng chạy thực tế (KHÔNG viết stub/placeholder tối giản), đảm bảo cú pháp JS hợp lệ và khớp chính xác DOM ID / class / script links giữa các file.',
          'Hãy hoàn thành bằng fs_write rồi kết thúc bằng câu trả lời không còn tool_call. KHÔNG ghi ra ngoài workspace.',
        ].join('\n'),
      },
      { role: 'user', content: `${task.spec?.description ?? task.title ?? 'hoàn thành task'}${repairLines.join('\n')}` },
    ]
    try {
      this.activeRuns.set(task.taskId, execution)
      const run = await execution.start({ callModel, messages, maxTurns: task.spec?.dispatcher?.maxTurns ?? 6, runId, attemptId: task.attempts })
      const receipts = run.turns.flatMap((t) => t.receipts)
      const toolCalls = receipts.length
      const finalText = typeof run.finalMessage?.content === 'string' ? run.finalMessage.content : null
      if (budgetStopped) {
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: 'budget', usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: `token budget ${tokenBudget}: no further model calls admitted` }
      }
      if (run.stoppedBy === 'cancelled') {
        // G1.4: cancel KHÔNG phải success — engine phải thấy ok:false + stoppedBy
        // 'cancelled' để kết thúc task blocked cancelled-by-operator (không verify
        // trên artifact dang dở, không repair, không tự retry).
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: 'cancelled', usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: null }
      }
      if (run.stoppedBy === 'model-call-error') {
        const firstError = run.turns.find((t) => t.m1_api_accepted?.error)?.m1_api_accepted?.error ?? 'model call error'
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: run.stoppedBy, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: String(firstError).slice(0, 300) }
      }
      return { ok: true, runId: run.loopId, model: returnedModel, stoppedBy: run.stoppedBy, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: null }
    } catch (error) {
      return { ok: false, runId: execution.loopId, stoppedBy: 'executor-error', usedTokens: usageKnown ? usedTokens : null, turns: 0, toolCalls: 0, receipts: [], finalText: null, error: String(error?.message ?? error).slice(0, 300) }
    } finally {
      this.activeRuns.delete(task.taskId)
    }
  }
}

/**
 * Dựng executor chỉ khi model key có mặt (caller đọc env; KHÔNG bao giờ log
 * key — NimClient giữ key trong header). Không key ⇒ null ⇒ router chặn và
 * task bị blocked với verdict rõ (không faux, không fallback).
 */
export function buildDispatcherExecutor({ policy, workDir, env = process.env, log }) {
  const apiKey = typeof env.NENE_KEY_NVIDIA === 'string' && env.NENE_KEY_NVIDIA.length > 0 ? env.NENE_KEY_NVIDIA : null
  if (apiKey === null) return null
  const nim = new NimClient({ apiKey, model: env.AXIO_DISPATCHER_MODEL ?? 'z-ai/glm-5.3-flash', log })
  const maxTokens = env.AXIO_DISPATCHER_MAX_TOKENS === undefined ? 8192 : Number(env.AXIO_DISPATCHER_MAX_TOKENS)
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) throw new Error('AXIO_DISPATCHER_MAX_TOKENS must be a positive integer')
  return new DispatcherExecutor({ policy, workDir, nim, maxTokens, log })
}
