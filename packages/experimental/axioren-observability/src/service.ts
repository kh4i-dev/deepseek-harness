/**
 * AXIOREN Observability — host Cordis service.
 *
 * Observes canonical session events, derives telemetry spans from them, writes
 * them to a local SQLite store when configured, and serves them to the client
 * dashboard over the AXIOREN rpc channel. Does NOT insert into the canonical
 * journal; telemetry is derived-only and never authoritative over task state.
 */
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import Schema from '@deepseek-ai/schemastery'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { classifyEventType, spanKindOf } from './classifier.ts'
import { BridgeJournalPoller } from './bridge-journal.ts'
import type { BridgeJournalEvent } from './bridge-journal.ts'
import type { Config as PluginConfig, ResolvedConfig } from './config.ts'
import { resolveConfig } from './config.ts'
import { BoundedQueue } from './backpressure.ts'
import type { EventRow, SpanRow } from './records.ts'
import { AXIOREN_CHANNEL, AXIOREN_SPANS, spansRequestSchema } from './protocol.ts'
import type { SpansResponse } from './protocol.ts'
import type { AxiorenSpan, BridgeEventSpanData, SpanStatus } from './types.ts'
import { EventId, ExecutorId, GoalId, ModelId, ProviderId, RunId, SpanId, TaskId, TraceId } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    axiorenObservability: AxiorenService
  }
}

// ── Plugin-level Config ───────────────────────────────────────────────────────

/** Narrow a journal payload field to a plain object for metadata projection. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const ConfigSchema = Schema.object({
  enabled: Schema.boolean().default(false),
  storagePath: Schema.string().required(false),
  maxQueueSize: Schema.number().min(1).max(16_384).step(1).default(4096),
  dedupeFlushIntervalMs: Schema.number().min(100).max(10_000).step(1).default(1000),
  tokenCosts: Schema.dict(
    Schema.object({ prompt: Schema.number().min(0), completion: Schema.number().min(0) }),
  ).required(false),
})

/** Resolved plugin config merged from loader defaults and cordis overlay. */
export type ResolvedPluginConfig = ResolvedConfig

// ── Local SQLite storage ──────────────────────────────────────────────────────

class LocalStorage {
  private readonly db: DatabaseSync
  private readonly insertEventStmt: ReturnType<DatabaseSync['prepare']>
  private readonly insertSpanStmt: ReturnType<DatabaseSync['prepare']>
  private readonly countEventsStmt: ReturnType<DatabaseSync['prepare']>
  private readonly countSpansStmt: ReturnType<DatabaseSync['prepare']>
  private readonly spansSinceStmt: ReturnType<DatabaseSync['prepare']>

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA synchronous = NORMAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS axioren_events (
        event_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        timestamp REAL NOT NULL,
        turn INTEGER NOT NULL,
        step INTEGER NOT NULL,
        data_json TEXT NOT NULL
      )
    `)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS axioren_spans (
        span_id TEXT PRIMARY KEY,
        trace_id TEXT NOT NULL,
        parent_span_id TEXT,
        session_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        start_time REAL NOT NULL,
        end_time REAL,
        status TEXT NOT NULL,
        span_kind TEXT NOT NULL,
        service_name TEXT NOT NULL,
        data_json TEXT NOT NULL
      )
    `)
    this.insertEventStmt = this.db.prepare(`
      INSERT OR IGNORE INTO axioren_events
        (event_id, session_id, seq, event_type, timestamp, turn, step, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    this.insertSpanStmt = this.db.prepare(`
      INSERT OR REPLACE INTO axioren_spans
        (span_id, trace_id, parent_span_id, session_id, sequence, start_time, end_time, status, span_kind, service_name, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    this.countEventsStmt = this.db.prepare('SELECT COUNT(*) AS n FROM axioren_events')
    this.countSpansStmt = this.db.prepare('SELECT COUNT(*) AS n FROM axioren_spans')
    this.spansSinceStmt = this.db.prepare(`
      SELECT data_json FROM axioren_spans
      WHERE session_id = ? AND sequence > ?
      ORDER BY sequence ASC
    `)
  }

  writeEvent(row: EventRow): void {
    this.insertEventStmt.run(
      row.eventId, row.sessionId, row.seq, row.eventType,
      row.timestamp, row.turn, row.step, row.dataJson,
    )
  }

  writeSpan(row: SpanRow): void {
    this.insertSpanStmt.run(
      row.spanId, row.traceId, row.parentSpanId ?? null, row.sessionId, row.sequence,
      row.startTime, row.endTime ?? null, row.status, row.spanKind,
      row.serviceName, row.dataJson,
    )
  }

  /** Spans of one session past the cursor, in sequence order. */
  readSpans(sessionId: string, sinceSeq: number): AxiorenSpan[] {
    const rows = this.spansSinceStmt.all(sessionId, sinceSeq) as { data_json: string }[]
    return rows.map(row => JSON.parse(row.data_json) as AxiorenSpan)
  }

  countEvents(): number {
    return (this.countEventsStmt.get() as { n: number }).n
  }

  countSpans(): number {
    return (this.countSpansStmt.get() as { n: number }).n
  }

  shutdown(): void {
    this.db.close()
  }
}

// ── Collector ─────────────────────────────────────────────────────────────────

/** In-memory collector buffering derived spans between flushes. */
class Collector {
  private readonly queue: BoundedQueue<AxiorenSpan>
  private readonly dedupWindow = new Map<string, number>()
  private timer: NodeJS.Timeout | undefined

  constructor(
    config: ResolvedConfig,
    private readonly flush: (batch: readonly AxiorenSpan[]) => void,
  ) {
    this.queue = new BoundedQueue(config.maxQueueSize)
  }

  /** Start the periodic flush loop. */
  start(intervalMs: number): void {
    this.timer = setInterval(() => { this.flushNow() }, intervalMs)
    this.timer.unref()
  }

  /**
   * Buffer one derived span, dropping it when the backlog is full or a span
   * with the same (traceId, spanId) and sequence was already buffered.
   */
  emit(span: AxiorenSpan): void {
    const key = `${span.traceId}:${span.spanId}`
    if (this.dedupWindow.get(key) === span.sequence) return
    this.dedupWindow.set(key, span.sequence)
    this.queue.enqueue(span)
  }

  /** Drain buffered spans through the flush callback and clear the dedup window. */
  flushNow(): void {
    const batch = this.queue.drain()
    if (batch.length > 0) this.flush(batch)
    this.dedupWindow.clear()
  }

  /** Buffered spans past the cursor, not yet flushed. */
  peekSpans(sinceSeq: number): AxiorenSpan[] {
    return this.queue.snapshot().filter(span => span.sequence > sinceSeq)
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    this.queue.close()
    this.dedupWindow.clear()
  }
}

// ── Service Definition ────────────────────────────────────────────────────────

/**
 * Service exposed under `ctx.axiorenObservability`.
 * Derives telemetry from the canonical session journal; never authoritative
 * over task state.
 */
export default class AxiorenService extends Service {
  static Config = ConfigSchema

  private readonly collector: Collector
  private readonly observing: boolean
  private storage: LocalStorage | null = null
  /**
   * G3.3 hierarchical correlation: the span of the currently open turn per
   * `sessionId#turn`. Later events of that turn carry it as parentSpanId, so
   * Goal -> Turn -> Step/Tool nesting reflects real lifecycle, never a guessed
   * link: a tool event outside an observed turn keeps no parent (UNLINKED).
   */
  private readonly openTurnSpans = new Map<string, SpanId>()
  /** Bounded retention for memory-only mode (no storagePath): flushed spans stay queryable. */
  private readonly memorySpans: AxiorenSpan[] = []
  private readonly memorySpanCap = 4096

  constructor(ctx: Context, input: PluginConfig) {
    super(ctx, 'axiorenObservability')
    const config = resolveConfig(input)
    this.collector = new Collector(config, (batch) => { this.writeBatch(batch) })
    this.observing = config.enabled
    if (config.enabled) {
      if (config.storagePath !== undefined) this.storage = new LocalStorage(config.storagePath)
      this.collector.start(config.dedupeFlushIntervalMs)
      ctx.effect(() => ctx.on('session/event', (session, event) => { this.observe(session, event) }), 'axioren: session events')
      ctx.effect(() => ctx.on('axio:journal-event', (event: BridgeJournalEvent) => { this.observeBridgeEvent(event) }, { global: true }), 'axioren: bridge journal events')
      // Real-host delivery: the canonical journal is polled directly (derived
      // telemetry reading its source); the Cordis event stays for in-process
      // compositions and is idempotent with the poller via span dedupe.
      const journalHome = process.env.AXIO_HOME
      if (journalHome !== undefined) {
        const poller = new BridgeJournalPoller(join(journalHome, 'events.jsonl'), config.journalPollMs, (event) => { this.observeBridgeEvent(event) })
        poller.start()
        ctx.effect(() => () => poller.stop(), 'axioren: bridge journal poller')
      }
      ctx.effect(() => () => this.collector.flushNow(), 'axioren: flush pending spans')
      ctx.inject(['connection', 'webServer'], (scope) => {
        scope.connection.rpc.handle(AXIOREN_CHANNEL, async (method, payload, signal) => {
          if (method !== AXIOREN_SPANS) {
            return { ok: false, error: { code: 'axioren/method-not-found', message: `Unknown AXIOREN method: ${String(method)}`, details: {} } }
          }
          try {
            signal.throwIfAborted()
            const request = spansRequestSchema.parse(payload)
            return { ok: true, value: this.readSpans(request.sessionId, request.sinceSeq) }
          } catch (error: unknown) {
            if (signal.aborted) throw error
            return {
              ok: false,
              error: {
                code: 'axioren/request-failed',
                message: error instanceof Error ? error.message : 'AXIOREN request failed',
                details: {},
              },
            }
          }
        })
      })
    }
    ctx.effect(() => () => { this.shutdown() }, 'axioren: close storage')
  }

  /** Whether the collector currently observes session events. */
  get isActive(): boolean {
    return this.observing
  }

  private observe(session: Session, event: SessionEvent): void {
    const meta = classifyEventType(event)
    if (meta === null) return
    const traceId = TraceId(`${session.id}#${meta.data.turn}`)
    const turnKey = `${session.id}#${meta.data.turn}`
    // G3.3: the turn/start span becomes the parent of everything inside its
    // turn; the turn span itself has no parent, and turn/end closes the nest.
    const parentSpanId = meta.data.eventType === 'turn/start'
      ? undefined
      : this.openTurnSpans.get(turnKey)
    const spanId = SpanId(randomUUID())
    if (meta.data.eventType === 'turn/start') this.openTurnSpans.set(turnKey, spanId)
    if (meta.data.eventType === 'turn/end') this.openTurnSpans.delete(turnKey)
    this.collector.emit({
      traceId,
      spanId,
      eventId: EventId(randomUUID()),
      runId: RunId(randomUUID()),
      sequence: event.seq,
      timestamp: event.time,
      sessionId: session.id,
      status: meta.status,
      data: meta.data,
      ...(parentSpanId === undefined ? {} : { parentSpanId }),
    })
  }

  /**
   * P4 E02-A (master goal): map bridge dispatcher journal events to derived
   * spans using the G1 correlation IDs already present in the event payloads
   * (goalId, taskId, runId, sessionId). Only traceable event types produce
   * spans; every other bridge event type is ignored. No synthetic parent/child
   * relationships — the bridge journal already records the execution hierarchy.
   */
  private observeBridgeEvent(event: BridgeJournalEvent): void {
    if (!this.observing) return
    const traceId = TraceId(`${event.goalId ?? 'unknown'}#${event.taskId ?? 'none'}`)
    const spanId = SpanId(randomUUID())
    const seq = event.seq
    const timestamp = Date.now()
    const goalId = event.goalId !== undefined ? GoalId(event.goalId) : undefined
    const taskId = event.taskId !== undefined ? TaskId(event.taskId) : undefined
    const payload = event.payload ?? {}

    const runId = typeof payload.runId === 'string' ? RunId(payload.runId) : RunId(`bridge-${event.seq}`)
    const executorId = typeof payload.executor === 'string' ? ExecutorId(payload.executor) : undefined
    const modelId = typeof payload.model === 'string' ? ModelId(payload.model) : undefined
    const providerId = typeof payload.provider === 'string' ? ProviderId(payload.provider) : undefined
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : `bridge-${event.goalId ?? 'unknown'}`

    /** Build a span with only the fields the correlation actually carries. */
    const emitSpan = (status: SpanStatus, data: BridgeEventSpanData): void => {
      this.collector.emit({
        traceId,
        spanId,
        runId,
        ...(goalId !== undefined ? { goalId } : {}),
        ...(taskId !== undefined ? { taskId } : {}),
        ...(executorId !== undefined ? { executorId } : {}),
        ...(modelId !== undefined ? { modelId } : {}),
        ...(providerId !== undefined ? { providerId } : {}),
        sessionId,
        eventId: EventId(randomUUID()),
        sequence: seq,
        timestamp,
        status,
        data,
      })
    }

    switch (event.type) {
      // G1.4: worker lifecycle events from the canonical journal map to spans
      // keyed by the real worker identity (workerId/attemptId/pid), never a
      // fabricated one. Terminal `lost` is an error span; `exited` carries the
      // OS-observed exit code.
      case 'worker.spawn-requested':
      case 'worker.running':
      case 'worker.stopping':
      case 'worker.reconciliation-required': {
        const workerId = typeof payload.workerId === 'string' ? payload.workerId : 'unknown'
        emitSpan('ok', {
          eventType: event.type,
          fields: {
            workerId,
            attemptId: typeof payload.attemptId === 'string' ? payload.attemptId : 'unknown',
            ...(typeof payload.pid === 'number' ? { pid: payload.pid } : {}),
            ...(typeof payload.reason === 'string' ? { reason: payload.reason } : {}),
          },
        })
        break
      }
      case 'worker.exited': {
        const workerId = typeof payload.workerId === 'string' ? payload.workerId : 'unknown'
        emitSpan('ok', {
          eventType: 'worker.exited',
          fields: {
            workerId,
            ...(typeof payload.exitCode === 'number' ? { exitCode: payload.exitCode } : {}),
          },
        })
        break
      }
      case 'worker.lost': {
        const workerId = typeof payload.workerId === 'string' ? payload.workerId : 'unknown'
        emitSpan('error', {
          eventType: 'worker.lost',
          fields: {
            workerId,
            reason: typeof payload.reason === 'string' ? payload.reason : 'unknown',
          },
        })
        break
      }
      // G2 Phase D1.3: structured-stdio I/O faults become error spans carrying
      // only the journaled metadata (codes/counters/channel) — the journal never
      // holds raw pipe bytes, so neither does telemetry.
      case 'worker.frame.invalid':
      case 'worker.output.overflow':
      case 'worker.io.timeout':
      case 'worker.io.eof':
      case 'worker.protocol.error': {
        const workerId = typeof payload.workerId === 'string' ? payload.workerId : 'unknown'
        const detail = isRecord(payload.detail) ? payload.detail : {}
        const fields: Record<string, string | number> = { workerId }
        if (typeof payload.attemptId === 'string') fields.attemptId = payload.attemptId
        for (const key of ['code', 'reason', 'channel', 'sideEffect'] as const) {
          const value = detail[key]
          if (typeof value === 'string') fields[key] = value
        }
        for (const key of ['timeoutMs', 'maxBufferedFrames', 'droppedFrames', 'droppedBytes', 'retainedBytes'] as const) {
          const value = detail[key]
          if (typeof value === 'number') fields[key] = value
        }
        emitSpan('error', { eventType: event.type, fields })
        break
      }
      case 'axio.dispatcher.run': {
        emitSpan(payload.stoppedBy === 'final' ? 'ok' : 'error', {
          eventType: 'axio.dispatcher.run',
          ...(payload.usedTokens !== undefined ? { fields: { usedTokens: Number(payload.usedTokens) } } : {}),
        })
        break
      }
      case 'axio.task.verify': {
        emitSpan(payload.passed === true ? 'ok' : 'error', {
          eventType: 'axio.task.verify',
          ...(payload.source !== undefined ? { fields: { source: String(payload.source) } } : {}),
        })
        break
      }
      case 'axio.task.review': {
        const verdict = typeof payload.verdict === 'string' ? payload.verdict : 'unknown'
        emitSpan(verdict === 'approved' ? 'ok' : 'error', {
          eventType: 'axio.task.review',
          fields: { verdict, reviewer: typeof payload.reviewer === 'string' ? payload.reviewer : 'unknown' },
        })
        break
      }
      case 'axio.verdict.issued': {
        const verdict = typeof payload.verdict === 'string' ? payload.verdict : 'unknown'
        emitSpan(verdict === 'verified' ? 'ok' : 'error', {
          eventType: 'axio.verdict.issued',
          fields: { verdict },
        })
        break
      }
      case 'axio.task.loop.owner': {
        if (payload.open !== false) break
        const sessionIdFromClose = typeof payload.sessionId === 'string' ? payload.sessionId : `bridge-${event.goalId ?? 'unknown'}`
        this.collector.emit({
          traceId,
          spanId,
          runId: typeof payload.runId === 'string' ? RunId(payload.runId) : runId,
          ...(goalId !== undefined ? { goalId } : {}),
          ...(taskId !== undefined ? { taskId } : {}),
          sessionId: sessionIdFromClose,
          eventId: EventId(randomUUID()),
          sequence: seq,
          timestamp,
          status: payload.stoppedBy === 'final' ? 'ok' : 'error',
          data: {
            eventType: 'axio.task.loop.owner',
            fields: {
              owner: typeof payload.owner === 'string' ? payload.owner : 'unknown',
              stoppedBy: typeof payload.stoppedBy === 'string' ? payload.stoppedBy : 'unknown',
            },
          },
        })
        break
      }
    }
  }

  private writeBatch(batch: readonly AxiorenSpan[]): void {
    const storage = this.storage
    if (storage === null) {
      // Memory-only mode: without a durable store the flush would otherwise
      // discard every span and the rpc would only ever see the sub-second
      // queue window. Retain flushed spans in a bounded ring so the dashboard
      // reads a stable history; the cap keeps memory bounded like the queue.
      this.memorySpans.push(...batch)
      if (this.memorySpans.length > this.memorySpanCap) {
        this.memorySpans.splice(0, this.memorySpans.length - this.memorySpanCap)
      }
      return
    }
    for (const span of batch) {
      const data = span.data
      const eventType = 'eventType' in data ? data.eventType : 'unknown'
      const row: EventRow = {
        eventId: span.eventId,
        sessionId: span.sessionId,
        seq: span.sequence,
        eventType,
        timestamp: span.timestamp,
        turn: 'turn' in data ? data.turn : 0,
        step: 'step' in data ? data.step : 0,
        dataJson: JSON.stringify(data),
      }
      storage.writeEvent(row)
      const spanRow: SpanRow = {
        spanId: span.spanId,
        traceId: span.traceId,
        sessionId: span.sessionId,
        sequence: span.sequence,
        startTime: span.timestamp,
        ...(span.duration === undefined ? {} : { endTime: span.timestamp + span.duration }),
        status: span.status,
        spanKind: spanKindOf(eventType),
        serviceName: '@deepseek-ai/dsh-axioren-observability',
        // The full span is the durable artifact (ids + correlation round-trip);
        // the columns above are the queryable projection of it.
        dataJson: JSON.stringify(span),
      }
      storage.writeSpan(spanRow)
    }
  }

  private readSpans(sessionId: string, sinceSeq: number): SpansResponse {
    const stored = this.storage !== null
      ? this.storage.readSpans(sessionId, sinceSeq)
      : this.memorySpans.filter(span => span.sessionId === sessionId && span.sequence > sinceSeq)
    const spans = [...stored, ...this.collector.peekSpans(sinceSeq).filter(span => span.sessionId === sessionId)]
    const cursor = spans.reduce((max, span) => Math.max(max, span.sequence), sinceSeq)
    return { spans, cursor }
  }

  /** Flush pending spans and close the local store. */
  shutdown(): void {
    this.collector.flushNow()
    this.collector.stop()
    this.storage?.shutdown()
    this.storage = null
  }

  /**
   * Count events recorded in the local store.
   * @returns the event count, or `0` when no store is configured.
   */
  queryCountEvents(): number {
    return this.storage?.countEvents() ?? 0
  }

  /**
   * Count spans recorded in the local store.
   * @returns the span count, or `0` when no store is configured.
   */
  queryCountSpans(): number {
    return this.storage?.countSpans() ?? 0
  }

  /**
   * Read the stored spans of one session in sequence order.
   * @param sessionId - session whose spans are returned.
   * @returns the stored spans, empty when no store is configured.
   */
  querySpans(sessionId: string): AxiorenSpan[] {
    return [...this.readSpans(sessionId, -1).spans]
  }
}
