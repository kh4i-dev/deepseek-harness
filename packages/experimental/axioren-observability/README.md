# AXIOREN Observability

Optional observability extension that derives AI execution telemetry from the
canonical session journal. The host service classifies session events into
trace spans, buffers them behind a bounded queue, stores them in a local
SQLite database when configured, and serves them to the browser dashboard over
an rpc channel. The dashboard renders five tabs: trace, cost, errors,
performance, and export.

Telemetry is derived-only: this plugin never inserts into the canonical
journal and is never authoritative over task state.

## Enable

Apply the package's `cordis.patch.yml` in a profile bundle, or add the plugin
entry directly:

```yaml
- id: axioren-observability
  name: '@deepseek-ai/dsh-axioren-observability'
  config:
    enabled: true
    storagePath: ./axioren-telemetry.db
```

`storagePath` is optional; without it the dashboard serves buffered spans from
memory only. `maxQueueSize` (default 4096) bounds the backlog — spans past the
capacity are dropped. `dedupeFlushIntervalMs` (default 1000) sets the flush
cadence and clears the dedup window.

## Model Experience

- **Model context:** none. The plugin observes session events and writes
  nothing model-visible.
- **Tokens / KV cache:** no effect. The collector adds no messages, tool
  results, or prompt content.
- **Storage:** with `storagePath` set, one SQLite database (WAL mode, NORMAL
  sync) holding derived `axioren_events` and `axioren_spans` rows.

## Client dashboard

The browser half registers an Observability page in the right sidebar. Span
data reaches the client by polling the host's `/axioren-observability` rpc
channel (`spans.list`) with a sequence cursor on a bounded cadence (10s while
healthy, exponential backoff capped at 60s on failures); the dashboard store
keeps one session-scoped span list. The trace tab renders the real
parent/child hierarchy — a turn span contains the step and tool spans
recorded inside it; events outside an observed turn stay unlinked rather
than gaining a guessed parent.

## Known Limitations and Deferred Work

- Cost and performance tabs aggregate over span payloads that no current
  producer fills yet (`usage`, `duration`); they render empty states until a
  dedicated producer records token usage and span durations.
- Correlation is turn-scoped: spans carry goal/task/executor identity only
  once the producing pipeline stamps them; goal-level nesting over multiple
  turns is deferred.
- OTLP export is deferred; the local SQLite store is the only durable sink.
- The rpc channel is served only when the host runs a connection service;
  composition without one still collects and stores spans.
