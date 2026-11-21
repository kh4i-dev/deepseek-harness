# AXIOREN Observability — Formal Implementation Plan

Five-phase rollout for the AXIOREN Observability optional extension/plugin in the DSH codebase.

## Package identity

- Directory: `packages/experimental/axioren-observability/`
- npm name: `@deepseek-ai/dsh-axioren-observability` (unprefixed — add to `EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS` in `scripts/experimental-package-policy.ts`)
- Publication: public (not in `PRIVATE_EXPERIMENTAL_PACKAGE_DIRECTORIES`)
- ctx key: `ctx.axiorenObservability`
- Cordis plugin id: `axioren-observability-experimental`

---

## Phase P0 — Audit (COMPLETE)

KEEP/ADAPT/IMPLEMENT table written to `KEEP_ADAPT_IMPLEMENT.md`.

Key findings:
- Canonical session journal exists (`SessionWireEvent`, `SessionEventMap`, `session/event` listener) — telemetry derives from this, never authoritative.
- `ProductTelemetry` OTel service exists with bounded queue, retry, compression, shutdown drain — OTLP export off by default.
- `LlmAdapter.prepareCall`/`stream` is the single model dispatch boundary; no source changes needed (telemetry attaches via `session/event`).
- Existing session events cover turn/step/tool/retry/message boundaries — AXIOREN maps to these.
- Branded IDs (`SessionId`, `LlmAttemptId`, `ToolCallId`, etc.) already exist for correlation.
- No pre-existing trace/spans instrumentation confirmed.

---

## Phase P1 — Telemetry contract

### Goals
- Define the AXIOREN telemetry contract types (correlation IDs + span event types).
- No runtime code beyond types; pure type-level deliverable.

### Files to create

**`packages/experimental/axioren-observability/src/types.ts`**

Export the telemetry contract:

```ts
// Correlation ID brands (reuse dsh-brand pattern)
export type TraceId = Branded<'TraceId'>
export type SpanId = Branded<'SpanId>
export type GoalId = Branded<'GoalId>
export type RunId = Branded<'RunId>
export type TaskId = Branded<'TaskId>
export type AttemptId = Branded<'AttemptId>   // reuse LlmAttemptId where applicable
export type ExecutorId = Branded<'ExecutorId>
export type AdapterId = Branded<'AdapterId>
export type SessionId = Branded<'SessionId>    // reuse existing
export type ProviderId = Branded<'ProviderId>
export type ModelId = Branded<'ModelId>
export type ToolCallId = Branded<'ToolCallId>  // reuse existing
export type EventId = Branded<'EventId>

// Span event types (merge-extensible, declared in SessionEventMap)
export type AxiorenSpanEventType =
  | 'axioren/model.request.started'
  | 'axioren/model.request.completed'
  | 'axioren/model.request.failed'
  | 'axioren/tool.call.started'
  | 'axioren/tool.call.completed'
  | 'axioren/tool.call.failed'
  | 'axioren/task.dispatched'
  | 'axioren/task.completed'
  | 'axioren/task.blocked'
  | 'axioren/budget.threshold.reached'

// Span envelope
export interface AxiorenSpanEvent {
  readonly traceId: TraceId
  readonly spanId: SpanId
  readonly parentSpanId?: SpanId
  readonly goalId?: GoalId
  readonly runId: RunId
  readonly taskId?: TaskId
  readonly attemptId?: AttemptId
  readonly executorId?: ExecutorId
  readonly adapterId?: AdapterId
  readonly sessionId: SessionId
  readonly providerId?: ProviderId
  readonly modelId?: ModelId
  readonly toolCallId?: ToolCallId
  readonly eventId: EventId
  readonly sequence: number
  readonly timestamp: number
  readonly duration?: number
  readonly status: 'ok' | 'error' | 'aborted'
  readonly data: JsonValue
}

// SessionEventMap merge entries
export interface AxiorenSessionEventMap {
  'axioren/model.request.started': AxiorenSpanEvent
  'axioren/model.request.completed': AxiorenSpanEvent
  'axioren/model.request.failed': AxiorenSpanEvent
  'axioren/tool.call.started': AxiorenSpanEvent
  'axioren/tool.call.completed': AxiorenSpanEvent
  'axioren/tool.call.failed': AxiorenSpanEvent
  'axioren/task.dispatched': AxiorenSpanEvent
  'axioren/task.completed': AxiorenSpanEvent
  'axioren/task.blocked': AxiorenSpanEvent
  'axioren/budget.threshold.reached': AxiorenSpanEvent
}
```

### Gate
- Typecheck passes (`pnpm run typecheck` scoped to the package).
- `SessionEventMap` merge declarations compile (declare module augmentation in types.ts).

---

## Phase P2 — Collection / storage

### Goals
- Build the Cordis service plugin that collects session events → telemetry spans.
- SQLite local analytics storage (derived, bounded, retention).
- Bounded async queue + backpressure between collector and exporter/storage.
- OTLP export bridge via `ProductTelemetry.emit()` (off by default).
- Register Cordis plugin in web-app bundle.

### Files to create

**`packages/experimental/axioren-observability/src/index.ts`** — Node half (Host service)
- `AxiorenObservability extends Service` with `static inject = ['otel', 'sessions']`
- `static Config` with `enabled: Volatile<boolean>`, `maxQueueSize`, `maxExportBatchSize`, `retentionDays`, `sampleRate`, `redactRules`
- Listens to `session/event`, maps events → `AxiorenSpanEvent`, enqueues to bounded queue
- Drains queue to SQLite storage + optional `ProductTelemetry.emit()` bridge
- Cordis effect disposer drains + closes queue on unload

**`packages/experimental/axioren-observability/src/collector.ts`**
- `SessionEvent` → `AxiorenSpanEvent` mapper for each of the 10 event types
- Correlation ID derivation (traceId from sessionId+turn, spanId from step+attempt, etc.)
- Redaction (strip secrets/PII from `data`)
- Sampling (sampleRate)

**`packages/experimental/axioren-observability/src/queue.ts`**
- Bounded in-memory async queue
- Backpressure: drop or block when full (configurable)
- Drain to storage/exporter

**`packages/experimental/axioren-observability/src/storage.ts`**
- SQLite local analytics store (better-sqlite3 or node:sqlite)
- Append-only derived telemetry table
- Retention policy (delete older than retentionDays)
- Read-only query surface for dashboard

**`packages/experimental/axioren-observability/src/exporter.ts`**
- Bridge to `ProductTelemetry.emit()` (Host only)
- OTLP export off by default (`enabled=false` → no emit)

**`packages/experimental/axioren-observability/cordis.patch.yml`**
```yml
- insert:
    - id: axioren-observability-experimental
      name: '@deepseek-ai/dsh-axioren-observability'
```

**`packages/experimental/axioren-observability/tsconfig.host.json`** — references: cordis, loader, session, session-controller, product-telemetry-otel, scope, session, util

**`packages/experimental/axioren-observability/package.json`** — name `@deepseek-ai/dsh-axioren-observability`, deps on `@deepseek-ai/cordis`, `@deepseek-ai/dsh-session`, `@deepseek-ai/dsh-host-product-telemetry-otel`, etc.

### Files to modify

**`scripts/experimental-package-policy.ts`** — add:
```ts
'packages/experimental/axioren-observability': '@deepseek-ai/dsh-axioren-observability',
```
to `EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS`.

**`packages/bundle/web-app/cordis.patch.yml`** — insert axioren-observability-experimental row (if the bundle includes it by default).

**`packages/bundle/web-app/package.json`** — add `@deepseek-ai/dsh-axioren-observability` dependency.

### Gate
- `test:gui` green
- Per-file 100% coverage on `src/` (`pnpm run test:coverage`)
- `build:check` passes after `build:artifacts`

---

## Phase P3 — Five-tab dashboard UI

### Goals
- Build the client-side five-tab dashboard.
- Light/Dark theme sync with AXIOREN Design System.
- Tabs: Trace, Cost, Errors, Performance, Export.

### Files to create

**`packages/experimental/axioren-observability/src/client/index.ts`** — Client half (Web)
- `export const inject = ['slots', ...]`
- `export function apply(ctx)` registers slots for the five tabs
- Theme sync via CSS custom properties (`--dsw-*` tokens)

**Tab components** (`src/client/tabs/`):
- `TraceTab.tsx` — span tree view (traceId → spanId → parentSpanId)
- `CostTab.tsx` — token/cost stats from `assistant/message.usage`
- `ErrorsTab.tsx` — failed/aborted spans with failure codes
- `PerformanceTab.tsx` — duration histograms, step timings
- `ExportTab.tsx` — OTLP export toggle, config, download

### Files to modify

**`packages/experimental/axioren-observability/tsconfig.client.json`** — include `src/client`, references to client packages.

**`packages/experimental/axioren-observability/package.json`** — add `dsh.client` block, client devDependencies.

### Gate
- `test:gui` green
- `DSH_SNAPSHOT=replay pnpm run test:web` for visible output changes
- `pnpm run verify-client-ui-i18n` for copy

---

## Phase P4+ — Plugin / UX / export

### Goals
- Plugin manager integration (enable/disable in GUI).
- UX polish, export features (JSON/SQLite dump, OTLP endpoint config).
- Configuration surface in cordis.yml.

### Deliverables
- Plugin detail page (icon, description, enable toggle).
- Export: download telemetry SQLite, JSONL export of spans.
- OTLP endpoint configuration (host/port, headers, compression).
- Retention and sampling UI controls.

### Gate
- PR-ready: `dsh-pr-description`, review, `build`, `test:coverage`

---

## Constraints honored throughout

| Constraint | Enforcement |
|------------|-------------|
| No second orchestration engine | No new event bus; uses `session/event` Cordis waterfall |
| No scheduler | No cron/scheduling; driven purely by session events |
| No authoritative event store | SQLite is derived analytics only; session journal remains source of truth |
| OTLP export off by default | `enabled=false` → `ProductTelemetry.emit()` never called |
| Canonical journal as data source | All telemetry derived from `session/event` listener |
| Redaction, sampling/retention, backpressure | Built into collector/processor/storage |
| OTel semantic conventions for GenAI | Reused from `@deepseek-ai/dsh-otel` |
| Light/Dark theme sync | Dashboard uses `--dsw-*` CSS tokens |

---

## Acceptance criteria (per phase)

- P0: KEEP/ADAPT/IMPLEMENT table complete ✅
- P1: Contract types compile; SessionEventMap merge entries valid
- P2: Collector emits spans for all 10 event types; SQLite storage bounded; queue backpressure works; OTLP off by default; `test:gui` green
- P3: Five tabs render; theme sync works; snapshot replay passes
- P4+: Plugin enable/disable in GUI; export works; PR-ready
