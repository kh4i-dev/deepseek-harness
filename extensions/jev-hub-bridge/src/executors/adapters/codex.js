import {
  CliAgentAdapter,
  buildUsageEvent,
  extractFileWriteFromTool,
  parseJsonLine,
} from '../cli-agent-adapter.js'

/**
 * Normalize text content from a Codex item payload.
 * @param {Record<string, any>} item
 * @returns {string}
 */
function extractCodexMessageText(item) {
  if (typeof item.text === 'string') return item.text
  if (Array.isArray(item.content)) {
    return item.content
      .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
      .join('')
  }
  return ''
}

/**
 * BYOA CLI adapter for OpenAI Codex CLI (`codex exec --json`).
 */
export class CodexAdapter extends CliAgentAdapter {
  /**
   * @param {object} [options]
   */
  constructor(options = {}) {
    super({
      id: 'codex',
      label: 'Codex CLI',
      binary: options.binary ?? 'codex',
      supportsModel: true,
      credentialEnv: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
      command: options.command ?? null,
      baseArgs: options.baseArgs ?? [],
      env: options.env ?? {},
      detectTimeoutMs: options.detectTimeoutMs,
      cancelGraceMs: options.cancelGraceMs,
      budgetCapability: {
        hardCap: false,
        usageSignal: true,
        reason: 'Codex CLI reports turn.completed token usage in JSON output, but cannot be hard-capped mid-run by the bridge.',
      },
    })
  }

  /**
   * Build non-interactive `codex exec --json` arguments.
   * @param {{ prompt: string, model?: string | null }} params
   * @returns {string[]}
   */
  buildArgs({ prompt, model = null }) {
    // `codex exec` is read-only by default; this allows writes inside the worktree only.
    return ['exec', '--json', '--sandbox', 'workspace-write', ...(model ? ['--model', model] : []), prompt]
  }

  /**
   * Parse a Codex JSONL event line (or plain text fallback) into normalized events.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const obj = parseJsonLine(line)
    if (!obj) {
      return { type: 'message', role: 'assistant', text: line }
    }

    const events = []
    if ((obj.type === 'item.started' || obj.type === 'item.completed') && obj.item && typeof obj.item === 'object') {
      const item = obj.item
      const isStart = obj.type === 'item.started'
      const callId = item.id ? String(item.id) : null

      if ((item.type === 'agent_message' || item.type === 'message') && !isStart) {
        const text = extractCodexMessageText(item)
        if (text.length > 0) {
          events.push({ type: 'message', role: 'assistant', text, raw: obj })
        }
        return events.length > 0 ? events : null
      }

      if (item.type === 'command_execution') {
        const failed = !isStart && item.exit_code !== undefined && item.exit_code !== 0
        events.push({
          type: 'tool',
          name: 'command_execution',
          callId,
          status: isStart ? 'started' : (failed ? 'error' : 'completed'),
          input: item.command ? { command: item.command } : null,
          output: !isStart ? (item.aggregated_output ?? null) : undefined,
          raw: obj,
        })
        return events
      }

      if (item.type === 'mcp_tool_call' || item.type === 'tool_call') {
        const name = String(item.tool ?? item.name ?? 'tool')
        events.push({
          type: 'tool',
          name,
          callId,
          status: isStart ? 'started' : (item.error ? 'error' : 'completed'),
          input: item.arguments ?? item.input ?? null,
          output: !isStart ? (item.result ?? item.output ?? null) : undefined,
          raw: obj,
        })
        if (!isStart) {
          const fw = extractFileWriteFromTool(name, item.arguments ?? item.input, callId, obj)
          if (fw) events.push(fw)
        }
        return events
      }

      if (item.type === 'file_change' && !isStart) {
        events.push({
          type: 'tool',
          name: 'file_change',
          callId,
          status: item.status === 'failed' ? 'error' : 'completed',
          input: item.changes ?? null,
          raw: obj,
        })
        const changes = Array.isArray(item.changes)
          ? item.changes
          : (item.path ? [{ path: item.path, kind: item.kind }] : [])
        for (const change of changes) {
          if (typeof change?.path === 'string' && change.path.length > 0) {
            events.push({
              type: 'file-write',
              path: change.path,
              action: change.kind === 'add' ? 'create' : (change.kind === 'delete' ? 'delete' : 'edit'),
              callId,
              raw: obj,
            })
          }
        }
        return events
      }

      return null
    }

    if (obj.type === 'turn.completed') {
      if (obj.usage && typeof obj.usage === 'object') {
        events.push(buildUsageEvent({
          inputTokens: obj.usage.input_tokens,
          outputTokens: obj.usage.output_tokens,
          totalTokens: obj.usage.total_tokens,
          cacheReadTokens: obj.usage.cached_input_tokens,
          raw: obj,
        }))
      }
      events.push({ type: 'done', reason: 'turn.completed', raw: obj })
      return events
    }

    if (obj.type === 'turn.failed' || obj.type === 'error') {
      return {
        type: 'error',
        message: String(obj.error?.message ?? obj.message ?? 'Codex execution failed'),
        code: obj.error?.code ?? obj.code ?? 'CODEX_ERROR',
        raw: obj,
      }
    }

    return null
  }
}
