import type { Branded } from '@deepseek-ai/dsh-brand'

/** One unique event row captured from the canonical session journal. */
export interface EventRow {
  eventId: Branded<'EventId'>
  sessionId: string
  seq: number
  eventType: string
  timestamp: number
  turn: number
  step: number
  dataJson: string
}

/** One span row written to local SQLite. */
export interface SpanRow {
  spanId: Branded<'SpanId'>
  traceId: Branded<'TraceId'>
  parentSpanId?: Branded<'SpanId'>
  sessionId: string
  sequence: number
  startTime: number
  endTime?: number
  status: 'ok' | 'error' | 'aborted'
  spanKind: string
  serviceName: string
  dataJson: string
}

/** Schema version applied to the local analytics database. */
export const SCHEMA_VERSION = 1
