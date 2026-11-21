/**
 * AXIOREN Observability — host plugin entry.
 *
 * The Loader default-exports the service class. Type exports carry the
 * telemetry contract; runtime helpers stay in internal modules that
 * same-package tests and the client face import by relative path.
 */

// ── Service Definition ────────────────────────────────────────────────────────

export { default } from './service.ts'

// ── Telemetry type contract ───────────────────────────────────────────────────

export type {
  AxiorenSpan,
  AxiorenSpanData,
  BudgetThresholdReachedData,
  ModelRequestCompletedData,
  ModelRequestFailedData,
  ModelRequestStartedData,
  SessionEventSpanData,
  SpanStatus,
  TaskBlockedData,
  TaskCompletedData,
  TaskDispatchedData,
  ToolCallCompletedData,
  ToolCallFailedData,
  ToolCallStartedData,
} from './types.ts'
export type { SpanKindMeta } from './classifier.ts'
export type { Config as PluginConfig, ResolvedConfig } from './config.ts'
export type { EventRow, SpanRow } from './records.ts'
export type { SpansRequest, SpansResponse } from './protocol.ts'
export type { ObservabilityPolicy } from './policy.ts'
