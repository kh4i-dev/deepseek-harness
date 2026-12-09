/**
 * Model-route failover on the agent loop's request-recovery extension point.
 * A failed model request whose failure code is configured as failover-eligible
 * and whose downstream recovery (for example `dsh-llm-retry`) declines records
 * the configured next route as the Session's durable model selection and
 * retries the failed request in the same turn, so the loop continues on the
 * fallback with the model-switch notice the selection projection already
 * provides. The recorded selection also survives crashes and resume.
 *
 * @module @deepseek-ai/dsh-llm-failover
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent, ModelSelection, RequestErrorAction } from '@deepseek-ai/dsh-agent'
import type { LlmFailure } from '@deepseek-ai/dsh-llm'

export const name = 'llm-failover'
export const inject: string[] = []

/** One failing route and the ordered fallback routes it advances through. */
export interface FailoverRoute {
  /** Route that fails over; provider and model are matched exactly. */
  readonly from: ModelSelection
  /** Ordered fallback routes; the chain ends after the last entry. */
  readonly to: readonly ModelSelection[]
}

/**
 * Failover policy: which routes may fail over and which failure codes admit it.
 * Routes and codes are deployment choices, so both are required configuration.
 */
export interface Config {
  /** Failing routes, each with its ordered fallback chain. */
  readonly routes: readonly FailoverRoute[]
  /** Failure codes that may switch the route; codes outside the set fail the turn unchanged. */
  readonly codes: readonly string[]
}

export const Config = z.object({
  routes: z.array(z.object({
    from: z.object({
      provider: z.string().min(1),
      model: z.string().min(1),
    }),
    to: z.array(z.object({
      provider: z.string().min(1),
      model: z.string().min(1),
    })),
  })),
  codes: z.array(z.string().min(1)),
}) as unknown as z<Config>

function validateConfig(config: Config): void {
  if (config.codes.length === 0) throw new Error('llm-failover: codes must list at least one failure code')
  const seen = new Set<string>()
  for (const route of config.routes) {
    const key = `${route.from.provider}/${route.from.model}`
    if (seen.has(key)) throw new Error(`llm-failover: duplicate failover route "${key}"`)
    seen.add(key)
    if (route.to.length === 0) throw new Error(`llm-failover: fallback chain for "${key}" must list at least one fallback`)
  }
}

/** Compare two selections by provider and model, ignoring reasoning effort. */
function sameRoute(left: ModelSelection, right: ModelSelection): boolean {
  return left.provider === right.provider && left.model === right.model
}

/**
 * Resolve the next route after `current` fails: the chain entry that follows
 * `current` (the failing route or an already-selected fallback), or nothing
 * when `current` belongs to no chain or ends one.
 * @param routes - configured failover chains.
 * @param current - selection the failed request used.
 * @returns the next fallback selection, or undefined when the chain is absent or exhausted.
 */
function nextRoute(
  routes: Config['routes'],
  current: ModelSelection,
): ModelSelection | undefined {
  for (const route of routes) {
    const chain = [route.from, ...route.to]
    const index = chain.findIndex(entry => sameRoute(entry, current))
    if (index < 0) continue
    return chain[index + 1]
  }
  return undefined
}

/** Result of a downstream recovery listener: a decision or a thrown error. */
type DownstreamOutcome =
  | { readonly type: 'decision'; readonly decision: RequestErrorAction }
  | { readonly type: 'error'; readonly error: unknown }

async function settleDownstream(
  next: () => Promise<RequestErrorAction>,
): Promise<DownstreamOutcome> {
  try {
    return { type: 'decision', decision: await next() }
  } catch (error: unknown) {
    return { type: 'error', error }
  }
}

/**
 * Install model-route failover on the request-error waterfall. Mount this
 * plugin after `dsh-llm-retry` in the composition: the listener defers to any
 * downstream `retry` decision, so bounded transient retries keep the original
 * route and only a declined or exhausted recovery advances the chain. The
 * failed step itself is frozen at its prepared route, so the switch takes
 * effect on the next step rather than by retrying the frozen request.
 * @param ctx - plugin context owning the waterfall listener.
 * @param config - validated failover routes and eligible failure codes.
 * @returns when the listener is installed.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  validateConfig(config)
  const codes = new Set(config.codes)
  const lifetime = new AbortController()

  async function recover(
    { agent, failure, signal }: { agent: Agent; failure: LlmFailure; signal: AbortSignal },
    next: () => Promise<RequestErrorAction>,
  ): Promise<RequestErrorAction> {
    const downstream = await settleDownstream(next)
    if (lifetime.signal.aborted || signal.aborted) return undefined
    if (downstream.type === 'error') {
      ctx.logger.warn('llm-failover: downstream recovery failed: %o', downstream.error)
      return undefined
    }
    if (downstream.decision?.kind === 'retry') return downstream.decision
    if (!codes.has(failure.code)) return undefined
    const current = agent.model.current()
    if (current === undefined) return undefined
    const target = nextRoute(config.routes, current)
    if (target === undefined || sameRoute(target, current)) return undefined
    agent.model.select({ provider: target.provider, model: target.model })
    // Retry the failed request on the recorded fallback route inside the same
    // turn: the action carries the new selection because the step's captured
    // selection is fixed until the loop re-prepares. The durable selection
    // also survives crashes and resume.
    return { kind: 'retry', selection: { provider: target.provider, model: target.model } }
  }

  const disposeListener = ctx.on('agent/request-error', (
    payload,
    next: () => Promise<RequestErrorAction>,
  ) => {
    // A waterfall may have captured this callback before its registration was
    // removed; cancellation must stop a stale callback from switching routes.
    if (lifetime.signal.aborted) return Promise.resolve<RequestErrorAction>(undefined)
    return recover(
      { agent: payload.agent, failure: payload.failure, signal: payload.signal },
      next,
    )
  })

  ctx.effect(() => async () => {
    disposeListener()
    lifetime.abort(new Error('llm-failover plugin disposed'))
  }, 'llm-failover: release the request-error listener')
}
