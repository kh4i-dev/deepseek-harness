// jev-router.js - optional model routing through Jev on OpenCode Go's System One endpoint.
// Jev only chooses among the models the caller put in the pool; any failure keeps the
// planner's deterministic assignment.

import { parseByoaRef } from './executors/cli-model.js'

export const DEFAULT_JEV_URL = 'https://opencode.ai/inference/systemone/v1/systemone'
export const DEFAULT_JEV_MODEL = 'jev-1.13-free'
const DEFAULT_JEV_TIMEOUT_MS = 8_000
const MAX_QUESTIONS = 20
const MAX_STATE_CHARS = 12_000

function trimmed(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function apiKeyFor(env) {
  return trimmed(env?.AXIO_JEV_API_KEY) || trimmed(env?.OPENCODE_API_KEY) || trimmed(env?.OPENCODE_GO_KEY) || null
}

function timeoutFor(env) {
  const raw = env?.AXIO_JEV_TIMEOUT_MS
  if (raw === undefined || raw === '') return DEFAULT_JEV_TIMEOUT_MS
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647 ? parsed : null
}

/**
 * Read the optional Jev router settings. It is off unless `AXIO_JEV_ROUTER=1/true/on` and a key
 * (`AXIO_JEV_API_KEY`, `OPENCODE_API_KEY` or `OPENCODE_GO_KEY`) is set.
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ enabled: boolean, reason?: string, url?: string, model?: string, key?: string, timeoutMs?: number }}
 */
export function jevRouterConfig(env = process.env) {
  const flag = String(env?.AXIO_JEV_ROUTER ?? '').trim().toLowerCase()
  if (!['1', 'true', 'on', 'yes'].includes(flag)) return { enabled: false, reason: 'AXIO_JEV_ROUTER is off' }
  const key = apiKeyFor(env)
  if (!key) return { enabled: false, reason: 'AXIO_JEV_ROUTER is on but AXIO_JEV_API_KEY, OPENCODE_API_KEY and OPENCODE_GO_KEY are empty' }
  const timeoutMs = timeoutFor(env)
  if (timeoutMs === null) return { enabled: false, reason: 'AXIO_JEV_TIMEOUT_MS must be a positive integer' }
  const url = trimmed(env?.AXIO_JEV_URL) || DEFAULT_JEV_URL
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { enabled: false, reason: 'AXIO_JEV_URL must be an http(s) URL' }
  } catch {
    return { enabled: false, reason: 'AXIO_JEV_URL is not a valid URL' }
  }
  const model = trimmed(env?.AXIO_JEV_MODEL) || DEFAULT_JEV_MODEL
  return { enabled: true, url, model, key, timeoutMs }
}

const cliAgentOf = (part) => {
  const agent = trimmed(part.preferredAgent ?? part.spec?.preferredAgent)
  return agent === 'native' ? '' : agent
}

/** Pool entries one part can run. A plain id is a native worker's model, so a part that belongs to a CLI only takes `byoa:` entries. */
function modelsForPart(part, models, allowsModel) {
  const cliOnly = cliAgentOf(part) !== ''
  return models.filter((model) => {
    if (!model.startsWith('byoa:')) return !cliOnly
    const ref = parseByoaRef(model)
    return ref !== null && allowsModel(ref.agent, ref.model)
  })
}

/** Place one chosen model on a part with the same assignment rules the planner uses. */
function withPartModel(part, model, pool) {
  const spec = { ...(part.spec ?? {}) }
  const dispatcher = { ...(spec.dispatcher ?? {}) }
  if (model.startsWith('byoa:')) {
    const ref = parseByoaRef(model)
    if (!ref) return part
    if (ref.model) spec.model = ref.model
    else delete spec.model
    spec.preferredAgent = ref.agent
    delete dispatcher.model
    if (Object.keys(dispatcher).length > 0) spec.dispatcher = dispatcher
    else delete spec.dispatcher
    return { ...part, preferredAgent: ref.agent, spec }
  }
  dispatcher.model = model
  const fallbacks = pool.filter((candidate) => candidate !== model && !candidate.startsWith('byoa:'))
  if (fallbacks.length > 0) dispatcher.fallbackModels = fallbacks
  else delete dispatcher.fallbackModels
  spec.dispatcher = dispatcher
  return { ...part, spec }
}

/** The model an answer names, or null unless it is one of `allowed`. */
function chosenModel(answer, pool, allowed) {
  if (!answer || typeof answer !== 'object') return null
  const pick = (value) => {
    if (typeof value !== 'string') return null
    const slot = /^m(\d+)$/.exec(value)
    const model = slot ? pool[Number(slot[1])] : value
    return allowed.includes(model) ? model : null
  }
  const direct = pick(answer.choice) ?? pick(answer.value)
  if (direct) return direct
  if (answer.probabilities && typeof answer.probabilities === 'object') {
    const best = Object.entries(answer.probabilities)
      .filter(([, probability]) => typeof probability === 'number')
      .sort((left, right) => right[1] - left[1])[0]
    if (best) return pick(best[0])
  }
  return null
}

function stateFor(goalText, parts, pool) {
  const state = {
    goal: trimmed(goalText).slice(0, 1200),
    pool,
    parts: parts.map((part, index) => ({
      id: `p${index}`,
      name: part.name ?? null,
      complexity: part.complexity ?? null,
      description: trimmed(part.spec?.description ?? part.title ?? '').slice(0, 500),
      files: (part.spec?.writes ?? []).map((write) => write?.path).filter((file) => typeof file === 'string').slice(0, 12),
      preferredAgent: part.preferredAgent ?? part.spec?.preferredAgent ?? null,
    })),
  }
  const text = JSON.stringify(state)
  return text.length <= MAX_STATE_CHARS ? state : { ...state, goal: state.goal.slice(0, 400), parts: state.parts.map((part) => ({ ...part, description: part.description.slice(0, 180), files: part.files.slice(0, 5) })) }
}

function errorMessage(error) {
  const message = String(error?.message ?? error)
  return message.replace(/\b(?:sk|nvapi|ghp|jv_live)[-_A-Za-z0-9]{8,}\b/g, '***').slice(0, 200)
}

/**
 * Ask Jev to choose one model from `pool` for each planned part that can run more than one of them. Returns a new result with routed
 * parts, or the original result on any failure (HTTP 429, timeout, bad answer, missing key, off).
 * @param {object} result Plan result with `ok` and `parts`.
 * @param {object} options
 * @param {string} [options.goalText]
 * @param {string[]} [options.pool] Planned model pool.
 * @param {(agent: string, model: string | null) => boolean} [options.allowsModel] Whether a CLI may run a model; null means its default.
 * @param {Record<string, string | undefined>} [options.env]
 * @param {(message: string) => void} [options.log]
 * @param {typeof fetch} [options.fetchImpl]
 * @returns {Promise<object>}
 */
export async function routePlannedModelsWithJev(result, { goalText = '', pool = [], allowsModel = () => true, env = process.env, log = () => {}, fetchImpl = fetch } = {}) {
  if (!result?.ok || !Array.isArray(result.parts) || result.parts.length === 0) return result
  const models = [...new Set(Array.isArray(pool) ? pool.map((model) => trimmed(model)).filter(Boolean) : [])]
  if (models.length <= 1) return result
  const config = jevRouterConfig(env)
  if (!config.enabled) {
    if (config.reason && config.reason !== 'AXIO_JEV_ROUTER is off') log(`jev-router: ${config.reason}; keeping deterministic model assignment`)
    return result
  }
  const parts = result.parts.slice(0, MAX_QUESTIONS)
  const choices = parts.map((part) => modelsForPart(part, models, allowsModel))
  const asked = parts.flatMap((part, index) => choices[index].length > 1 ? [{ part, index }] : [])
  if (asked.length === 0) return result
  const state = stateFor(goalText, parts, models.filter((model) => choices.some((list) => list.includes(model))))
  const instructions = 'Choose the worker model from the pool criteria for this part. Prefer cheaper or free models for simple edits; use a stronger model for multi-file or complex work.'
  const questions = Object.fromEntries(asked.map(({ part, index }) => [`p${index}`, {
    type: 'choice',
    instructions: `${instructions} Part: ${trimmed(part.name) || `p${index}`}.`,
    criteria: Object.fromEntries(choices[index].map((model) => [`m${models.indexOf(model)}`, model])),
  }]))
  let payload
  try {
    const response = await fetchImpl(config.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, state, questions }),
      signal: AbortSignal.timeout(config.timeoutMs),
    })
    if (!response?.ok) {
      log(`jev-router: HTTP ${response?.status ?? 'error'}; keeping deterministic model assignment`)
      return result
    }
    payload = await response.json()
  } catch (error) {
    log(`jev-router: ${errorMessage(error)}; keeping deterministic model assignment`)
    return result
  }
  const answers = payload?.answers
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    log('jev-router: response has no answers object; keeping deterministic model assignment')
    return result
  }
  let applied = 0
  const routed = result.parts.map((part, index) => {
    if (!((choices[index]?.length ?? 0) > 1)) return part
    const model = chosenModel(answers[`p${index}`], models, choices[index])
    if (!model) return part
    applied += 1
    return withPartModel(part, model, models)
  })
  if (applied === 0) {
    log('jev-router: no valid model choice; keeping deterministic model assignment')
    return result
  }
  log(`jev-router: ${config.model} chose models for ${applied}/${asked.length} part(s)`)
  return { ...result, parts: routed }
}
