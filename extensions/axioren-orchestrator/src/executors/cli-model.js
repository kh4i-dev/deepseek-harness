// cli-model.js — model selection contract shared by admission, planner and the BYOA CLI adapters.

const CLI_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@#+~[\]-]{0,199}$/
const BYOA_PREFIX = 'byoa:'
/** Free fallbacks that do not bill the operator when a model refuses a run. */
const DEFAULT_FALLBACK_MODELS = {
  opencode: ['opencode/hy4-flash-free', 'opencode/mimo-v2.6-flash-free'],
}
/** OpenCode reaches every provider the operator signed in to, pay-per-use ones included. */
const DEFAULT_ALLOWED_MODELS = {
  opencode: ['opencode-go/*', 'opencode/*-free'],
}

/** Name of one CLI's own setting, such as `AXIO_OPENCODE_ALLOWED_MODELS`. */
export const agentEnvKey = (agentId, suffix) => `AXIO_${String(agentId).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_${suffix}`

/**
 * Whether a model id may be placed in a CLI argument vector. A leading dash would be read as a
 * flag, and some npm shims launch through cmd.exe, so whitespace and shell metacharacters are refused.
 * @param {unknown} model
 * @returns {boolean}
 */
export function isValidCliModel(model) {
  return typeof model === 'string' && CLI_MODEL_PATTERN.test(model)
}

/**
 * Parse a worker-pool reference: `byoa:<agent>` or `byoa:<agent>:<model>`.
 * @param {unknown} ref
 * @returns {{ agent: string, model: string | null } | null} Null when the reference names no CLI agent.
 */
export function parseByoaRef(ref) {
  if (typeof ref !== 'string' || !ref.startsWith(BYOA_PREFIX)) return null
  const body = ref.slice(BYOA_PREFIX.length).trim()
  const split = body.indexOf(':')
  const agent = (split < 0 ? body : body.slice(0, split)).trim()
  if (!agent) return null
  const model = split < 0 ? '' : body.slice(split + 1).trim()
  return { agent, model: model || null }
}

/**
 * Models the bridge may run on one CLI, from `AXIO_<AGENT>_ALLOWED_MODELS` (comma separated, where
 * `*` matches any characters). An empty value keeps the default, so it cannot lift the limit by accident.
 * @param {string} agentId
 * @param {Record<string, string | undefined>} [env]
 * @returns {readonly string[] | null} Null when any model may run.
 */
export function allowedModelsFor(agentId, env = process.env) {
  const listed = String(env?.[agentEnvKey(agentId, 'ALLOWED_MODELS')] ?? '').split(',').map((item) => item.trim()).filter(Boolean)
  const patterns = listed.length > 0 ? listed : (DEFAULT_ALLOWED_MODELS[agentId] ?? null)
  return patterns === null || patterns.includes('*') ? null : Object.freeze([...patterns])
}

/**
 * Whether a model matches one of the allowed patterns.
 * @param {readonly string[] | null} patterns From `allowedModelsFor`.
 * @param {unknown} model
 * @returns {boolean}
 */
export function matchesAllowedModel(patterns, model) {
  if (patterns === null) return true
  if (typeof model !== 'string') return false
  return patterns.some((pattern) => new RegExp(`^${pattern.split('*').map((text) => text.replace(/[\\^$.+?()[\]{}|]/g, '\\$&')).join('.*')}$`).test(model))
}

/**
 * Ordered fallback models an operator allows for one CLI. The env name is
 * `AXIO_<AGENT>_FALLBACK_MODELS` (comma separated); prefix an entry with `paid:` when it may
 * bill the operator, which is used only with `AXIO_MODEL_FALLBACK_ALLOW_PAID=1`.
 * @param {string} agentId
 * @param {Record<string, string | undefined>} [env]
 * @param {unknown} [requested] Optional per-task subset, returned only when the operator allows it.
 * @returns {string[]}
 */
export function fallbackModelsFor(agentId, env = process.env, requested = null) {
  const raw = env?.[agentEnvKey(agentId, 'FALLBACK_MODELS')]
  const allowPaid = env?.AXIO_MODEL_FALLBACK_ALLOW_PAID === '1'
  const entries = raw !== undefined
    ? String(raw).split(',').map((item) => item.trim()).filter(Boolean).map((item) => {
        const paid = /^paid:/i.test(item)
        const model = paid ? item.slice('paid:'.length).trim() : item.replace(/^free:/i, '').trim()
        return { model, paid }
      })
    : (DEFAULT_FALLBACK_MODELS[agentId] ?? []).map((model) => ({ model, paid: false }))
  const allowed = [...new Set(entries
    .filter((entry) => entry.model && isValidCliModel(entry.model) && !entry.model.startsWith(BYOA_PREFIX) && (!entry.paid || allowPaid))
    .map((entry) => entry.model))]
  if (!Array.isArray(requested)) return allowed
  return [...new Set(requested.filter((model) => typeof model === 'string' && allowed.includes(model)))]
}
