/**
 * Event-type classifier — maps canonical session events to derived span
 * descriptors. Only events with traceable turn/step identity produce spans;
 * every other canonical type returns null so the collector ignores it.
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionEventSpanData, SpanStatus } from './types.ts'

/** Span descriptor derived from one canonical session event. */
export interface SpanKindMeta {
  readonly kind: string
  readonly status: SpanStatus
  readonly data: SessionEventSpanData
}

interface KindRule {
  readonly kind: string
  readonly status: SpanStatus
}

const RULES: Readonly<Record<string, KindRule>> = {
  'turn/start': { kind: 'turn.begin', status: 'ok' },
  'turn/end': { kind: 'turn.end', status: 'ok' },
  'step/start': { kind: 'model.dispatch', status: 'ok' },
  'step/end': { kind: 'model.return', status: 'ok' },
  'tool/call': { kind: 'tool.call.begin', status: 'ok' },
  'tool/result': { kind: 'tool.call.end', status: 'ok' },
  'assistant/message': { kind: 'model.response', status: 'ok' },
  'assistant/attempt': { kind: 'model.attempt', status: 'aborted' },
  'llm/retry-started': { kind: 'model.retry.start', status: 'ok' },
  'llm/retry': { kind: 'model.retry.done', status: 'ok' },
}

/**
 * Derive the span kind name recorded for a canonical event type.
 * @param eventType - canonical session event type.
 * @returns the span kind name, or `'session.event'` for unrecognized types.
 */
export function spanKindOf(eventType: string): string {
  return RULES[eventType]?.kind ?? 'session.event'
}

function turnOf(data: object): number {
  return 'turn' in data && typeof data.turn === 'number' ? data.turn : 0
}

function stepOf(data: object): number {
  return 'step' in data && typeof data.step === 'number' ? data.step : 0
}

/**
 * Map one canonical session event to its derived span descriptor.
 * @param event - canonical session event.
 * @returns the span descriptor, or null when the event type carries no span.
 */
export function classifyEventType(event: SessionEvent): SpanKindMeta | null {
  const rule = RULES[event.type]
  if (rule === undefined) return null
  const status: SpanStatus =
    event.type === 'tool/result' && event.data.error !== undefined ? 'error' : rule.status
  const data: SessionEventSpanData = {
    eventType: event.type,
    turn: turnOf(event.data),
    step: stepOf(event.data),
  }
  return { kind: rule.kind, status, data }
}
