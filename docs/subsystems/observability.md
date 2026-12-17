# AXIOREN Observability

English | [中文](observability.zh.md)

The `axioren-observability` extension of [dsh-axioren-observability](../../packages/experimental/axioren-observability) derives AI execution telemetry from the canonical session journal: it classifies journal events into trace spans behind a bounded queue, persists them to SQLite when configured, and serves the browser dashboard across trace, cost, errors, performance, and export tabs. Telemetry is derived-only — the extension never inserts into the canonical journal and is never authoritative over task state.

Source: [`packages/experimental/axioren-observability/src/index.ts`](../../packages/experimental/axioren-observability/src/index.ts)

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="axiojournal-event-events"></a>

### `axio:journal-event/*` events

<a id="axiojournal-event--emit"></a>

#### `axio:journal-event` — emit

One traceable event appended to the bridge canonical journal.

```ts cordis-catalog
/**
 * One traceable event appended to the bridge canonical journal.
 * @mode emit
 * @param event - the journal event with its seq, type, correlation ids, and payload.
 */
'axio:journal-event'(event: { seq: number type: string goalId?: string taskId?: string payload?: Record<string, unknown> }): void
```

Source: [`packages/experimental/axioren-observability/src/types.ts`](../../packages/experimental/axioren-observability/src/types.ts)
<!-- END GENERATED cordis-surface -->
