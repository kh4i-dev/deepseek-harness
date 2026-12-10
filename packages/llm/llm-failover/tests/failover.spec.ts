/** Model-route failover: chain advance, code gating, and loop composition. */
import { Context } from '@deepseek-ai/cordis'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { Agent, ModelSelection, RequestErrorAction } from '@deepseek-ai/dsh-agent'
import type { LlmFailure } from '@deepseek-ai/dsh-llm'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { describe, expect, it, onTestFinished } from 'vitest'
import * as failover from '../src/index.ts'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'

const failureOf = (code: string): LlmFailure => ({ code, message: `scripted ${code} failure` })
const selectionOf = (provider: string, model: string): ModelSelection => ({ provider, model })
const sessionId = brandString<SessionId>('failover-test')

/** Payload shape the agent loop passes to a request-error listener. */
interface RequestErrorPayload {
  agent: Agent
  turn: number
  step: number
  provider: string
  failure: LlmFailure
  retryPolicy: undefined
  signal: AbortSignal
}

type WaterfallListener = (
  payload: RequestErrorPayload,
  next: () => Promise<RequestErrorAction>,
) => Promise<RequestErrorAction>

/** One stub agent whose model selection is a test-owned cell. */
function stubAgent(initial: ModelSelection | undefined): { agent: Agent; selected: ModelSelection[] } {
  let current = initial
  const selected: ModelSelection[] = []
  const agent = {
    model: {
      current: (): ModelSelection | undefined => current === undefined ? undefined : { ...current },
      select: (selection: Readonly<ModelSelection>): void => {
        current = { ...selection }
        selected.push({ ...selection })
      },
    },
  }
  return { agent: agent as unknown as Agent, selected }
}

/** Minimal plugin context: `apply` touches only on, effect, and logger. */
function fakeCtx(): {
  listeners: Array<[string, unknown]>
  effects: Array<() => void | Promise<void>>
  warnings: unknown[][]
  on: (type: string, listener: unknown) => () => void
  effect: (setup: () => () => void | Promise<void>) => void
  logger: { warn: (message: string, ...values: unknown[]) => void }
} {
  const listeners: Array<[string, unknown]> = []
  const effects: Array<() => void | Promise<void>> = []
  const warnings: unknown[][] = []
  return {
    listeners,
    effects,
    warnings,
    on: (type: string, listener: unknown): (() => void) => {
      listeners.push([type, listener])
      return () => { const at = listeners.findIndex(entry => entry[1] === listener); if (at >= 0) listeners.splice(at, 1) }
    },
    effect: (setup: () => () => void | Promise<void>): void => {
      effects.push(setup())
    },
    logger: { warn: (message: string, ...values: unknown[]): void => { warnings.push([message, ...values]) } },
  }
}

/** Mount the plugin on a fake context and capture its waterfall listener. */
async function installCaptured(config: failover.Config): Promise<{
  listener: WaterfallListener
  teardown: () => Promise<void>
  warnings: unknown[][]
}> {
  const ctx = fakeCtx()
  await failover.apply(ctx as never, config)
  const entry = ctx.listeners.find(([type]) => type === 'agent/request-error')
  if (entry === undefined) throw new Error('failover listener was not registered')
  return {
    listener: entry[1] as WaterfallListener,
    warnings: ctx.warnings,
    teardown: async (): Promise<void> => {
      for (const teardownEffect of ctx.effects) await teardownEffect()
    },
  }
}

const payloadOf = (agent: Agent, failure: LlmFailure): RequestErrorPayload => ({
  agent,
  turn: 1,
  step: 1,
  provider: 'mock',
  failure,
  retryPolicy: undefined,
  signal: new AbortController().signal,
})

describe('llm-failover config', () => {
  it('rejects duplicate failing routes loudly', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await expect(async () => await ctx.plugin(failover, {
      routes: [
        { from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] },
        { from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'c')] },
      ],
      codes: ['SERVER'],
    })).rejects.toThrow('duplicate failover route "mock/a"')
  })

  it('rejects an empty fallback chain loudly', async () => {
    const ctx = fakeCtx()
    await expect(failover.apply(ctx as never, {
      routes: [{ from: selectionOf('mock', 'a'), to: [] }],
      codes: ['SERVER'],
    })).rejects.toThrow('must list at least one fallback')
  })

  it('rejects an empty failure-code list loudly', async () => {
    const ctx = fakeCtx()
    await expect(failover.apply(ctx as never, {
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: [],
    })).rejects.toThrow('at least one failure code')
  })
})

describe('llm-failover waterfall listener', () => {
  it('records the first fallback and retries the failed request on it', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b'), selectionOf('mock', 'c')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toEqual({ kind: 'retry', selection: selectionOf('mock', 'b') })
    expect(selected).toEqual([selectionOf('mock', 'b')])
  })

  it('advances an in-flight chain to its next entry', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b'), selectionOf('mock', 'c')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'b'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toEqual({ kind: 'retry', selection: selectionOf('mock', 'c') })
    expect(selected).toEqual([selectionOf('mock', 'c')])
  })

  it('declines when the chain is exhausted', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'b'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })

  it('declines a route outside every chain', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'other'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })

  it('declines a failure code outside the configured set', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(payloadOf(agent, failureOf('INVALID_API_KEY')), async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })

  it('defers to a downstream retry decision unchanged', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => ({ kind: 'retry' as const }))
    expect(decision).toEqual({ kind: 'retry' })
    expect(selected).toEqual([])
  })

  it('R5 negative (failover outermost): settle trước không đổi kết quả — failover vẫn chọn route + retry-in-turn', async () => {
    // Khi failover là outermost: nó settleDownstream TRƯỚC → không có retry
    // innermost → failover được quyền quyết route ngay, trả retry-in-turn
    // (hợp đồng R4b). Test chốt contract để mọi thứ tự mount khác không âm
    // thầm đổi kết quả recovery.
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toEqual({ kind: 'retry', selection: selectionOf('mock', 'b') })
    expect(selected).toEqual([selectionOf('mock', 'b')])
  })

  it('reports a thrown downstream recovery and declines', async () => {
    const { listener, warnings } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(
      payloadOf(agent, failureOf('SERVER')),
      async () => { throw new Error('downstream exploded') },
    )
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
    expect(warnings.length).toBeGreaterThan(0)
  })

  it('declines when the agent names no route at all', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(undefined)
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })

  it('stops a stale callback after disposal', async () => {
    const { listener, teardown } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    await teardown()
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const decision = await listener(payloadOf(agent, failureOf('SERVER')), async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })

  it('declines when the failed step was cancelled', async () => {
    const { listener } = await installCaptured({
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b')] }],
      codes: ['SERVER'],
    })
    const { agent, selected } = stubAgent(selectionOf('mock', 'a'))
    const signal = new AbortController().signal
    const payload: RequestErrorPayload = { ...payloadOf(agent, failureOf('SERVER')), signal }
    Object.defineProperty(signal, 'aborted', { value: true })
    const decision = await listener(payload, async () => undefined)
    expect(decision).toBeUndefined()
    expect(selected).toEqual([])
  })
})

describe('llm-failover on the agent loop', () => {
  it('recovers the failed request on the fallback inside the same turn and keeps the selection durable', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await mountAgentLoopTestDependencies(ctx)
    await ctx.plugin(AgentLoop, { agents: [] })
    // Route a fails with an eligible code; failover records b as the durable
    // selection and retries the same request, which succeeds on b. The turn
    // completes on the fallback without a failed turn.
    const adapter = new MockAdapter([
      [{ type: 'finish', reason: { kind: 'error', failure: failureOf('SERVER') } }],
      textResponse('recovered on fallback'),
    ])
    ctx.llm.registerAdapter(['mock'], adapter)
    const agent = await ctx.agentLoop.create(sessionId, { provider: 'mock', model: 'a' })
    await ctx.plugin(failover, {
      routes: [{ from: selectionOf('mock', 'a'), to: [selectionOf('mock', 'b'), selectionOf('mock', 'c')] }],
      codes: ['SERVER'],
    })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'first attempt' }], source: { kind: 'user' } }))
    await waitForSelection(ctx, agent, { lastUsed: selectionOf('mock', 'b'), pending: null })
    const ends = agent.session.snapshotEvents().filter(e => e.type === 'turn/end')
    const end = ends.at(-1)
    expect(end?.type === 'turn/end' && end.data.reason.kind).toBe('completed')
  }, 30_000)
})

/**
 * Poll the durable selection until it matches, or fail the test on timeout.
 * @param ctx - test context hosting the projections service.
 * @param agent - the driving agent.
 * @param expected - selection state the turn must reach.
 */
async function waitForSelection(
  ctx: Context,
  agent: { session: Parameters<Context['sessionProjections']['stateOf']>[0] },
  expected: { lastUsed: ModelSelection; pending: ModelSelection | null },
): Promise<void> {
  let selection: unknown = null
  for (let waited = 0; waited < 20_000; waited += 50) {
    selection = ctx.sessionProjections.stateOf(agent.session, 'modelSelection')
    const state = selection as { lastUsed: ModelSelection | null; pending: ModelSelection | null }
    if (state.lastUsed !== null && sameSelection(state.lastUsed, expected.lastUsed)
      && sameNullable(state.pending, expected.pending)) return
    await new Promise((resolve) => { setTimeout(resolve, 50) })
  }
  throw new Error(`selection never reached ${JSON.stringify(expected)}: ${JSON.stringify(selection)}`)
}

/** Compare two selections by provider and model. */
function sameSelection(left: ModelSelection, right: ModelSelection): boolean {
  return left.provider === right.provider && left.model === right.model
}

/** Compare nullable selections by provider and model. */
function sameNullable(left: ModelSelection | null, right: ModelSelection | null): boolean {
  return left === null ? right === null : right !== null && sameSelection(left, right)
}
