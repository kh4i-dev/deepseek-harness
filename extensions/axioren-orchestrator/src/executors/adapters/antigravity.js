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
    // Headless runs edit workspace files by default; anything riskier follows the user's own agy settings.
    return ['-p', prompt, '--output-format', 'stream-json']
  }

  /** One step of a `stream-json` run: response text, or a tool call with its result. */
  #parseStep(obj) {
    const step = obj.step_update ?? {}
    if (step.step_type === 'agent_response' && typeof step.text_delta === 'string' && step.text_delta !== '') {
      return { type: 'message', role: 'assistant', text: step.text_delta, raw: obj }
    }
    if (step.step_type !== 'tool') return null
    const info = step.tool_info ?? {}
    const started = step.state !== 'DONE'
    return {
      type: 'tool',
      name: String(info.name ?? step.tool_name ?? 'tool'),
      callId: step.step_index === undefined ? null : String(step.step_index),
      status: started ? 'started' : info.error ? 'error' : 'completed',
      input: info.parameters ?? null,
      output: started ? undefined : info.output ?? info.error?.message ?? null,
      raw: obj,
    }
  }

  /** The last event of a `stream-json` run. Its usage covers the whole run, so step usage is not counted. */
  #parseResult(obj) {
    const result = obj.result ?? {}
    const usage = result.usage ?? {}
    const events = [buildUsageEvent({
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      totalTokens: usage.total_tokens,
      cacheReadTokens: usage.cache_read_tokens,
      raw: obj,
    })]
    events.push(result.status === 'SUCCESS'
      ? { type: 'done', reason: 'completed', raw: obj }
      : { type: 'error', message: String(result.error ?? `Antigravity run ended with status ${result.status}`), code: 'ANTIGRAVITY_ERROR', raw: obj })
    return events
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

    if (obj.event === 'init') return null
    if (obj.event === 'step_update') return this.#parseStep(obj)
    if (obj.event === 'result') return this.#parseResult(obj)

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
