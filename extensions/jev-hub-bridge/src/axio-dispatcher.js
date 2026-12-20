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

import fs from 'node:fs'
import path from 'node:path'
import { ToolDispatcher } from './dispatcher/dispatcher.js'
import { createDispatcherPolicy } from './dispatcher/policy-engine.js'
import { createFilesystemAdapter } from './dispatcher/adapters.js'
import { createDispatcherExecutionAdapter, declareCapabilities } from './dispatcher/agent-execution-adapter.js'
import { abortable } from './abortable.js'
import { NimClient, nimCallModel } from './nim-client.js'
import { resolveModelKey } from './model-key.js'
import { buildDispatcherSections, checkPromptTokenBudget, joinSections } from './prompt-sections.js'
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
  nativeToolCalling: { supported: true, reason: 'model emits OpenAI tool_calls; pipeline validate → policy → adapter executes in bridge process' },
  streaming: { supported: false, reason: 'NimClient is request/response, no streaming' },
  usageSignals: { supported: true, reason: 'NIM returns usage per call; budget stops BEFORE next call when threshold reached' },
  permissionInterception: { supported: true, reason: 'Policy Engine gates BEFORE adapter execute; model cannot grant itself permissions' },
  cancellation: { supported: true, reason: 'cooperative (G1.4): after cancel request NO new unit starts (model call/tool); in-flight call completes; loop ends stoppedBy cancelled ⇒ task blocked cancelled-by-operator' },
  sessionPersistence: { supported: false, reason: 'transcript exists only in loop memory; receipts go to journal via engine (single writer)' },
  modelProviderSelection: { supported: true, reason: 'NimClient configures model via env AXIO_DISPATCHER_MODEL' },
  structuredExecutionEvents: { supported: true, reason: 'receipts m1–m6 + axio.dispatcher.run via engine.ev() — no second writer' },
}

/**
 * Fast NIM tool-call model dung lam last-resort fallback cua dispatcher run loop.
 * Cac reasoning model lon (glm, minimax, mistral-large) tren NIM mat qua lau voi
 * prompt lon (3x120s timeout, do that 15/12/2026) — nemotron-lightning tra
 * tool_calls trong ~1s voi cung request shape. Planner da dung model nay lam
 * planner model (resolvePlannerNim).
 */
export const NIM_FAST_FALLBACK_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b'

export const FS_TOOLS = [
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
    description: 'Đọc một file văn bản trong workspace. File dài trả theo trang: có next_offset thì gọi lại với offset đó để đọc tiếp.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'đường dẫn tương đối trong workspace' },
        offset: { type: 'integer', description: 'dòng bắt đầu đọc, tính từ 1 (mặc định: 1)' },
        column: { type: 'integer', description: '1-based character position within the offset line (default 1)' },
      },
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

export const SWARM_TOOLS = [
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

/** Pha 2 benchmark: toàn bộ tool schema THẬT của dispatcher ở định dạng OpenAI function calling. */
export function dispatcherToolSchemas({ swarm = true } = {}) {
  const all = swarm ? [...FS_TOOLS, ...SWARM_TOOLS] : [...FS_TOOLS]
  return all.map((t) => ({ type: 'function', function: { name: t.name, description: t.description ?? '', parameters: t.parameters ?? { type: 'object', properties: {} } } }))
}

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

/** How often one run asks a model that stopped early to finish its declared files. */
const MAX_UNFINISHED_NUDGES = 2
/** A run that still reads files with this many turns left is told to write. */
const TURNS_LEFT_REMINDER = 2

export class DispatcherExecutor {
  /**
   * @param {object} o
   * @param {{mode:string, roots:Array<{kind:string,root:string}>, workspaceDir?:string}} o.policy — config từ resolvePolicyConfig (MỘT nguồn với engine).
   * @param {string} o.workDir — workspace của task (cùng gốc verify/review đọc).
   * @param {object|null} o.nim — NimClient đã cấu hình key; null ⇒ executor unavailable.
   * @param {Function|null} [o.callModel] — seam test: thay NIM bằng callModel giả
   *   (cùng shape { httpStatus, id, message, usage, elapsedMs }). Production
   *   KHÔNG bao giờ truyền — chỉ unit test loop với model deterministic.
   * @param {number} [o.promptTokenBudget] — budget token ước lượng của system
   *   prompt mỗi run (R8): vượt ⇒ run chết sớm stoppedBy='prompt-budget', không
   *   đốt token. Mặc định 32768.
   * @param {(line: string) => void} [o.log]
   */
  constructor({ policy, workDir, nim = null, callModel = null, maxTokens = 8192, promptTokenBudget = 32768, log = () => {} }) {
    if (!Number.isSafeInteger(promptTokenBudget) || promptTokenBudget < 1) throw new Error('promptTokenBudget must be a positive integer')
    this.policy = policy
    this.workDir = workDir
    this.nim = nim
    this.callModel = callModel
    this.maxTokens = maxTokens
    this.promptTokenBudget = promptTokenBudget
    this.log = log
    this.activeRuns = new Map() // taskId → vòng đang chạy: controller + execution adapter (G1.4 cancel seam)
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
        circuitCooldownMs: this.nim.circuitCooldownMs,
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
   * `abort: true` (worker.stop, emergency stop) bỏ luôn model call đang chờ thay vì
   * đợi nó trả lời; usage của call bị bỏ là không rõ.
   */
  requestCancel(taskId, { abort = false } = {}) {
    const run = this.activeRuns.get(taskId)
    if (!run) return { requested: false, reason: `no active dispatcher run for task ${String(taskId)}` }
    run.cancelRequested = true
    if (abort) run.controller.abort(new Error('cancelled by operator'))
    run.execution?.requestCancel()
    return { requested: true, loopId: run.runId ?? run.execution?.loopId ?? null }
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
   * @returns {Promise<{ok: boolean, runId: string|null, stoppedBy: string, usedTokens: number|null, turns: number, toolCalls: number, receipts: Array, turnTelemetry?: Array, finalText: string|null, error: string|null}>}
   */
  async execute(task, options = {}) {
    // Registered before the architect call, so a stop reaches every model call of the run.
    const active = { runId: options.runId ?? null, controller: new AbortController(), cancelRequested: false, execution: null }
    this.activeRuns.set(task.taskId, active)
    try {
      return await this.#run(task, options, active)
    } finally {
      this.activeRuns.delete(task.taskId)
    }
  }

  async #run(task, { runId = null, cwd = null, policy = null, swarm = null }, active) {
    const { signal } = active.controller
    if (this.nim === null && this.callModel === null) return { ok: false, runId: null, stoppedBy: 'unavailable', usedTokens: 0, turns: 0, toolCalls: 0, receipts: [], finalText: null, error: 'axio-dispatcher has no model: missing NIM key (no faux fallback)' }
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
    // NIM fast-model last resort: khi baseUrl la nvidia.com va chua co fast model
    // trong order, them vao CUOI de failover loop (timeout/429/5xx) con duong lui
    // thay vi khai task blocked sau 3x callTimeout — glm/minimax tren NIM cham
    // vat voi prompt lon (do that 3x120s).
    const onNvidiaBase = typeof this.nim?.baseUrl === 'string' && this.nim.baseUrl.includes('nvidia.com')
    const autoFallbacks = onNvidiaBase && rawFallbacks.every((m) => m !== NIM_FAST_FALLBACK_MODEL)
      ? [NIM_FAST_FALLBACK_MODEL]
      : []
    const modelOrder = primaryModel
      ? [primaryModel, ...new Set([...rawFallbacks, ...autoFallbacks].map((m) => (typeof m === 'string' ? m.trim() : '')).filter((m) => m && m !== primaryModel))]
      : []
    let activeIdx = 0
    let usedTokens = 0
    let usageKnown = true
    let returnedModel = primaryModel
    let budgetStopped = false

    const invokeModel = async (client, modelId, input) => {
      try {
        return await abortable(requestModel(client, modelId, { ...input, signal }), signal)
      } catch (error) {
        if (!signal.aborted) throw error
        return { httpStatus: null, id: null, message: {}, usage: null, elapsedMs: null, error: String(signal.reason?.message ?? signal.reason) }
      }
    }
    const requestModel = async (client, modelId, input) => {
      if (this.callModel) {
        return this.callModel({ ...input, model: modelId })
      }
      // Tool-loop cu dispatcher khong dung free-form reasoning: glm/qwen tren NIM
      // think mac dinh va dot toan bo max_tokens vao reasoning (0 tool-call, 0
      // write) — tat thinking giong planner (goal-planner.js lam tu truoc).
      return nimCallModel(client, { maxTokens, temperature: 0.2, timeoutMs: callTimeoutMs, chatTemplateKwargs: { enable_thinking: false } })(input)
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
      while (call?.error && !signal.aborted && !budgetStopped && activeIdx + 1 < modelOrder.length) {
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

    // R8: system prompt ghép từ các section có order cố định (nguyên tắc 3.3) +
    // token budget fail-loud — run vượt budget chết sớm, không đốt token.
    // R9 Architect/Editor: spec.dispatcher.architect=true → một model call THUẦN
    // (không tools — architect không ghi được gì) lập kế hoạch trước; plan đi vào
    // section ARCHITECT_PLAN của editor run. Fail-closed: plan lỗi/không có ⇒ run
    // chết sớm stoppedBy='architect-plan-failed', KHÔNG fallback im lặng sang
    // editor-only. Zero loop surgery: chỉ prompt composition + 1 call trước loop.
    let architectPlan = null
    if (task.spec?.dispatcher?.architect === true) {
      const baseSections = buildDispatcherSections({ task, swarm })
      const writeContractSection = baseSections.sections.find((s) => s.name === 'WRITE_CONTRACT')
      const architectModelId = modelOrder[0] ?? primaryModel
      const architectCall = await invokeModel(this.callModel ? null : this.#nimClientForModel(architectModelId), architectModelId, {
        messages: [
          { role: 'system', content: 'Bạn là ARCHITECT của AXIOREN: chỉ phân tích và lập kế hoạch triển khai cho task. KHÔNG viết code, KHÔNG dùng tool. Trả về kế hoạch ngắn gọn: các bước theo thứ tự, rủi ro, tiêu chí hoàn thành.' },
          { role: 'user', content: `${task.spec?.description ?? task.title ?? 'task'}\n\n${writeContractSection?.text ?? ''}` },
        ],
      })
      recordUsage(architectCall)
      if (active.cancelRequested) {
        return { ok: false, runId, stoppedBy: 'cancelled', usedTokens: usageKnown ? usedTokens : null, turns: 0, toolCalls: 0, receipts: [], finalText: null, error: null }
      }
      const rawContent = architectCall?.message?.content
      const planText = typeof rawContent === 'string' && rawContent.trim() !== ''
        ? rawContent
        : (Array.isArray(rawContent) ? rawContent.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n').trim() : '')
      if (architectCall?.error || planText === '') {
        this.log?.(`axio-dispatcher: architect plan failed for ${task.taskId}: ${String(architectCall?.error ?? 'empty plan')}`)
        return {
          ok: false,
          runId,
          stoppedBy: 'architect-plan-failed',
          usedTokens: usageKnown ? usedTokens : null,
          turns: 0,
          toolCalls: 0,
          receipts: [],
          error: `architect plan failed: ${String(architectCall?.error ?? 'empty plan')}`,
        }
      }
      architectPlan = planText
      returnedModel = typeof architectCall?.model === 'string' && architectCall.model.trim() !== '' ? architectCall.model : returnedModel
    }
    const { sections, repairLines } = buildDispatcherSections({ task, swarm, architectPlan })
    const systemPrompt = joinSections(sections)
    const budget = checkPromptTokenBudget(sections, this.promptTokenBudget)
    if (budget.ok !== true) {
      this.log?.(`axio-dispatcher: prompt budget exceeded for ${task.taskId}: ~${budget.tokens} tokens > ${this.promptTokenBudget}`)
      return {
        ok: false,
        stoppedBy: 'prompt-budget',
        usedTokens: null,
        turns: 0,
        toolCalls: 0,
        receipts: [],
        error: `system prompt ~${budget.tokens} tokens exceeds budget ${this.promptTokenBudget} (sections over: ${budget.over.map((s) => s.name).join(',')})`,
      }
    }
    const messages = [
      {
        role: 'system',
        content: systemPrompt,
      },
      { role: 'user', content: `${task.spec?.description ?? task.title ?? 'hoàn thành task'}${repairLines.join('\n')}` },
    ]
    // A reasoning model can spend its whole output limit thinking and stop before it writes anything.
    // That answer is cut off, not final; taking it as final failed the task although work remained.
    let nudges = 0
    const unfinished = (call, turnsLeft) => {
      const stopped = !(call.message?.tool_calls?.length > 0)
      if (stopped ? nudges >= MAX_UNFINISHED_NUDGES || turnsLeft === 0 : turnsLeft !== TURNS_LEFT_REMINDER) return null
      const missing = (task.spec?.writes ?? []).map((w) => w?.path)
        .filter((p) => typeof p === 'string' && !fs.existsSync(path.resolve(workDir, p)))
      if (missing.length === 0) return null
      if (!stopped) return `Only ${turnsLeft} turns are left in this run. These files do not exist yet: ${missing.join(', ')}. Write them now with fs_write.`
      nudges += 1
      const cause = call.finishReason === 'length' ? 'Your last answer reached the output limit and was cut off. Keep your reasoning short.' : 'You stopped, but the task is not finished.'
      return `${cause} These files do not exist yet: ${missing.join(', ')}. Write them now with fs_write.`
    }
    try {
      active.execution = execution
      const run = await execution.start({ callModel, messages, maxTurns: task.spec?.dispatcher?.maxTurns ?? 6, runId, attemptId: task.attempts, unfinished })
      // R9: plan của architect đi kèm run result — engine emit event durable.
      // (execute() trả object literal riêng nên plan phải bọc riêng để spread.)
      const architectOut = architectPlan !== null
        ? { architectPlan, architectModel: modelOrder[0] ?? primaryModel }
        : {}
      const receipts = run.turns.flatMap((t) => t.receipts)
      const toolCalls = receipts.length
      const finalText = typeof run.finalMessage?.content === 'string' ? run.finalMessage.content : null
      // Telemetry per-turn (Freehand follow-up): model tự điều chỉnh chiến lược
      // khi thấy elapsed mỗi model call + tổng elapsed các tool của turn.
      const turnTelemetry = run.turns.map((t) => ({
        turn: t.turn,
        modelElapsedMs: typeof t.m1_api_accepted?.elapsedMs === 'number' ? t.m1_api_accepted.elapsedMs : null,
        usage: t.usage ?? null,
        toolCalls: Array.isArray(t.receipts) ? t.receipts.length : 0,
        toolElapsedMs: (Array.isArray(t.receipts) ? t.receipts : []).reduce((sum, r) => sum + (typeof r.elapsedMs === 'number' ? r.elapsedMs : 0), 0),
      }))
      if (budgetStopped) {
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: 'budget', ...architectOut, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: `token budget ${tokenBudget}: no further model calls admitted` }
      }
      if (run.stoppedBy === 'cancelled') {
        // G1.4: cancel KHÔNG phải success — engine phải thấy ok:false + stoppedBy
        // 'cancelled' để kết thúc task blocked cancelled-by-operator (không verify
        // trên artifact dang dở, không repair, không tự retry).
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: 'cancelled', ...architectOut, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: null }
      }
      if (run.stoppedBy === 'model-call-error') {
        const firstError = run.turns.find((t) => t.m1_api_accepted?.error)?.m1_api_accepted?.error ?? 'model call error'
        return { ok: false, runId: run.loopId, model: returnedModel, stoppedBy: run.stoppedBy, ...architectOut, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, finalText, error: String(firstError).slice(0, 300) }
      }
      return { ok: true, runId: run.loopId, model: returnedModel, stoppedBy: run.stoppedBy, ...architectOut, usedTokens: usageKnown ? usedTokens : null, turns: run.turns.length, toolCalls, receipts, turnTelemetry, finalText, error: null }
    } catch (error) {
      return { ok: false, runId: execution.loopId, stoppedBy: 'executor-error', usedTokens: usageKnown ? usedTokens : null, turns: 0, toolCalls: 0, receipts: [], finalText: null, error: String(error?.message ?? error).slice(0, 300) }
    }
  }
}

/**
 * Dựng executor chỉ khi model key có mặt (caller đọc env; KHÔNG bao giờ log
 * key — NimClient giữ key trong header). Không key ⇒ null ⇒ router chặn và
 * task bị blocked với verdict rõ (không faux, không fallback).
 */
export function buildDispatcherExecutor({ policy, workDir, env = process.env, log }) {
  const apiKey = resolveModelKey(env)
  if (apiKey === null) return null
  const nim = new NimClient({ apiKey, model: env.AXIO_DISPATCHER_MODEL ?? 'z-ai/glm-5.3-flash', log })
  const maxTokens = env.AXIO_DISPATCHER_MAX_TOKENS === undefined ? 8192 : Number(env.AXIO_DISPATCHER_MAX_TOKENS)
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) throw new Error('AXIO_DISPATCHER_MAX_TOKENS must be a positive integer')
  const promptTokenBudget = env.AXIO_PROMPT_TOKEN_BUDGET === undefined ? 32768 : Number(env.AXIO_PROMPT_TOKEN_BUDGET)
  if (!Number.isSafeInteger(promptTokenBudget) || promptTokenBudget < 1) throw new Error('AXIO_PROMPT_TOKEN_BUDGET must be a positive integer')
  return new DispatcherExecutor({ policy, workDir, nim, maxTokens, promptTokenBudget, log })
}
