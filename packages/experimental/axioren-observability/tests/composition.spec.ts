/**
 * REAL Loader composition for the AXIOREN observability plugin: the plugin row
 * boots from a test-only cordis.yml through the real Loader (no hand-built
 * ctx.plugin), observes REAL canonical session events through the production
 * dispatch path, and produces DURABLE output — rows in the configured SQLite
 * store. Only the session object and the emitted envelopes are fixtures
 * (deterministic inputs); the collector, flush loop, and storage are the
 * production code paths.
 */

import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import AxiorenService from '../src/index.ts'
import { requireService } from './require-service.ts'

const PLUGIN = '@deepseek-ai/dsh-axioren-observability'
const FLUSH_MS = 100

/** A minimal real-shaped session stand-in: the listener reads only `id`.
 * Session carries #private state, so no structurally complete stand-in can be
 * constructed — the same single-point cast the session-controller host specs
 * use for their cold fixtures. */
const session = { id: 'axioren-composition-session' } as unknown as Session

const realEvent = (seq: number, type: 'turn/start' | 'tool/call' | 'turn/end' | 'user/message', data: Record<string, unknown>) => ({
  type,
  seq,
  time: Date.now(),
  data,
} as SessionEvent)

describe('AXIOREN observability — real Loader composition', () => {
  const roots: string[] = []

  afterAll(async () => {
    for (const root of roots) await rm(root, { recursive: true, force: true })
  })

  async function boot(config: { enabled: boolean; dedupeFlushIntervalMs?: number; storage?: boolean }) {
    const root = await mkdtemp(join(tmpdir(), 'axioren-composition-'))
    roots.push(root)
    const storagePath = join(root, 'axioren-telemetry.db')
    const storageLines = config.storage === false
      ? []
      : [`    storagePath: ${JSON.stringify(storagePath)}`]
    await writeFile(join(root, 'cordis.yml'), [
      `- name: 'cordis:${PLUGIN}'`,
      '  config:',
      `    enabled: ${config.enabled}`,
      ...storageLines,
      `    dedupeFlushIntervalMs: ${config.dedupeFlushIntervalMs ?? FLUSH_MS}`,
    ].join('\n') + '\n')

    const ctx = new Context()
    ctx.baseUrl = pathToFileURL(root).href + '/'
    await ctx.plugin(Loader)
    ctx.loader.builtins.include = Include
    // The builtin key is the bare specifier; the config row's `cordis:` prefix
    // is the Loader's own namespace and is stripped before resolution.
    ctx.loader.builtins[PLUGIN] = AxiorenService
    await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(join(root, 'cordis.yml')).href } })
    await ctx.loader.await()
    for (const entry of ctx.loader.entries()) await entry.fiber?.await()
    const teardown = async () => {
      for (const entry of ctx.loader.entries()) await entry.fiber?.dispose()
    }
    return { ctx, root, storagePath, teardown }
  }

  it('the plugin row activates the service and derived spans reach the SQLite store', async () => {
    const { ctx, root, storagePath, teardown } = await boot({ enabled: true })
    // The property proxy is topology-sensitive; the global store read is the
    // strict access (packages/AGENTS.md — optional services use ctx.get).
    const service = requireService(ctx)
    expect(service).toBeInstanceOf(AxiorenService)
    expect(service.isActive).toBe(true)

    // Real dispatch path: the same ctx.emit the Session class uses to publish
    // canonical events. The classifier maps these to derived spans.
    ctx.emit('session/event', session, realEvent(1, 'turn/start', { turn: 1 }))
    ctx.emit('session/event', session, realEvent(2, 'tool/call', { turn: 1, step: 1 }))

    // The flush loop drains on the configured interval; give it two cadences.
    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 3))
    expect(service.queryCountSpans()).toBe(2)
    expect(service.queryCountEvents()).toBe(2)
    expect(existsSync(storagePath)).toBe(true)

    // Unknown event types are ignored, not fabricated.
    ctx.emit('session/event', session, realEvent(3, 'user/message', { content: [] }))
    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 2))
    expect(service.queryCountSpans()).toBe(2)

    // Teardown runs the service's own shutdown: flush pending, close storage.
    await teardown()
    expect(existsSync(root)).toBe(true)
  }, 30_000)

  it('enabled: false leaves the journal untouched and no store behind', async () => {
    const { ctx, storagePath, teardown } = await boot({ enabled: false, dedupeFlushIntervalMs: FLUSH_MS })
    const service = requireService(ctx)
    expect(service).toBeInstanceOf(AxiorenService)
    expect(service.isActive).toBe(false)
    ctx.emit('session/event', session, realEvent(1, 'turn/start', { turn: 1 }))
    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 2))
    expect(service.queryCountSpans()).toBe(0)
    expect(existsSync(storagePath)).toBe(false)
    await teardown()
  }, 30_000)

  it('spans nest under their turn and stored payloads never carry message content', async () => {
    const { ctx, storagePath, teardown } = await boot({ enabled: true })
    const service = requireService(ctx)
    expect(service).toBeInstanceOf(AxiorenService)
    // A turn whose tool call carries sensitive-looking payload text: the span
    // data is structural (event type + turn/step), never the message body.
    const sensitive = 'SECRET-PROMPT-CONTENT-that-must-not-be-stored'
    ctx.emit('session/event', session, realEvent(1, 'turn/start', { turn: 1 }))
    ctx.emit('session/event', session, realEvent(2, 'tool/call', { turn: 1, step: 1, message: { content: sensitive } }))
    ctx.emit('session/event', session, realEvent(3, 'turn/end', { turn: 1, reason: 'stop' }))
    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 3))
    const spans = service.querySpans(session.id) as Array<{
      status: string
      traceId: string
      parentSpanId?: string
      spanId: string
      data: { eventType: string }
    }>
    expect(spans).toHaveLength(3)
    const turn = spans.find(span => span.data.eventType === 'turn/start')
    const tool = spans.find(span => span.data.eventType === 'tool/call')
    // G3.3 hierarchical correlation: real lifecycle nesting, not a guess —
    // the turn span is the parent, the turn itself has no parent.
    expect(turn?.parentSpanId).toBeUndefined()
    expect(tool?.parentSpanId).toBe(turn?.spanId)
    expect(spans.every(span => span.traceId === `${session.id}#1`)).toBe(true)
    // Redaction holds by construction AND in the durable bytes: the raw
    // database file carries no trace of the sensitive payload.
    const rawDb = readFileSync(storagePath, 'utf8')
    expect(rawDb).not.toContain(sensitive)
    for (const span of spans) {
      expect(Object.keys(span.data).sort()).toEqual(['eventType', 'step', 'turn'])
    }
    await teardown()
  }, 30_000)

  // P4 E02-A: bridge dispatcher journal events broadcast through the Cordis
  // event system (`axio:journal-event`) map to derived spans with the G1
  // correlation ids the journal already carries — no synthetic relationships.
  it('bridge journal events map to spans with real correlation ids', async () => {
    const { ctx, storagePath, teardown } = await boot({ enabled: true })
    const service = requireService(ctx)
    expect(service.isActive).toBe(true)

    ctx.emit('axio:journal-event', {
      seq: 401, type: 'axio.dispatcher.run', goalId: 'axio-goal-1', taskId: 'axio-goal-1-t1',
      payload: { runId: 'run-77', executor: 'dsh', model: 'glm-5.3-flash', provider: 'nvidia-nim', sessionId: 'session-live-1', usedTokens: 1199, stoppedBy: 'final' },
    })
    ctx.emit('axio:journal-event', {
      seq: 402, type: 'axio.task.verify', goalId: 'axio-goal-1', taskId: 'axio-goal-1-t1',
      payload: { runId: 'run-77', executor: 'dsh', sessionId: 'session-live-1', passed: true, source: 'self-check' },
    })
    ctx.emit('axio:journal-event', {
      seq: 403, type: 'axio.verdict.issued', goalId: 'axio-goal-1',
      payload: { verdict: 'verified' },
    })
    // A non-traceable bridge event type must not produce a span.
    ctx.emit('axio:journal-event', { seq: 404, type: 'axio.task.planned', goalId: 'axio-goal-1', payload: {} })

    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 3))
    expect(service.queryCountSpans()).toBe(3)
    const spans = service.querySpans('session-live-1') as Array<{ goalId?: string; runId?: string; sessionId: string; status: string }>
    expect(spans.length).toBe(2)
    // Correlation carries the real journal ids, never fabricated ones.
    expect(spans[0]?.goalId).toBe('axio-goal-1')
    expect(spans[0]?.runId).toBe('run-77')
    expect(spans[0]?.sessionId).toBe('session-live-1')
    expect(spans[0]?.status).toBe('ok')
    expect(spans[1]?.status).toBe('ok')
    // The verdict span keys by the goal fallback session id (no sessionId in payload).
    const verdictSpans = service.querySpans('bridge-axio-goal-1') as Array<{ status: string }>
    expect(verdictSpans.length).toBe(1)
    expect(verdictSpans[0]?.status).toBe('ok')
    expect(existsSync(storagePath)).toBe(true)
    await teardown()
  }, 30_000)

  // G1.4 E2E: canonical worker lifecycle events (worker.* in the journal
  // envelope written by the single journal owner) map to spans keyed by the
  // real worker identity; `lost` is an error span, `exited` carries exitCode.
  it('worker.* journal events map to worker spans with real worker identity', async () => {
    const { ctx, teardown } = await boot({ enabled: true })
    const service = requireService(ctx)
    expect(service.isActive).toBe(true)

    const base = { goalId: 'axio-goal-w', taskId: 'axio-goal-w-t1', payload: { workerId: 'w-42', attemptId: 'att-1', hostInstanceId: 'host-a', leaseGeneration: 1 } }
    ctx.emit('axio:journal-event', { seq: 601, type: 'worker.spawn-requested', ...base, payload: { ...base.payload, pid: 4242, reason: 'spawn-intent' } })
    ctx.emit('axio:journal-event', { seq: 602, type: 'worker.running', ...base, payload: { ...base.payload, pid: 4242 } })
    ctx.emit('axio:journal-event', { seq: 603, type: 'worker.exited', ...base, payload: { ...base.payload, pid: 4242, exitCode: 1 } })
    ctx.emit('axio:journal-event', { seq: 604, type: 'worker.lost', goalId: 'axio-goal-w', payload: { workerId: 'w-43', attemptId: 'att-9', hostInstanceId: 'host-a', leaseGeneration: 2, reason: 'spawn-failed' } })

    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 3))
    expect(service.queryCountSpans()).toBe(4)
    const spans = service.querySpans('bridge-axio-goal-w') as Array<{ status: string; data: { eventType: string; fields?: Record<string, unknown> } }>
    expect(spans).toHaveLength(4)
    const byType = new Map(spans.map(span => [span.data.eventType, span]))
    expect(byType.get('worker.spawn-requested')?.data.fields?.workerId).toBe('w-42')
    expect(byType.get('worker.spawn-requested')?.data.fields?.pid).toBe(4242)
    expect(byType.get('worker.running')?.status).toBe('ok')
    expect(byType.get('worker.exited')?.data.fields?.exitCode).toBe(1)
    expect(byType.get('worker.lost')?.status).toBe('error')
    expect(byType.get('worker.lost')?.data.fields?.reason).toBe('spawn-failed')
    await teardown()
  }, 30_000)

  // G2 Phase D1.3: structured-stdio I/O fault events map to error spans that
  // carry only the journaled metadata (codes/counters/channel) — the canonical
  // journal never holds raw pipe bytes, so telemetry exposes none either.
  it('worker I/O fault events map to error spans with metadata only', async () => {
    const { ctx, teardown } = await boot({ enabled: true })
    const service = requireService(ctx)
    expect(service.isActive).toBe(true)

    const base = { goalId: 'axio-goal-io', taskId: 'axio-goal-io-t1', payload: { workerId: 'w-77', attemptId: 'att-7', hostInstanceId: 'host-a', leaseGeneration: 1 } }
    ctx.emit('axio:journal-event', { seq: 701, type: 'worker.frame.invalid', ...base, payload: { ...base.payload, detail: { code: 'STDIO_FRAME_INVALID', reason: 'stdout line is not valid JSON' } } })
    ctx.emit('axio:journal-event', { seq: 702, type: 'worker.output.overflow', ...base, payload: { ...base.payload, detail: { channel: 'stdout', droppedFrames: 12, droppedBytes: 704 } } })
    ctx.emit('axio:journal-event', { seq: 703, type: 'worker.io.timeout', ...base, payload: { ...base.payload, detail: { sideEffect: 'unknown', timeoutMs: 400 } } })
    ctx.emit('axio:journal-event', { seq: 704, type: 'worker.io.eof', ...base, payload: { ...base.payload, detail: { channel: 'stderr' } } })

    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 3))
    const spans = service.querySpans('bridge-axio-goal-io') as Array<{ status: string; data: { eventType: string; fields?: Record<string, unknown> } }>
    expect(spans).toHaveLength(4)
    const byType = new Map(spans.map(span => [span.data.eventType, span]))
    const invalid = byType.get('worker.frame.invalid')
    expect(invalid?.status).toBe('error')
    expect(invalid?.data.fields?.workerId).toBe('w-77')
    expect(invalid?.data.fields?.code).toBe('STDIO_FRAME_INVALID')
    expect(byType.get('worker.output.overflow')?.data.fields?.droppedFrames).toBe(12)
    expect(byType.get('worker.output.overflow')?.data.fields?.droppedBytes).toBe(704)
    expect(byType.get('worker.io.timeout')?.data.fields?.sideEffect).toBe('unknown')
    expect(byType.get('worker.io.timeout')?.data.fields?.timeoutMs).toBe(400)
    expect(byType.get('worker.io.eof')?.data.fields?.channel).toBe('stderr')
    // No raw payload key ever reaches a span.
    const serialized = JSON.stringify(spans)
    expect(serialized).not.toContain('payload')
    expect(serialized).not.toContain('not valid JSON: raw')
    await teardown()
  }, 30_000)

  // P4 E02-A memory mode: with no storagePath the collector's periodic flush
  // must NOT discard spans — the rpc reads the retained history, which is what
  // the live harness (memory-only) dashboard depends on.
  it('memory mode retains flushed spans for the rpc', async () => {
    const { ctx, storagePath, teardown } = await boot({ enabled: true, storage: false })
    const service = requireService(ctx)
    expect(service.isActive).toBe(true)
    expect(existsSync(storagePath)).toBe(false)

    ctx.emit('axio:journal-event', {
      seq: 501, type: 'axio.dispatcher.run', goalId: 'axio-goal-2', taskId: 'axio-goal-2-t1',
      payload: { runId: 'run-88', executor: 'dsh', sessionId: 'session-live-2', usedTokens: 900, stoppedBy: 'final' },
    })
    // Wait past several flush cadences: the span must survive the flush.
    await new Promise(resolve => setTimeout(resolve, FLUSH_MS * 5))
    const spans = service.querySpans('session-live-2') as Array<{ runId?: string; status: string }>
    expect(spans.length, 'flushed spans must stay queryable in memory mode').toBe(1)
    expect(spans[0]?.runId).toBe('run-88')
    await teardown()
  }, 30_000)
})
