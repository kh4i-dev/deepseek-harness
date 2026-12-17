---
description: "Optional observability extension that derives AI execution telemetry from the canonical session journal, persists trace spans to SQLite when configured, and serves the browser dashboard."
kind: "package-bundle"
---

# AXIOREN Observability

## Summary

Optional observability extension that derives AI execution telemetry from the canonical session journal, classifies events into trace spans behind a bounded queue, persists them to SQLite when configured, and serves the browser dashboard across trace, cost, errors, performance, and export tabs.

Telemetry is derived-only: this plugin never inserts into the canonical journal and is never authoritative over task state.

## Table of Contents

- [Summary](#summary)
- [Enable](#enable)
- [Client dashboard](#client-dashboard)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

## Enable

Apply the package's `cordis.patch.yml` in a profile bundle, or add the plugin entry directly:

```yaml
- id: axioren-observability
  name: '@deepseek-ai/dsh-axioren-observability'
  config:
    enabled: true
    storagePath: ./axioren-telemetry.db
```

`storagePath` is optional; without it the dashboard serves buffered spans from memory only. `maxQueueSize` (default 4096) bounds the backlog — spans past the capacity are dropped. `dedupeFlushIntervalMs` (default 1000) sets the flush cadence and clears the dedup window.

## Client dashboard

The browser half registers an Observability page in the right sidebar. Span data reaches the client by polling the host's `/axioren-observability` rpc channel (`spans.list`) with a sequence cursor on a bounded cadence (10s while healthy, exponential backoff capped at 60s on failures); the dashboard store keeps one session-scoped span list. The trace tab renders the real parent/child hierarchy — a turn span contains the step and tool spans recorded inside it; events outside an observed turn stay unlinked rather than gaining a guessed parent.

## Model Experience

### Telemetry observation

#### What the model sees

Nothing: the plugin observes canonical session events and writes no messages, system sections, or tools into model requests.

#### Token effect

Zero tokens added across all turns; optional SQLite storage persists only derived `axioren_events` and `axioren_spans` rows locally.

#### KV Cache effect

None; request prefixes, message lists, and tool definitions remain byte-identical across turns.

## Known Limitations and Deferred Work

- Cost and performance tabs aggregate over span payloads that no current producer fills yet (`usage`, `duration`); they render empty states until a dedicated producer records token usage and span durations.
- Correlation is turn-scoped: spans carry goal/task/executor identity only once the producing pipeline stamps them; goal-level nesting over multiple turns is deferred.
- OTLP export is deferred; the local SQLite store is the only durable sink.
- The rpc channel is served only when the host runs a connection service; composition without one still collects and stores spans.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
