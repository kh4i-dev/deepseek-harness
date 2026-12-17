/**
 * verified-hindsight-loop — Cordis function plugin (out-of-tree sandbox).
 *
 * Wires the deterministic inner loop onto NATIVE extension points only
 * (zero core changes):
 * - `tools/pre-execute`  → circuit breaker (deny REPEAT_FAILURE)
 * - `tools/post-execute` → verification gate (block CHECK_FAILED) + trace + promotion
 * - `agent/pre-step`     → recall injection (first prompt / after compaction)
 * - `agent/created`      → compaction marker (source 'compact')
 *
 * Guardrails: verified-only retain (FAIL→PASS state machine), secret scrubbing
 * before any Hindsight call, and an EXPLICIT sandbox bank
 * (`coding-agent::sandbox-test`) that never touches the real project bank.
 * @module verified-hindsight-loop
 */
import { VerifiedLoopController } from './loop.js'

export const name = 'verified-hindsight-loop'

export const inject = []

function envValue(key, fallback) {
  const value = process.env[key]
  return value === undefined || value === '' ? fallback : value
}

function positiveInt(key, value) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new TypeError(`${key} must be a positive integer, got ${JSON.stringify(value)}`)
  }
  return parsed
}

function flag(key, value) {
  return String(value) !== '0' && String(value).toLowerCase() !== 'false'
}

/**
 * Resolve plugin configuration: defaults ← patch-line `config` ← `VLOOP_*` env.
 * Misconfiguration fails loud at load (repo convention).
 * @param {object} [config] - the optional `config` block of the cordis row.
 * @returns {object} the resolved controller configuration.
 */
export function resolveConfig(config = {}) {
  const verifyMode = String(envValue('VLOOP_VERIFY_MODE', config.verifyMode ?? 'on-edit'))
  if (verifyMode !== 'off' && verifyMode !== 'on-edit') {
    throw new TypeError(`VLOOP_VERIFY_MODE must be 'off' or 'on-edit', got ${JSON.stringify(verifyMode)}`)
  }
  const breakerScope = String(envValue('VLOOP_BREAKER_SCOPE', config.breakerScope ?? 'signature'))
  if (breakerScope !== 'signature' && breakerScope !== 'tool') {
    throw new TypeError(`VLOOP_BREAKER_SCOPE must be 'signature' or 'tool', got ${JSON.stringify(breakerScope)}`)
  }
  return {
    traceDir: String(envValue('VLOOP_TRACE_DIR', config.traceDir ?? '.dsh/verified-loop/traces')),
    retentionDays: positiveInt('VLOOP_RETENTION_DAYS', envValue('VLOOP_RETENTION_DAYS', config.retentionDays ?? 7)),
    verifyMode,
    verifyCommand: String(envValue('VLOOP_VERIFY_COMMAND', config.verifyCommand ?? 'pnpm vitest related {files} --run')),
    verifyTimeoutMs: positiveInt('VLOOP_VERIFY_TIMEOUT_MS', envValue('VLOOP_VERIFY_TIMEOUT_MS', config.verifyTimeoutMs ?? 120_000)),
    maxFeedbackChars: positiveInt('VLOOP_MAX_FEEDBACK_CHARS', envValue('VLOOP_MAX_FEEDBACK_CHARS', config.maxFeedbackChars ?? 4000)),
    breakerThreshold: positiveInt('VLOOP_BREAKER_THRESHOLD', envValue('VLOOP_BREAKER_THRESHOLD', config.breakerThreshold ?? 3)),
    breakerScope,
    recallEnabled: flag('VLOOP_RECALL_ENABLED', envValue('VLOOP_RECALL_ENABLED', config.recallEnabled === false ? '0' : '1')),
    recallLimit: positiveInt('VLOOP_RECALL_LIMIT', envValue('VLOOP_RECALL_LIMIT', config.recallLimit ?? 3)),
    recallMaxChars: positiveInt('VLOOP_RECALL_MAX_CHARS', envValue('VLOOP_RECALL_MAX_CHARS', config.recallMaxChars ?? 2000)),
    injectQueryMaxChars: positiveInt('VLOOP_INJECT_QUERY_MAX_CHARS', envValue('VLOOP_INJECT_QUERY_MAX_CHARS', config.injectQueryMaxChars ?? 500)),
    repoRoot: String(envValue('VLOOP_REPO_ROOT', config.repoRoot ?? process.cwd())),
    verifyTools: config.verifyTools ?? undefined,
    hindsight: {
      apiUrl: String(envValue('VLOOP_HINDSIGHT_URL', config.hindsight?.apiUrl ?? 'http://127.0.0.1:9077')),
      bank: String(envValue('VLOOP_SANDBOX_BANK', config.hindsight?.bank ?? 'coding-agent::sandbox-test')),
    },
    now: config.now ?? (() => Date.now()),
    spawnImpl: config.spawnImpl,
    fetchImpl: config.fetchImpl,
    client: config.client,
  }
}

/**
 * Cordis function-plugin entry.
 * @param {object} ctx - the Cordis context (event bus, logger).
 * @param {object} [config] - the optional `config` block of the cordis row.
 * @returns {void}
 */
export function apply(ctx, config = {}) {
  const disabled = String(envValue('VLOOP_DISABLED', config.disabled === true ? '1' : '0')).toLowerCase()
  if (disabled === '1' || disabled === 'true') {
    ctx.logger?.info?.('verified-hindsight-loop: disabled — no listeners registered')
    return
  }
  const resolved = resolveConfig(config)
  const controller = new VerifiedLoopController(resolved)

  ctx.on('tools/pre-execute', async (exec, next) => {
    const decision = await controller.onPreExecute(exec)
    if (decision !== undefined) return decision
    return next()
  })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await controller.onPostExecute(exec, result)
    if (decision !== undefined) return decision
    return next()
  })

  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter') return decision
    const sessionId = agent?.session?.header?.id ?? 'unknown'
    const injection = await controller.recallInjection(sessionId, messages)
    if (injection === null) return decision
    return { ...decision, messages: [...decision.messages, injection] }
  })

  ctx.on('agent/created', ({ agent, source }) => {
    if (source !== 'compact') return
    controller.noteCompaction(agent?.session?.header?.id ?? 'unknown')
  })

  ctx.logger?.info?.(`verified-hindsight-loop: active (bank=${resolved.hindsight.bank}, verify=${resolved.verifyMode}, breaker>=${resolved.breakerThreshold}, recall=${resolved.recallEnabled})`)
}
