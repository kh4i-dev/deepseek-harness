import {
  CliAgentAdapter,
  buildUsageEvent,
  extractFileWriteFromTool,
  parseJsonLine,
} from '../cli-agent-adapter.js'

/**
 * BYOA CLI adapter for Google Gemini CLI (`gemini -p <prompt> --output-format stream-json`).
 */
export class GeminiCliAdapter extends CliAgentAdapter {
  /**
   * @param {object} [options]
   */
  constructor(options = {}) {
    super({
      id: 'gemini-cli',
      label: 'Gemini CLI',
      binary: options.binary ?? 'gemini',
      supportsModel: true,
      credentialEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
      command: options.command ?? null,
      baseArgs: options.baseArgs ?? [],
      env: options.env ?? {},
      detectTimeoutMs: options.detectTimeoutMs,
      cancelGraceMs: options.cancelGraceMs,
      budgetCapability: {
        hardCap: false,
        usageSignal: true,
        reason: 'Gemini CLI emits usage stats in stream-json output, but does not expose a bridge-enforced mid-run hard token cap.',
      },
    })
  }

  /**
   * Build non-interactive `gemini -p <prompt> --output-format stream-json` arguments.
   * @param {{ prompt: string, model?: string | null }} params
   * @returns {string[]}
   */
  buildArgs({ prompt, model = null }) {
    // The default mode asks before each edit, which a headless run cannot answer.
    return ['-p', prompt, '--output-format', 'stream-json', '--approval-mode', 'auto_edit', ...(model ? ['--model', model] : [])]
  }

  /**
   * Parse a Gemini CLI stream-json line or plain text fallback into normalized events.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const obj = parseJsonLine(line)
    if (!obj) {
      return { type: 'message', role: 'assistant', text: line }
    }

    const events = []
    if (obj.type === 'message') {
      if (obj.role === 'user') return null
      const text = obj.content ?? obj.text ?? ''
      if (typeof text === 'string' && text.length > 0) {
        return { type: 'message', role: obj.role ?? 'assistant', text, raw: obj }
      }
      return null
    }

    if (obj.type === 'tool_use') {
      const name = String(obj.tool_name ?? obj.name ?? 'tool')
      const callId = obj.tool_id ?? obj.callId ?? obj.id ?? null
      const input = obj.parameters ?? obj.input ?? obj.args ?? null
      events.push({
        type: 'tool',
        name,
        callId: callId ? String(callId) : null,
        status: 'started',
        input,
        raw: obj,
      })
      const fileWrite = extractFileWriteFromTool(name, input, callId ? String(callId) : null, obj)
      if (fileWrite) events.push(fileWrite)
      return events
    }

    if (obj.type === 'tool_result') {
      return {
        type: 'tool',
        name: String(obj.tool_name ?? obj.name ?? 'tool_result'),
        callId: obj.tool_id ?? obj.callId ?? obj.id ? String(obj.tool_id ?? obj.callId ?? obj.id) : null,
        status: obj.status === 'error' ? 'error' : 'completed',
        output: obj.output ?? null,
        raw: obj,
      }
    }

    if (obj.type === 'result') {
      const stats = obj.stats ?? obj.usage ?? null
      if (stats && typeof stats === 'object') {
        events.push(buildUsageEvent({
          inputTokens: stats.input_tokens,
          outputTokens: stats.output_tokens,
          totalTokens: stats.total_tokens,
          cacheReadTokens: stats.cached,
          raw: obj,
        }))
      }
      if (obj.status === 'error' || obj.error) {
        events.push({
          type: 'error',
          message: String(obj.error?.message ?? obj.error ?? 'Gemini CLI returned an error'),
          code: 'GEMINI_ERROR',
          raw: obj,
        })
      } else {
        events.push({
          type: 'done',
          reason: typeof obj.status === 'string' ? obj.status : 'success',
          text: typeof obj.response === 'string' ? obj.response : (typeof obj.text === 'string' ? obj.text : null),
          raw: obj,
        })
      }
      return events
    }

    if (obj.type === 'error') {
      return {
        type: 'error',
        message: String(obj.error?.message ?? obj.message ?? 'Gemini CLI error'),
        code: obj.code ?? 'GEMINI_ERROR',
        raw: obj,
      }
    }

    if (obj.type === 'init') return null
    return null
  }
}
