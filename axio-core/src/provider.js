// axio-core provider: adapter HTTP mỏng chuẩn OpenAI-compatible (NIM/OpenRouter/DeepSeek) — zero dependency.
export class ProviderError extends Error {
  constructor(message, { status = null, body = '', code = null, requestTimeoutMs = null, elapsedMs = null } = {}) {
    super(message)
    this.name = 'ProviderError'; this.status = status; this.body = body
    this.code = code; this.requestTimeoutMs = requestTimeoutMs; this.elapsedMs = elapsedMs
  }
}

/** Cost mặc định USD/1K token (override được qua tham số). */
export const DEFAULT_COST_PER_1K_USD = { prompt: 0.0005, completion: 0.0015 }
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000
/** Chuẩn hóa usage của mọi provider OpenAI-compatible về cùng một shape + costUsd. */
export function normalizeUsage(raw, costPer1k = DEFAULT_COST_PER_1K_USD) {
  const promptTokens = raw?.prompt_tokens ?? 0, completionTokens = raw?.completion_tokens ?? 0
  const totalTokens = raw?.total_tokens ?? promptTokens + completionTokens
  const costUsd = (promptTokens / 1000) * costPer1k.prompt + (completionTokens / 1000) * costPer1k.completion
  return { promptTokens, completionTokens, totalTokens, costUsd }
}
/** requestTimeoutMs fail-closed: cfg > env AXIO_PROVIDER_TIMEOUT_MS > 60s; chỉ số nguyên dương hợp lệ. */
export function resolveRequestTimeoutMs(requestTimeoutMs, env = process.env) {
  const raw = requestTimeoutMs ?? env?.AXIO_PROVIDER_TIMEOUT_MS
  if (raw === undefined || raw === '') return DEFAULT_REQUEST_TIMEOUT_MS
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) throw new ProviderError(`requestTimeoutMs không hợp lệ: ${JSON.stringify(String(raw))} (cần số nguyên dương ms)`, { code: 'invalid-request-timeout' })
  return n
}
/** Tạo provider gọi /chat/completions (fetchImpl inject được cho test). requestTimeoutMs (mặc định
 *  60s, env AXIO_PROVIDER_TIMEOUT_MS): AbortController + setTimeout, clearTimeout trong finally ⇒
 *  0 timer treo/0 socket leak; quá hạn ném ProviderError code 'provider-timeout' kèm
 *  requestTimeoutMs + elapsedMs để loop/adapter chuyển blocked fail-closed thay vì treo tiến trình. */
export function createHttpProvider({ baseUrl, apiKey, model, fetchImpl = globalThis.fetch, costPer1k = DEFAULT_COST_PER_1K_USD, timeoutMs = 120_000, requestTimeoutMs, env = process.env }) {
  if (!baseUrl || !model) throw new ProviderError('createHttpProvider cần baseUrl và model')
  const reqTimeoutMs = resolveRequestTimeoutMs(requestTimeoutMs, env)
  return {
    model, requestTimeoutMs: reqTimeoutMs,
    async complete({ messages, tools }) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), reqTimeoutMs)
      const t0 = Date.now()
      try {
        const res = await fetchImpl(`${String(baseUrl).replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey ?? ''}` },
          body: JSON.stringify({ model, messages, tools, tool_choice: 'auto' }),
          signal: controller.signal,
        })
        const body = await res.text()
        if (!res.ok) throw new ProviderError(`provider HTTP ${res.status}: ${body.slice(0, 500)}`, { status: res.status, body })
        const data = JSON.parse(body)
        const msg = data.choices?.[0]?.message ?? {}
        return { text: msg.content ?? '', assistantMessage: { role: 'assistant', content: msg.content ?? null, tool_calls: msg.tool_calls ?? [] }, toolCalls: msg.tool_calls ?? [], usage: normalizeUsage(data.usage, costPer1k) }
      } catch (err) {
        if (controller.signal.aborted) throw new ProviderError(`provider request timeout sau ${reqTimeoutMs}ms (HTTP hủy dứt điểm, không treo)`, { code: 'provider-timeout', requestTimeoutMs: reqTimeoutMs, elapsedMs: Date.now() - t0 })
        throw err
      } finally { clearTimeout(timer) }
    },
  }
}
