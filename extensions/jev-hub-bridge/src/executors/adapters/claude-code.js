import {
  CliAgentAdapter,
  buildUsageEvent,
  extractFileWriteFromTool,
  parseJsonLine,
} from '../cli-agent-adapter.js'

/**
 * Extract normalized usage fields from a Claude Code message or result payload.
 * @param {Record<string, any> | undefined} usage
 * @param {number | undefined} costUsd
 * @param {unknown} raw
 * @returns {object | null}
 */
function parseClaudeUsage(usage, costUsd, raw) {
  if (!usage && !Number.isFinite(costUsd)) return null
  const inputTokens = Number.isFinite(usage?.input_tokens) ? usage.input_tokens : null
  const outputTokens = Number.isFinite(usage?.output_tokens) ? usage.output_tokens : null
  const cacheReadTokens = Number.isFinite(usage?.cache_read_input_tokens) ? usage.cache_read_input_tokens : null
  const cacheWriteTokens = Number.isFinite(usage?.cache_creation_input_tokens) ? usage.cache_creation_input_tokens : null
  return buildUsageEvent({
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    costUsd: Number.isFinite(costUsd) ? costUsd : null,
    raw,
  })
}

/**
 * BYOA CLI adapter for Anthropic Claude Code (`claude -p --output-format stream-json`).
 */
export class ClaudeCodeAdapter extends CliAgentAdapter {
  /**
   * @param {object} [options]
   */
  constructor(options = {}) {
    super({
      id: 'claude-code',
      label: 'Claude Code CLI',
      binary: options.binary ?? 'claude',
      supportsModel: true,
      credentialEnv: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'],
      knownModels: ['opus', 'sonnet', 'haiku'],
      command: options.command ?? null,
      baseArgs: options.baseArgs ?? [],
      env: options.env ?? {},
      detectTimeoutMs: options.detectTimeoutMs,
      cancelGraceMs: options.cancelGraceMs,
      budgetCapability: {
        hardCap: false,
        usageSignal: true,
        reason: 'Claude Code CLI reports token/cost usage in stream-json output, but does not expose a bridge-enforced mid-run hard token cap.',
      },
    })
  }

  /**
   * Build non-interactive stream-json arguments for Claude Code.
   * @param {{ prompt: string, model?: string | null }} params
   * @returns {string[]}
   */
  buildArgs({ prompt, model = null, mode = 'worker' }) {
    // Nobody can answer a prompt in a worktree run: edits are accepted, other permissions stay the user's own.
    // A discussion turn gets no filesystem or shell tools at all.
    if (mode === 'discuss') return ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'plan', '--disallowedTools', '*', ...(model ? ['--model', model] : [])]
    return ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', ...(model ? ['--model', model] : [])]
  }

  /**
   * Parse a Claude Code stream-json line (or plain text fallback) into normalized events.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const obj = parseJsonLine(line)
    if (!obj) {
      return { type: 'message', role: 'assistant', text: line }
    }

    const events = []
    if (obj.type === 'assistant' && obj.message && typeof obj.message === 'object') {
      const content = Array.isArray(obj.message.content) ? obj.message.content : []
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
          events.push({ type: 'message', role: 'assistant', text: block.text, raw: obj })
        } else if (block.type === 'tool_use') {
          const name = String(block.name ?? 'unknown')
          const callId = block.id ? String(block.id) : null
          events.push({
            type: 'tool',
            name,
            callId,
            status: 'started',
            input: block.input ?? null,
            raw: obj,
          })
          const fileWrite = extractFileWriteFromTool(name, block.input, callId, obj)
          if (fileWrite) events.push(fileWrite)
        }
      }
      const usageEv = parseClaudeUsage(obj.message.usage, obj.cost_usd, obj)
      if (usageEv) events.push(usageEv)
      return events.length > 0 ? events : null
    }

    if (obj.type === 'user' && obj.message && typeof obj.message === 'object') {
      const content = Array.isArray(obj.message.content) ? obj.message.content : []
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        if (block.type === 'tool_result') {
          events.push({
            type: 'tool',
            name: String(block.name ?? 'tool_result'),
            callId: block.tool_use_id ? String(block.tool_use_id) : null,
            status: block.is_error === true ? 'error' : 'completed',
            output: block.content ?? null,
            raw: obj,
          })
        }
      }
      return events.length > 0 ? events : null
    }

    if (obj.type === 'stream_event' && obj.event?.type === 'content_block_delta') {
      const text = obj.event?.delta?.text
      if (typeof text === 'string' && text.length > 0) {
        return { type: 'message', role: 'assistant', text, raw: obj }
      }
      return null
    }

    if (obj.type === 'result') {
      const usageEv = parseClaudeUsage(obj.usage, obj.total_cost_usd, obj)
      if (usageEv) events.push(usageEv)
      if (obj.is_error === true || obj.subtype === 'error') {
        events.push({
          type: 'error',
          message: String(obj.result ?? obj.error ?? 'Claude Code returned an error'),
          code: typeof obj.subtype === 'string' ? obj.subtype : 'CLAUDE_ERROR',
          raw: obj,
        })
      } else {
        events.push({
          type: 'done',
          reason: typeof obj.subtype === 'string' ? obj.subtype : 'success',
          text: typeof obj.result === 'string' ? obj.result : null,
          raw: obj,
        })
      }
      return events
    }

    if (obj.type === 'error') {
      return {
        type: 'error',
        message: String(obj.error?.message ?? obj.message ?? 'Claude Code error'),
        code: obj.error?.type ?? obj.code ?? 'CLAUDE_ERROR',
        raw: obj,
      }
    }

    if (obj.type === 'system') return null
    return null
  }
}
