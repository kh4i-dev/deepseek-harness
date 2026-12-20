// cli-model.js — model selection contract shared by admission, planner and the BYOA CLI adapters.

const CLI_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@#+~[\]-]{0,199}$/
const BYOA_PREFIX = 'byoa:'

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
