import {
  CliAgentAdapter,
  buildUsageEvent,
  extractFileWriteFromTool,
  parseJsonLine,
} from '../cli-agent-adapter.js'

/**
 * Extract text content from an Antigravity CLI JSON payload.
 * @param {Record<string, any>} obj
 * @returns {string}
 */
function extractAntigravityText(obj) {
  if (typeof obj.text === 'string') return obj.text
  if (typeof obj.delta === 'string') return obj.delta
  if (typeof obj.content === 'string') return obj.content
  if (typeof obj.message === 'string') return obj.message
  if (obj.message && typeof obj.message === 'object') {
    if (typeof obj.message.text === 'string') return obj.message.text
    if (typeof obj.message.content === 'string') return obj.message.content
    if (Array.isArray(obj.message.content)) {
      return obj.message.content
        .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
        .join('')
    }
  }
  return ''
}

/**
 * BYOA CLI adapter for Google Antigravity CLI (`agy`).
 */
export class AntigravityAdapter extends CliAgentAdapter {
  /**
   * @param {object} [options]
   */
  constructor(options = {}) {
    super({
      id: 'antigravity',
      label: 'Antigravity CLI',
      binary: options.binary ?? 'agy',
      command: options.command ?? null,
      baseArgs: options.baseArgs ?? [],
      env: options.env ?? {},
      detectTimeoutMs: options.detectTimeoutMs,
      cancelGraceMs: options.cancelGraceMs,
      budgetCapability: {
        hardCap: false,
        usageSignal: true,
        reason: 'Antigravity CLI runs externally via agy; usage events are normalized when emitted, without hard mid-run cap.',
      },
    })
  }

  /**
   * Build non-interactive `agy` arguments for prompt execution.
   * @param {{ prompt: string }} params
   * @returns {string[]}
   */
  buildArgs({ prompt }) {
    return ['run', '--prompt', prompt]
  }

  /**
   * Parse an Antigravity CLI JSONL event line (or plain-text fallback) into normalized events.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const obj = parseJsonLine(line)
    if (!obj) {
      const trimmed = typeof line === 'string' ? line.trim() : ''
      if (!trimmed) return null
      return { type: 'message', role: 'assistant', text: trimmed }
    }

    if (obj.type === 'error' || obj.type === 'failed') {
      return {
        type: 'error',
        message: String(obj.error?.message ?? obj.message ?? 'Antigravity execution failed'),
        code: obj.error?.code ?? obj.code ?? 'ANTIGRAVITY_ERROR',
        raw: obj,
      }
    }

    const events = []
    if (obj.type === 'tool_use' || obj.type === 'tool_call' || obj.type === 'tool') {
      const name = String(obj.tool ?? obj.name ?? obj.tool_name ?? 'tool')
      const callId = obj.callId ?? obj.call_id ?? obj.id ? String(obj.callId ?? obj.call_id ?? obj.id) : null
      const status = obj.status === 'started' ? 'started' : (obj.error ? 'error' : 'completed')
      events.push({
        type: 'tool',
        name,
        callId,
        status,
        input: obj.input ?? obj.arguments ?? obj.parameters ?? null,
        output: status !== 'started' ? (obj.output ?? obj.result ?? null) : undefined,
        raw: obj,
      })
      if (status !== 'started') {
        const fw = extractFileWriteFromTool(name, obj.input ?? obj.arguments ?? obj.parameters, callId, obj)
        if (fw) events.push(fw)
      }
      return events
    }

    const text = extractAntigravityText(obj)
    if (text.length > 0 && obj.role !== 'user') {
      events.push({ type: 'message', role: 'assistant', text, raw: obj })
    }

    if (obj.usage && typeof obj.usage === 'object') {
      events.push(buildUsageEvent({
        inputTokens: obj.usage.input_tokens ?? obj.usage.inputTokens,
        outputTokens: obj.usage.output_tokens ?? obj.usage.outputTokens,
        totalTokens: obj.usage.total_tokens ?? obj.usage.totalTokens,
        cacheReadTokens: obj.usage.cache_read_input_tokens ?? obj.usage.cached_input_tokens,
        costUsd: obj.total_cost_usd ?? obj.cost_usd ?? obj.usage.cost_usd,
        raw: obj,
      }))
    }

    if (obj.type === 'done' || obj.type === 'result' || obj.type === 'completed') {
      events.push({ type: 'done', reason: String(obj.reason ?? obj.type ?? 'completed'), raw: obj })
    }

    return events.length > 0 ? events : null
  }
}
