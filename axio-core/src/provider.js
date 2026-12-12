// axio-core provider: adapter HTTP mỏng chuẩn OpenAI-compatible (NIM/OpenRouter/DeepSeek).
// Zero dependency, zero import từ repo — chỉ node: builtins và fetch toàn cục.

export class ProviderError extends Error {
  constructor(message, { status = null, body = '' } = {}) {
    super(message)
    this.name = 'ProviderError'
    this.status = status
    this.body = body
  }
}

/** Cost mặc định USD/1K token (override được qua tham số). */
export const DEFAULT_COST_PER_1K_USD = { prompt: 0.0005, completion: 0.0015 }

/** Chuẩn hóa usage của mọi provider OpenAI-compatible về cùng một shape + costUsd. */
export function normalizeUsage(raw, costPer1k = DEFAULT_COST_PER_1K_USD) {
  const promptTokens = raw?.prompt_tokens ?? 0
  const completionTokens = raw?.completion_tokens ?? 0
  const totalTokens = raw?.total_tokens ?? promptTokens + completionTokens
  const costUsd = (promptTokens / 1000) * costPer1k.prompt + (completionTokens / 1000) * costPer1k.completion
  return { promptTokens, completionTokens, totalTokens, costUsd }
}

/**
 * Tạo provider gọi endpoint /chat/completions. fetchImpl có thể inject để test.
 * Trả về { text, assistantMessage, toolCalls, usage } đã chuẩn hóa.
 */
export function createHttpProvider({ baseUrl, apiKey, model, fetchImpl = globalThis.fetch, costPer1k = DEFAULT_COST_PER_1K_USD, timeoutMs = 120_000 }) {
  if (!baseUrl || !model) throw new ProviderError('createHttpProvider cần baseUrl và model')
  return {
    model,
    async complete({ messages, tools }) {
      const url = `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey ?? ''}` },
        body: JSON.stringify({ model, messages, tools, tool_choice: 'auto' }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      const body = await res.text()
      if (!res.ok) throw new ProviderError(`provider HTTP ${res.status}: ${body.slice(0, 500)}`, { status: res.status, body })
      const data = JSON.parse(body)
      const msg = data.choices?.[0]?.message ?? {}
      return {
        text: msg.content ?? '',
        assistantMessage: { role: 'assistant', content: msg.content ?? null, tool_calls: msg.tool_calls ?? [] },
        toolCalls: msg.tool_calls ?? [],
        usage: normalizeUsage(data.usage, costPer1k),
      }
    },
  }
}
