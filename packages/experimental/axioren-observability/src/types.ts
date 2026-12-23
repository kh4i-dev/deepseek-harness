/**
 * AXIOREN Observability — telemetry contract.
 *
 * Declares branded correlation IDs, span envelope types, and merge-extensible
 * `SessionEventMap` entries for every trace event this plugin emits.
 * Telemetry is derived from the canonical session journal; it is not an
 * authoritative store of task state.
 */

import type { Branded } from '@deepseek-ai/dsh-brand'

// ── Correlation ID brands ────────────────────────────────────────────────────

/** Opaque identifier grouping the spans of one traced turn. */
export type TraceId = Branded<'TraceId'>
/** Opaque identifier of one observed span. */
export type SpanId = Branded<'SpanId'>
/** Opaque identifier of a long-running goal. */
export type GoalId = Branded<'GoalId'>
/** Opaque identifier of one agent run. */
export type RunId = Branded<'RunId'>
/** Opaque identifier of a dispatched task. */
export type TaskId = Branded<'TaskId'>
/** Opaque identifier of one task attempt. */
export type AttemptId = Branded<'AttemptId'>
/** Opaque identifier of an executor instance. */
export type ExecutorId = Branded<'ExecutorId'>
/** Opaque identifier of a model or tool adapter. */
export type AdapterId = Branded<'AdapterId'>
/** Opaque identifier of a model provider. */
export type ProviderId = Branded<'ProviderId'>
/** Opaque identifier of a model. */
export type ModelId = Branded<'ModelId'>
/** Opaque identifier of one derived telemetry event. */
export type EventId = Branded<'EventId'>

// ── Span value helpers ────────────────────────────────────────────────────────

/**
 * Brand a string as an opaque {@link TraceId}.
 * @param id - raw identifier string.
 * @returns the same string with the TraceId brand.
 */
export function TraceId(id: string): TraceId { return id as TraceId }

/**
 * Brand a string as an opaque {@link SpanId}.
 * @param id - raw identifier string.
 * @returns the same string with the SpanId brand.
 */
export function SpanId(id: string): SpanId { return id as SpanId }

/**
 * Brand a string as an opaque {@link GoalId}.
 * @param id - raw identifier string.
 * @returns the same string with the GoalId brand.
 */
export function GoalId(id: string): GoalId { return id as GoalId }

/**
 * Brand a string as an opaque {@link RunId}.
 * @param id - raw identifier string.
 * @returns the same string with the RunId brand.
 */
export function RunId(id: string): RunId { return id as RunId }

/**
 * Brand a string as an opaque {@link TaskId}.
 * @param id - raw identifier string.
 * @returns the same string with the TaskId brand.
 */
export function TaskId(id: string): TaskId { return id as TaskId }

/**
 * Brand a string as an opaque {@link AttemptId}.
 * @param id - raw identifier string.
 * @returns the same string with the AttemptId brand.
 */
export function AttemptId(id: string): AttemptId { return id as AttemptId }

/**
 * Brand a string as an opaque {@link ExecutorId}.
 * @param id - raw identifier string.
 * @returns the same string with the ExecutorId brand.
 */
export function ExecutorId(id: string): ExecutorId { return id as ExecutorId }

/**
 * Brand a string as an opaque {@link AdapterId}.
 * @param id - raw identifier string.
 * @returns the same string with the AdapterId brand.
 */
export function AdapterId(id: string): AdapterId { return id as AdapterId }

/**
 * Brand a string as an opaque {@link ProviderId}.
 * @param id - raw identifier string.
 * @returns the same string with the ProviderId brand.
 */
export function ProviderId(id: string): ProviderId { return id as ProviderId }

/**
 * Brand a string as an opaque {@link ModelId}.
 * @param id - raw identifier string.
 * @returns the same string with the ModelId brand.
 */
export function ModelId(id: string): ModelId { return id as ModelId }

/**
 * Brand a string as an opaque {@link EventId}.
 * @param id - raw identifier string.
 * @returns the same string with the EventId brand.
 */
export function EventId(id: string): EventId { return id as EventId }

// ── Span status ────────────────────────────────────────────────────────────────

/** Outcome of one observed model, tool, or task span. */
export type SpanStatus = 'ok' | 'error' | 'aborted'

// ── Span data variants (payload per event type) ───────────────────────────────

/** Payload for a model-request-started span. */
export interface ModelRequestStartedData {
  turn: number
  step: number
  provider: string
  model: string
  /** Milliseconds budget set by the adapter before dispatching. */
  timeoutMillis?: number
}

/** Payload for a model-request-completed span. */
export interface ModelRequestCompletedData {
  turn: number
  step: number
  provider: string
  model: string
  /** Token usage reported by the adapter; absent when unreported. */
  usage?: { promptTokens: number; completionTokens: number }
}

/** Payload for a model-request-failed span. */
export interface ModelRequestFailedData {
  turn: number
  step: number
  provider: string
  model: string
  /** Coded error identifier. */
  code: string
  /** Human-readable message; may contain PII — redacted on ingest. */
  message: string
  /** Whether the failure is considered retryable by policy. */
  retryable: boolean
}

/** Payload for a tool-call-started span. */
export interface ToolCallStartedData {
  turn: number
  step: number
  toolName: string
}

/** Payload for a tool-call-completed span. */
export interface ToolCallCompletedData {
  turn: number
  step: number
  toolName: string
  success: true
}

/** Payload for a tool-call-failed span. */
export interface ToolCallFailedData {
  turn: number
  step: number
  toolName: string
  success: false
  code?: string
  message?: string
}

/** Payload for a task-dispatched span. */
export interface TaskDispatchedData {
  taskId: string
  goalId: string
  kind: string
  description: string
}

/** Payload for a task-completed span. */
export interface TaskCompletedData {
  taskId: string
  durationMillis: number
}

/** Payload for a task-blocked span. */
export interface TaskBlockedData {
  taskId: string
  reason: string
}

/** Payload for a budget-threshold-reached span. */
export interface BudgetThresholdReachedData {
  metric: string
  /** Threshold exceeded (e.g. token count). */
  threshold: number
  current: number
}

/** Payload for a span derived from a canonical session event without a dedicated variant. */
export interface SessionEventSpanData {
  /** Canonical event type the span derives from. */
  eventType: string
  /** Turn the event belongs to; `0` when the event carries none. */
  turn: number
  step: number
}

/**
 * Payload for a span derived from a bridge dispatcher journal event
 * (P4 E02-A). Carries the bridge event type plus the payload fields the
 * journal already records — never a guess for a missing field.
 */
export interface BridgeEventSpanData {
  /** Bridge journal event type (for example `axio.dispatcher.run`). */
  eventType: string
  /** Remaining payload fields worth carrying; source-controlled values only. */
  fields?: Readonly<Record<string, string | number | boolean>>
}

/** Union of all possible span data payloads. */
export type AxiorenSpanData =
  | ModelRequestStartedData
  | ModelRequestCompletedData
  | ModelRequestFailedData
  | ToolCallStartedData
  | ToolCallCompletedData
  | ToolCallFailedData
  | TaskDispatchedData
  | TaskCompletedData
  | TaskBlockedData
  | BudgetThresholdReachedData
  | SessionEventSpanData
  | BridgeEventSpanData

// ── Span envelope ─────────────────────────────────────────────────────────────

/**
 * One observation emitted by the collector from a canonical session event.
 * Derived from the journal; never authoritative over task state.
 */
export interface AxiorenSpan {
  readonly traceId: TraceId
  readonly spanId: SpanId
  readonly parentSpanId?: SpanId
  readonly goalId?: GoalId
  readonly runId: RunId
  readonly taskId?: TaskId
  readonly attemptId?: AttemptId
  readonly executorId?: ExecutorId
  readonly adapterId?: AdapterId
  readonly sessionId: string
  readonly providerId?: ProviderId
  readonly modelId?: ModelId
  readonly toolCallId?: string
  readonly eventId: EventId
  readonly sequence: number
  readonly timestamp: number
  readonly duration?: number
  readonly status: SpanStatus
  readonly data: AxiorenSpanData
}

// ── SessionEventMap merge ──────────────────────────────────────────────────────

/**
 * Bridge journal events broadcast by `axioren-orchestrator` (P4 E02-A). The bridge is
 * the single writer of the canonical AXIOREN journal; this event carries each
 * traceable journal event to derived consumers without a second transport.
 */
declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * One traceable event appended to the bridge canonical journal.
     * @mode emit
     * @param event - the journal event with its seq, type, correlation ids, and payload.
     */
    'axio:journal-event'(event: {
      seq: number
      type: string
      goalId?: string
      taskId?: string
      payload?: Record<string, unknown>
    }): void
  }
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** Model request started: adapter dispatched to a provider endpoint. */
    'axioren/model/request/started': AxiorenSpan
    /** Model request completed successfully with optional token usage. */
    'axioren/model/request/completed': AxiorenSpan
    /** Model request failed with coded error and retryability flag. */
    'axioren/model/request/failed': AxiorenSpan
    /** Tool call started: the loop issued one tool invocation. */
    'axioren/tool/call/started': AxiorenSpan
    /** Tool call completed successfully. */
    'axioren/tool/call/completed': AxiorenSpan
    /** Tool call failed with optional error details. */
    'axioren/tool/call/failed': AxiorenSpan
    /** Task was dispatched to an agent/subagent for execution. */
    'axioren/task/dispatched': AxiorenSpan
    /** Task completed within its allotted time. */
    'axioren/task/completed': AxiorenSpan
    /** Task could not proceed due to a blocking condition. */
    'axioren/task/blocked': AxiorenSpan
    /** Budget threshold reached (token/step/goal count). */
    'axioren/budget/threshold/reached': AxiorenSpan
  }
}
