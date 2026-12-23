// model-quota.js — which provider refusals mean "this model has no quota", how far each one reaches,
// and for how long the bridge prefers another model.

const MINUTE_MS = 60_000
const DEFAULT_COOLDOWN_MS = 30 * MINUTE_MS
const RATE_LIMIT_COOLDOWN_MS = MINUTE_MS
/** A weekly or monthly reset can be days away, but a plan can be renewed sooner, so the model is tried again. */
const MAX_COOLDOWN_MS = 6 * 60 * MINUTE_MS

/**
 * How far a refusal reaches: every model of the provider, its free models, or the one model.
 * The codes are OpenCode's session error types. Other failures (sign-in, network, invalid request)
 * are absent because another model or a later time does not fix them.
 */
const REFUSAL_SCOPES = new Map([
  // Paid Go models draw on one allowance.
  ['provider.go-limit', 'provider'],
  ['provider.go-access', 'provider'],
  ['provider.quota', 'provider'],
  ['provider.budget-limit', 'provider'],
  ['provider.chatgpt-limit', 'provider'],
  ['provider.chatgpt-workspace-limit', 'provider'],
  // The free tier turns the workspace away until it uses a Go model.
  ['provider.go-active', 'free'],
  // Some free models have a limit of their own, so the others stay available.
  ['provider.free-limit', 'model'],
  ['provider.model-budget-limit', 'model'],
  ['provider.rate-limit', 'model'],
])

/**
 * Whether an error code says the model refused the run for lack of quota.
 * @param {unknown} code
 * @returns {boolean}
 */
export function isQuotaRefusal(code) {
  return REFUSAL_SCOPES.has(code)
}

const providerOf = (model) => model.includes('/') ? model.slice(0, model.indexOf('/')) : null
const isFreeModel = (model) => model.endsWith('-free')

function scopeKey(agentId, model, scope) {
  const provider = providerOf(model)
  if (provider && scope === 'provider') return `${agentId}:${provider}/*`
  if (provider && scope === 'free' && isFreeModel(model)) return `${agentId}:${provider}/*-free`
  return `${agentId}:${model}`
}

/**
 * The cooldown that a refusal starts.
 * @param {{ agentId: string, model: string, code?: string | null, retryAt?: number | null, now?: number }} refusal
 *   `retryAt` is when the provider said to ask again (epoch ms).
 * @returns {{ key: string, until: string }}
 */
export function cooldownFor({ agentId, model, code = null, retryAt = null, now = Date.now() }) {
  const wait = Number.isFinite(retryAt) && retryAt > now
    ? retryAt - now
    : code === 'provider.rate-limit' ? RATE_LIMIT_COOLDOWN_MS : DEFAULT_COOLDOWN_MS
  return {
    key: scopeKey(agentId, model, REFUSAL_SCOPES.get(code) ?? 'model'),
    until: new Date(now + Math.min(wait, MAX_COOLDOWN_MS)).toISOString(),
  }
}

/**
 * Cooldowns that have not ended, in the form the UI shows.
 * @param {Record<string, { until: string, code?: string | null }> | null | undefined} cooldowns Entries by key, as kept in the store.
 * @param {number} [now]
 * @returns {Array<{ agent: string, models: string, until: string, code: string | null }>} `models` is one model id, `provider/*` or `provider/*-free`.
 */
export function openCooldowns(cooldowns, now = Date.now()) {
  return Object.entries(cooldowns ?? {})
    .filter(([, entry]) => Date.parse(entry.until) > now)
    .map(([key, entry]) => {
      const split = key.indexOf(':')
      return { agent: key.slice(0, split), models: key.slice(split + 1), until: entry.until, code: entry.code ?? null }
    })
}

/**
 * Whether a model, or a group it belongs to, is cooling down.
 * @param {Record<string, { until: string }> | null | undefined} cooldowns Entries by key, as kept in the store.
 * @param {string} agentId
 * @param {unknown} model
 * @param {number} [now]
 * @returns {boolean}
 */
export function isCoolingDown(cooldowns, agentId, model, now = Date.now()) {
  if (typeof model !== 'string' || !model) return false
  return ['provider', 'free', 'model'].some((scope) => Date.parse(cooldowns?.[scopeKey(agentId, model, scope)]?.until) > now)
}
