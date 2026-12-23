// nim-client.js — HTTP client cho NVIDIA NIM (OpenAI-compatible) của plugin.
//
// Ràng buộc tài nguyên (directive Resource & Safety — BẮT BUỘC):
//   - TỐI ĐA 2 NIM request SONG SONG TOÀN HỆ THỐNG: semaphore nội bộ maxConcurrent=2
//     (cùng process); worker nim-matrix cũng gọi NIM — lịch giữa các process được
//     phối hợp ở tầng caller (chạy tuần tự/lịch đan) + ghi vào evidence.
//   - Timeout 120s/request (AbortController).
//   - Retry ≤ 2 với backoff (1s, 2s) — CHỈ cho lỗi tạm thời (429/5xx/timeout/network);
//     4xx cú pháp (400/401/403/404) KHÔNG retry (retry vô ích, tiêu quota).
//   - Circuit breaker: 3 lỗi tạm thời LIÊN TIẾP ⇒ mở mạch — mọi call sau trả circuit-open
//     KHÔNG gọi mạng trong circuitCooldownMs, rồi cho thử lại: thành công đóng mạch, lỗi mở lại.
//     4xx nói về request, không nói về sức khoẻ model, nên không tính vào mạch.
//   - Token accounting TỪNG call + CỘNG DỒN (usage của NIM trả về — không bịa).
//   - KHÔNG secret logging: key chỉ dùng trong header, không bao giờ vào log/evidence.
//   - KHÔNG paid fallback: client chỉ nói chuyện 1 baseUrl được cấp.

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529])

export class NimCircuitOpenError extends Error {
  constructor(model, failures, lastError) {
    super(`circuit OPEN for model ${model} after ${failures} consecutive errors${lastError ? ` (${lastError})` : ''} — model skipped for now`)
    this.name = 'NimCircuitOpenError'
    this.circuitOpen = true
  }
}

export class NimClient {
  /**
   * @param {object} opts
   * @param {string} opts.apiKey — BẮT BUỘC (caller đọc từ env user; không log).
   * @param {string} [opts.baseUrl='https://integrate.api.nvidia.com/v1']
   * @param {string} [opts.model='z-ai/glm-5.3-flash']
   * @param {number} [opts.timeoutMs=120000]
   * @param {number} [opts.maxRetries=2] — số lần retry (tổng call ≤ 1+maxRetries).
   * @param {number} [opts.maxConcurrent=2]
   * @param {number} [opts.circuitThreshold=3]
   * @param {number} [opts.circuitCooldownMs=60000] — thời gian mạch mở trước khi được thử lại.
   */
  constructor({ apiKey, baseUrl = 'https://integrate.api.nvidia.com/v1', model = 'z-ai/glm-5.3-flash', timeoutMs = 120000, maxRetries = 2, maxConcurrent = 2, circuitThreshold = 3, circuitCooldownMs = 60_000, log = () => {} }) {
    if (!apiKey || typeof apiKey !== 'string') throw new Error('NimClient: missing apiKey (caller reads from user env AXIO_CORE_API_KEY/NENE_KEY_NVIDIA — value not printed)')
    this.apiKey = apiKey
    this.baseUrl = String(baseUrl).replace(/\/$/, '')
    this.model = model
    this.timeoutMs = timeoutMs
    this.maxRetries = maxRetries
    this.maxConcurrent = maxConcurrent
    this.circuitThreshold = circuitThreshold
    this.circuitCooldownMs = circuitCooldownMs
    this.log = log
    this.consecutiveErrors = 0
    this.circuitOpenUntil = 0
    this.lastFailure = null
    this.inFlight = 0
    this.queue = []
    this.usage = { calls: 0, errors: 0, promptTokens: 0, completionTokens: 0, reasoningTokens: 0, totalTokens: 0, perCall: [] }
  }

  /** Semaphore — giới hạn request đồng thời trong process này. */
  async _acquire() {
    if (this.inFlight < this.maxConcurrent) {
      this.inFlight += 1
      return
    }
    await new Promise((resolve) => this.queue.push(resolve))
  }

  _release() {
    // A waiting call takes over this slot, so a call that arrives in between cannot take it as well.
    const next = this.queue.shift()
    if (next) next()
    else this.inFlight -= 1
  }

  get circuitOpen() {
    return Date.now() < this.circuitOpenUntil
  }

  /**
   * Gọi chat/completions. Trả { httpStatus, id, model, message, finishReason, usage, elapsedMs, attempts }.
   * Lỗi hệ thống (mọi attempt đều hỏng) ⇒ throw Error có `status`/`attempts`.
   */
  async chat({ messages, tools, toolChoice, maxTokens = 1024, temperature = 0.2, timeoutMs = this.timeoutMs, chatTemplateKwargs = null, responseFormat = null, signal = undefined }) {
    if (this.circuitOpen) throw new NimCircuitOpenError(this.model, this.consecutiveErrors, this.lastFailure)
    await this._acquire()
    try {
      const body = { model: this.model, messages, max_tokens: maxTokens, temperature, stream: false }
      if (chatTemplateKwargs && typeof chatTemplateKwargs === 'object') {
        body.chat_template_kwargs = chatTemplateKwargs
      }
      if (responseFormat && typeof responseFormat === 'object') {
        body.response_format = responseFormat
      }
      if (Array.isArray(tools) && tools.length > 0) {
        body.tools = tools
        if (toolChoice) body.tool_choice = toolChoice
      }
      let lastError = null
      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        signal?.throwIfAborted()
        const t0 = Date.now()
        try {
          const res = await this._once(body, timeoutMs, signal)
          const elapsedMs = Date.now() - t0
          this.consecutiveErrors = 0
          this.usage.calls += 1
          const u = res.json?.usage ?? {}
          this.usage.promptTokens += u.prompt_tokens ?? 0
          this.usage.completionTokens += u.completion_tokens ?? 0
          this.usage.reasoningTokens += u.completion_tokens_details?.reasoning_tokens ?? 0
          this.usage.totalTokens += u.total_tokens ?? 0
          this.usage.perCall.push({ at: new Date().toISOString(), attempt, elapsedMs, promptTokens: u.prompt_tokens ?? 0, completionTokens: u.completion_tokens ?? 0, totalTokens: u.total_tokens ?? 0 })
          const choice = res.json?.choices?.[0] ?? {}
          return {
            httpStatus: res.status,
            id: res.json?.id ?? null,
            model: res.json?.model ?? this.model,
            message: choice.message ?? {},
            finishReason: choice.finish_reason ?? null,
            usage: u,
            elapsedMs,
            attempts: attempt + 1,
          }
        } catch (error) {
          // An operator stop says nothing about the provider's health: no retry, no circuit count.
          if (signal?.aborted) throw signal.reason
          lastError = error
          const status = error.status ?? 0
          const retryable = status === 0 || RETRYABLE_STATUS.has(status) // network/timeout hoặc 5xx/429
          if (error.name === 'NimCircuitOpenError') throw error
          this.usage.errors += 1
          this.log(`NIM call lỗi (attempt ${attempt + 1}/${this.maxRetries + 1}) status=${status}: ${String(error.message).slice(0, 160)}`)
          if (!retryable) break
          this.consecutiveErrors += 1
          this.lastFailure = String(error.message).slice(0, 160)
          if (this.consecutiveErrors >= this.circuitThreshold) {
            this.circuitOpenUntil = Date.now() + this.circuitCooldownMs
            throw new NimCircuitOpenError(this.model, this.consecutiveErrors, this.lastFailure)
          }
          if (attempt === this.maxRetries) break
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1))) // backoff 1s, 2s
        }
      }
      const err = new Error(`NIM chat failed after ${this.maxRetries + 1} attempts: ${lastError?.message ?? 'unknown'}`)
      err.status = lastError?.status ?? 0
      err.attempts = this.maxRetries + 1
      throw err
    } finally {
      this._release()
    }
  }

  async _once(body, timeoutMs = this.timeoutMs, signal = undefined) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal,
      })
      const text = await res.text()
      let json = null
      try { json = JSON.parse(text) } catch { /* body rác — json null */ }
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}: ${String(json?.detail ?? json?.error?.message ?? text).slice(0, 200)}`)
        err.status = res.status
        throw err
      }
      return { status: res.status, json }
    } catch (error) {
      if (error.name === 'AbortError') {
        const err = new Error(`timeout ${timeoutMs}ms — NIM did not respond`)
        err.status = 0
        err.timeout = true
        throw err
      }
      if (error.status === undefined) error.status = 0 // fetch network error
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}

/** Model-call adapter cho dispatcher.runLoop — bọc NimClient.chat thành callModel. */
export function nimCallModel(nim, { maxTokens, temperature, timeoutMs, chatTemplateKwargs = null, responseFormat = null } = {}) {
  return async ({ messages, tools, signal }) => {
    try {
      const res = await nim.chat({ messages, tools, maxTokens, temperature, timeoutMs, chatTemplateKwargs, responseFormat, signal })
      return { httpStatus: res.httpStatus, id: res.id, model: res.model, message: res.message, usage: res.usage, elapsedMs: res.elapsedMs, finishReason: res.finishReason }
    } catch (error) {
      return { httpStatus: error.status ?? 0, id: null, message: {}, usage: null, elapsedMs: null, error: String(error.message).slice(0, 300) }
    }
  }
}
