/**
 * Policy decisions governing which canonical session events are observed.
 * Only events the classifier recognizes produce spans.
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { classifyEventType } from './classifier.ts'

/** Observation verbosity policy; only 'default' is currently defined. */
export type ObservabilityPolicy = 'default' | 'verbose' | 'minimal'

/**
 * Whether a given canonical event is instrumented by default.
 * @param event - canonical session event.
 * @returns true when the classifier maps the event to a span.
 */
export function isInstrumentable(event: SessionEvent): boolean {
  return classifyEventType(event) !== null
}
