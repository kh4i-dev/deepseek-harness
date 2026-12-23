import fs from 'node:fs'
import path from 'node:path'
import {
  CliAgentAdapter,
  buildUsageEvent,
  extractFileWriteFromTool,
  parseJsonLine,
} from '../cli-agent-adapter.js'

/** Free on OpenCode, with zero data retention. `AXIO_OPENCODE_MODEL` replaces it; empty means OpenCode's own default, which needs `AXIO_OPENCODE_ALLOWED_MODELS=*`. */
export const DEFAULT_OPENCODE_MODEL = 'opencode/deepseek-v4.1-flash-free'

/**
 * Create the bridge-owned config directory for OpenCode workers. Without this, OpenCode loads
 * the user's global plugins and MCP servers into every worker run. An existing opencode.json is
 * left alone so an operator can add settings.
 * @param {string} dirPath Directory for OPENCODE_CONFIG_DIR.
 * @returns {string} The resolved directory.
 */
export function ensureOpenCodeWorkerConfigDir(dirPath) {
  const resolved = path.resolve(dirPath)
  fs.mkdirSync(resolved, { recursive: true })
  const configFile = path.join(resolved, 'opencode.json')
  if (!fs.existsSync(configFile)) fs.writeFileSync(configFile, '{}\n')
  return resolved
}

/**
 * Keep a worker inside its directory. OpenCode allows everything by default, MCP servers that drive the
 * user's browser included. A policy holds whatever the prompt or a saved approval says.
 * The shell stays off because any script it starts reads and writes with the user's full rights.
 * @param {{ shell: boolean }} options
 * @returns {object} OpenCode configuration merged over the user's own.
 */
export function openCodeWorkerConfig({ shell, mode = 'worker' }) {
  const tools = mode === 'discuss' ? [] : ['read', 'edit', 'glob', 'grep', ...(shell ? ['shell'] : [])]
  const rule = (action, resource, effect) => ({ action, resource, effect })
  return {
    policies: [
      rule('mcp.use', '*', 'deny'),
      rule('tool.use', '*', 'deny'),
      ...tools.map((tool) => rule('tool.use', `${tool}:*`, 'allow')),
      rule('tool.use', 'external_directory:*', 'deny'),
    ],
  }
}

/**
 * BYOA CLI adapter for OpenCode (`opencode run --format json`).
 */
export class OpenCodeAdapter extends CliAgentAdapter {
  /**
   * @param {object} [options]
   */
  constructor(options = {}) {
    const explicitConfigDir = options.configDir !== undefined
      ? options.configDir
      : (process.env.AXIO_OPENCODE_CONFIG_DIR || null)
    const configDir = explicitConfigDir ? ensureOpenCodeWorkerConfigDir(explicitConfigDir) : null
    super({
      id: 'opencode',
      label: 'OpenCode CLI',
      binary: options.binary ?? 'opencode',
      supportsModel: true,
      listModelsArgs: ['models'],
      defaultModel: options.defaultModel ?? process.env.AXIO_OPENCODE_MODEL ?? DEFAULT_OPENCODE_MODEL,
      allowedModels: options.allowedModels,
      command: options.command ?? null,
      baseArgs: options.baseArgs ?? [],
      env: {
        ...(configDir ? { OPENCODE_CONFIG_DIR: configDir } : {}),
        // A project's opencode.json outranks the policies below, and the worker could write one itself.
        OPENCODE_DISABLE_PROJECT_CONFIG: '1',
        OPENCODE_CONFIG_CONTENT: JSON.stringify(openCodeWorkerConfig({ shell: options.shell ?? process.env.AXIO_OPENCODE_SHELL === '1' })),
        ...options.env,
      },
      credentialEnv: ['OPENCODE_API_KEY'],
      detectTimeoutMs: options.detectTimeoutMs,
      cancelGraceMs: options.cancelGraceMs,
      budgetCapability: {
        hardCap: false,
        usageSignal: true,
        reason: 'OpenCode CLI reports step_finish token usage in JSON mode, but external CLI execution has no bridge-enforced hard token cap.',
      },
    })
  }

  /**
   * Build non-interactive `opencode run --format json` arguments.
   * @param {{ prompt: string, model?: string | null }} params
   * @returns {string[]}
   */
  buildArgs({ prompt, model = null }) {
    // The shared background service would ignore this run's environment and policies.
    return ['run', '--standalone', '--format', 'json', ...(model ? ['--model', model] : []), prompt]
  }

  /**
   * Parse an OpenCode JSON event line or plain-text output line into normalized events.
   * @param {string} line
   * @returns {object | object[] | null}
   */
  parseLine(line) {
    const obj = parseJsonLine(line)
    if (!obj) {
      return { type: 'message', role: 'assistant', text: line }
    }

    const events = []
    if (obj.type === 'text') {
      const text = obj.part?.text ?? obj.text ?? ''
      if (typeof text === 'string' && text.length > 0) {
        return { type: 'message', role: 'assistant', text, raw: obj }
      }
      return null
    }

    if (obj.type === 'message') {
      const text = obj.text ?? obj.content ?? obj.part?.text ?? ''
      if (typeof text === 'string' && text.length > 0) {
        return { type: 'message', role: obj.role ?? 'assistant', text, raw: obj }
      }
      return null
    }

    if (obj.type === 'tool_use') {
      const part = obj.part && typeof obj.part === 'object' ? obj.part : obj
      const state = part.state && typeof part.state === 'object' ? part.state : {}
      const name = String(part.tool ?? part.name ?? 'tool')
      const callId = part.callID ?? part.callId ?? part.id ?? null
      const status = state.status === 'error'
        ? 'error'
        : (state.status === 'running' || state.status === 'pending' ? 'started' : 'completed')
      const input = state.input ?? part.input ?? null
      const output = state.output ?? part.output ?? undefined

      events.push({
        type: 'tool',
        name,
        callId: callId ? String(callId) : null,
        status,
        input,
        output,
        raw: obj,
      })
      const fileWrite = extractFileWriteFromTool(name, input, callId ? String(callId) : null, obj)
      if (fileWrite) events.push(fileWrite)
      return events
    }

    if (obj.type === 'step_finish') {
      const part = obj.part && typeof obj.part === 'object' ? obj.part : obj
      const tokens = part.tokens ?? obj.usage ?? null
      if (tokens || Number.isFinite(part.cost)) {
        events.push(buildUsageEvent({
          inputTokens: tokens?.input ?? tokens?.input_tokens,
          outputTokens: tokens?.output ?? tokens?.output_tokens,
          totalTokens: tokens?.total ?? tokens?.total_tokens,
          cacheReadTokens: tokens?.cache?.read,
          cacheWriteTokens: tokens?.cache?.write,
          costUsd: part.cost,
          raw: obj,
        }))
      }
      if (part.reason === 'stop' || part.reason === 'end_turn') {
        events.push({ type: 'done', reason: part.reason, raw: obj })
      }
      return events.length > 0 ? events : null
    }

    if (obj.type === 'done') {
      return { type: 'done', reason: obj.reason ?? 'completed', text: obj.text ?? null, raw: obj }
    }

    // The model refused the call (quota, rate limit, plan) and OpenCode waits before it asks again.
    if (obj.type === 'retry') {
      const status = Number.isFinite(obj.error?.status) ? obj.error.status : null
      return {
        type: 'retry',
        message: `${status === null ? '' : `HTTP ${status}: `}${String(obj.error?.message ?? 'the model did not answer')}`,
        code: obj.error?.type ?? 'OPENCODE_RETRY',
        retryAt: Number.isFinite(obj.nextRetryAt) ? obj.nextRetryAt : null,
      }
    }

    if (obj.type === 'error') {
      const msg = obj.error?.data?.message ?? obj.error?.message ?? obj.message ?? 'OpenCode error'
      return {
        type: 'error',
        message: String(msg),
        code: obj.error?.name ?? obj.error?.type ?? obj.code ?? 'OPENCODE_ERROR',
        retryAt: Number.isFinite(obj.error?.retryAfterMs) ? Date.now() + obj.error.retryAfterMs : null,
        raw: obj,
      }
    }

    return null
  }
}
