function providerError(code, message, status = null) {
  const err = new Error(message)
  err.code = code
  if (status !== null) err.status = status
  return err
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const promptTokens = usage.prompt_tokens ?? usage.promptTokens ?? null
  const completionTokens = usage.completion_tokens ?? usage.completionTokens ?? null
  const totalTokens = usage.total_tokens ?? usage.totalTokens
    ?? (typeof promptTokens === 'number' && typeof completionTokens === 'number'
      ? promptTokens + completionTokens
      : null)
  return { promptTokens, completionTokens, totalTokens }
}

/**
 * Normalize OpenAI/NIM-style and Hub-style LLM responses into one canonical output.
 * @param {object} raw
 * @returns {{ id: string|null, model: string|null, content: string|null, toolCalls: Array<object>, finishReason: string|null, usage: object|null }}
 */
export function normalizeChatResponse(raw) {
  if (!raw || typeof raw !== 'object') {
    throw providerError('LLM_INVALID_RESPONSE', 'response must be an object')
  }
  const choice = Array.isArray(raw.choices) ? raw.choices[0] : null
  const msg = choice?.message ?? raw.message ?? null
  if (!msg || typeof msg !== 'object') {
    throw providerError('LLM_INVALID_RESPONSE', 'response lacks message payload')
  }
  const rawCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : []
  const toolCalls = rawCalls.map((tc, index) => ({
    id: tc.id ?? `call_${index + 1}`,
    type: tc.type ?? 'function',
    name: tc.function?.name ?? tc.name ?? '',
    arguments: typeof tc.function?.arguments === 'string'
      ? tc.function.arguments
      : JSON.stringify(tc.function?.arguments ?? tc.arguments ?? {}),
  }))
  return {
    id: raw.id ?? null,
    model: raw.model ?? null,
    content: typeof msg.content === 'string' ? msg.content : null,
    toolCalls,
    finishReason: choice?.finish_reason ?? raw.finishReason ?? null,
    usage: normalizeUsage(raw.usage),
  }
}

/**
 * Invoke an OpenAI-compatible endpoint with bounded retries on 429/5xx and fail-closed on 4xx/bad JSON.
 * @param {object} options
 * @param {Function} [options.fetchImpl]
 * @param {string} options.baseUrl
 * @param {string} options.apiKey
 * @param {string} options.model
 * @param {Array<object>} options.messages
 * @param {Array<object>} [options.tools]
 * @param {number} [options.maxRetries]
 * @param {number} [options.retryDelayMs]
 */
export async function invokeOpenAICompatible({
  fetchImpl = globalThis.fetch,
  baseUrl,
  apiKey,
  model,
  messages,
  tools = [],
  maxRetries = 2,
  retryDelayMs = 10,
}) {
  if (typeof fetchImpl !== 'function') throw providerError('LLM_FETCH_MISSING', 'fetch implementation required')
  const url = `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`
  let lastError = null

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, messages, ...(tools.length > 0 ? { tools } : {}) }),
      })
    } catch (error) {
      lastError = providerError('LLM_NETWORK_ERROR', String(error?.message ?? error))
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, retryDelayMs))
        continue
      }
      throw lastError
    }

    if (response.status === 429 || response.status >= 500) {
      lastError = providerError('LLM_RETRYABLE_ERROR', `upstream HTTP ${response.status}`, response.status)
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, retryDelayMs))
        continue
      }
      throw lastError
    }

    if (!response.ok) {
      throw providerError('LLM_CLIENT_ERROR', `upstream HTTP ${response.status}`, response.status)
    }

    let parsed
    try {
      parsed = await response.json()
    } catch (error) {
      throw providerError('LLM_INVALID_JSON', `malformed JSON response: ${String(error?.message ?? error)}`)
    }
    return normalizeChatResponse(parsed)
  }

  throw lastError ?? providerError('LLM_FAILED', 'request exhausted retries')
}
