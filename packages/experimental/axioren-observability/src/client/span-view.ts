import type { AxiorenSpan } from '../types.ts'

/**
 * Display name for the canonical event a span derives from.
 * @param span - derived span.
 * @returns the canonical event type, or a fallback label for other payloads.
 */
export function eventTypeOf(span: AxiorenSpan): string {
  return 'eventType' in span.data ? span.data.eventType : 'session.event'
}
