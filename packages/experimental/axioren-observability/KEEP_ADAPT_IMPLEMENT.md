# AXIOREN Observability — Phase 0 KEEP / ADAPT / IMPLEMENT table

Generated from the Phase 0 audit of the DSH codebase. This table captures every disposition decision before the formal implementation plan is written.

## Source materials consulted

- `packages/api/session-controller/src/types.ts` — `SessionWireEvent`, `SessionHistoryRecord`, `SessionProjectionsValue`
- `packages/core/session/src/types.ts` — `SessionEventMap` (merge-extensible), `SessionEvent`, `Session.append`
- `packages/core/session/src/known-event-types.ts` — `KNOWN_SESSION_EVENT_TYPES`
- `packages/llm/llm/src/index.ts` — `LlmAdapter`, `streamWithRegistration`, `adapterStream`
- `packages/llm/llm/src/types.ts` — `GenerateOptions`, `LlmResolvedModelInfo`, `TokenUsage`
- `packages/llm/llm-retry/src/types.ts` — `llm/retry`, `llm/retry-started`, `LlmRetryEventData`
- `packages/host/product-telemetry-otel/src/index.ts` — `ProductTelemetry` service, `emit()`, OTel config
- `packages/client/product-analytics/src/index.ts` — Desktop analytics, `session/event` listener, `context_compression`
- `packages/api/job-controller/src/observe.ts` — metadata-oriented observation (not trace-oriented)
- `packages/experimental/tool-cordis/` — cordis observer/bridge/network observation

---

## 1. KEEP — reuse as-is, no changes needed

| Asset | Where | Rationale |
|-------|-------|-----------|
| Session event journal (`SessionWireEvent`, `SessionProjectionsValue`, `SessionEventMap`) | `packages/api/session-controller`, `packages/core/session` | Canonical append-only log source of truth. Telemetry must be **derived** from this journal, never authoritative over task state. Merge-extensible map accepts new event types at plugin boundaries. |
| `LlmAdapter.prepareCall(provider, model, signal)` + `stream(options)` | `packages/llm/llm/src/index.ts` (`LlmAdapter`, `adapterStream`) | The single adapter dispatch boundary where model request lifecycle (started/completed/failed) hooks attach. |
| `session/event` waterfall listener protocol | Cordis `ctx.on('session/event', ...)` pattern in `product-analytics` | Established channel for plugins to observe session events without building a second event bus. |
| `ProductTelemetry.emit(OTelEventRecord)` | `packages/host/product-telemetry-otel/src/index.ts` | Existing OTel-based event enqueue/drain pipeline with bounded queue, retry, compression, and shutdown draining. Reuse for telemetry export. |
| OTel semantic conventions (GenAI) | `@deepseek-ai/dsh-otel` `EventLogReporter`, `OTelEventRecord` | OpenTelemetry semantic conventions already wired in the host service. |
| OTLP export off by default | `product-telemetry-otel` Config has no `enabled` toggle but mounts send nothing until `emit` is called | Aligns with AXIOREN constraint: export off by default, opt-in per deployment. |
| Bounded async queue + backpressure | `ProductTelemetry` processor config (`maxQueueSize`, `maxExportBatchSize`, `scheduledDelayMillis`, timeouts) | Fits AXIOREN requirement for bounded queue, sampling/retention, backpressure. |
| `llm/retry` + `llm/retry-started` session events | `packages/llm/llm-retry/src/types.ts`, `known-event-types.ts` | Existing retry event vocabulary; AXIOREN telemetry maps to these rather than redefining. |
| `tool/call` + `tool/result` session events | `packages/core/agent-loop/src/agent.ts`, `known-event-types.ts` | Existing tool call/result events; AXIOREN tool telemetry derives from these. |
| `turn/start`, `turn/end`, `step/start`, `step/end` | `packages/core/agent-loop/src/agent.ts`, `known-event-types.ts` | Existing turn/step boundaries map to AXIOREN task spans. |
| `assistant/message` with `usage?: TokenUsage` | `packages/core/session/src/types.ts` | Token accounting travels with the assistant message; AXIOREN token/cost stats derive from this. |
| Branded IDs (`Branded<'SessionId'>`, `LlmAttemptId`, `ToolCallId`, etc.) | `packages/llm/llm/src/types.ts` (`brand.ts`) | Existing branded-id pattern for correlation IDs; AXIOREN reuses the same brand pattern. |
| Cordis service seam (Service Definition / Provider / Consumer) | docs/architecture.md, `packages/core/agent-loop` | AXIOREN observability plugin follows the capability-seam pattern, not loop changes. |
| Light/Dark theme sync | AXIOREN Design System | Existing theme contract for the five-tab dashboard UI. |

---

## 2. ADAPT — extend existing assets (minimal, non-breaking changes)

| Asset | Where | Adaptation | Acceptance criteria |
|-------|-------|------------|-------------------|
| `ProductTelemetry` service | `packages/host/product-telemetry-otel/src/index.ts` | Add an optional `enabled: Volatile<boolean>` config field so the service can mount but not emit until opted in; keep OTLP export off by default. | `ProductTelemetry` with `enabled=false` calls `emit` zero times; `enabled=true` behaves as today. |
| `product-analytics` service | `packages/client/product-analytics/src/index.ts` | Extend `session/event` listener to also surface model/tool telemetry events (not just `compaction/start`) for Desktop AXIOREN collection. | Listener accepts a configurable set of event types; emits via `productTelemetry.emit`. |
| `SessionEventMap` | `packages/core/session/src/types.ts` | Add AXIOREN telemetry event type entries (e.g. `axioren/telemetry/span.*`) as merge-extensible declarations with `@mode` JSDoc. | New event types compile into `SessionEventMap`; persisted log tolerates them with `ignorable` when outside `KNOWN_SESSION_EVENT_TYPES`. |
| `LlmAdapter` dispatch hook point | `packages/llm/llm/src/index.ts` (`adapterStream`) | No source change required — AXIOREN attaches via `session/event` listener on the journal events the loop already appends (`turn/start`, `tool/call`, `tool/result`, `assistant/message`, `llm/retry`). | Zero modifications to `llm` package; telemetry derives purely from session events. |

**ADAPT rule**: No new event bus, scheduler, or authoritative store. Every adaptation reads from `session/event` or the existing OTel pipeline.

---

## 3. IMPLEMENT — new assets to build

| Asset | Where | What it does | Phase |
|-------|-------|--------------|-------|
| `axioren-observability` plugin package | `packages/experimental/axioren-observability/` | Cordis service plugin: `AxiorenObservability` service, telemetry contract types, collector, processor, SQLite storage, exporter bridge. | P1 |
| Telemetry contract types (traceId, spanId, parentSpanId, goalId, runId, taskId, attemptId, executorId, adapterId, sessionId, providerId, modelId, toolCallId, eventId, sequence, timestamp, duration, status) | New package `src/types.ts` | Event envelope + span event types: `model.request.started/completed/failed`, `tool.call.started/completed/failed`, `task.dispatched/completed/blocked`, `budget.threshold.reached`. | P1 |
| Span collector | New package `src/collector.ts` | Listens to `session/event`, maps session events → telemetry contract spans, applies redaction/sampling. | P2 |
| SQLite local analytics storage | New package `src/storage.ts` | Bounded append-only SQLite store for derived telemetry; retention policy; never authoritative over task state. | P2 |
| Bounded async queue + backpressure | New package `src/queue.ts` | In-memory bounded queue between collector and exporter/storage; backpressure on full. | P2 |
| OTLP exporter bridge | New package `src/exporter.ts` | Bridges to `ProductTelemetry.emit()` (off by default); OTLP export opt-in via config. | P2 |
| Five-tab dashboard UI | `packages/client/axioren-observability-dashboard/` (or within plugin `src/client/`) | Tabs: Trace, Cost, Errors, Performance, Export; light/dark theme sync with AXIOREN Design System. | P3 |
| Cordis plugin registration | `cordis.patch.yml` / `packages/bundle/web-app/` | Register plugin in web-app bundle so it loads through the Loader. | P2 |
| Acceptance tests + snapshot coverage | `packages/experimental/axioren-observability/tests/` | Keyless recorded-session snapshot tests; per-file 100% coverage gate on `src`. | All phases |

---

## 4. Correlation ID mapping (telemetry contract ← session events)

| Contract field | Source session event / field | Notes |
|----------------|------------------------------|-------|
| `traceId` | Derived from `sessionId` + turn | Stable per session-turn |
| `spanId` | Derived from `step` + attempt | Stable per model/tool attempt |
| `parentSpanId` | Previous step/attempt seq | Chains spans within a turn |
| `goalId` | `goal/change` event data | From session goal events |
| `runId` | Session id | Session = run |
| `taskId` | `task.dispatched` derived event | From task dispatch events |
| `attemptId` | `LlmAttemptId` from `assistant/attempt` | Existing branded id |
| `executorId` | Adapter registration id | From `LlmAdapter` route |
| `adapterId` | Provider route name | From `GenerateOptions.provider` |
| `sessionId` | `SessionId` | From `GenerateOptions.sessionId` / session header |
| `providerId` | Provider route | From `GenerateOptions.provider` |
| `modelId` | Model id | From `GenerateOptions.model` |
| `toolCallId` | `ToolCallId` from `tool/call` | Existing branded id |
| `eventId` | `SessionWireEvent.seq` | Monotonic sequence |
| `sequence` | `seq` | Log sequence |
| `timestamp` | `time` / `Date.now()` | Event time |
| `duration` | Computed (completed − started) | Delta between span start/end |
| `status` | `ok` / `error` / `aborted` | From event outcome |

---

## 5. Constraints honored (from user directive)

- **No second orchestration engine, scheduler, event bus, or authoritative event store** — AXIOREN uses `session/event` (Cordis waterfall) and the existing OTel pipeline; SQLite is derived analytics storage only, never authoritative over task state.
- **OTLP export off by default** — `ProductTelemetry` with `enabled=false` emits nothing; opt-in via config.
- **Canonical session journal as data source** — all telemetry derived from `session/event`; `derived data principle` enforced.
- **Redaction, sampling/retention, backpressure** — built into collector/processor/storage.
- **OpenTelemetry semantic conventions for GenAI** — reused from `@deepseek-ai/dsh-otel`.
- **Light/Dark theme sync** — dashboard uses AXIOREN Design System tokens.

---

## 6. Phase rollout summary

| Phase | Focus | Deliverable | Gate |
|-------|-------|-------------|------|
| P0 | Audit | KEEP/ADAPT/IMPLEMENT table (this doc) | Complete |
| P1 | Telemetry contract | Contract types + 4 event types | Typecheck + unit tests |
| P2 | Collection/storage | Collector, SQLite storage, queue, exporter bridge, Cordis registration | `test:gui` green + coverage |
| P3 | Dashboard | Five-tab UI, theme sync | `test:gui` + snapshot replay |
| P4+ | Plugin/UX/export | Plugin export, UX polish, export features | PR-ready |
