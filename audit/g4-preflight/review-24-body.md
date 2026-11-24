# AXIOREN REVIEW-24 — G1.4 Canonical Journal Integration (commit 02a77373)

## Directive (REVIEW-23)
G1.4: worker lifecycle durable in the canonical journal, rebuildable, reconciled with OS
state after restart/crash. No second writer, no new event store, no execution loop. Reuse the
existing journal event vocabulary/envelope. Baseline e0d42b58.

## Canonical journal used
The existing AXIOREN journal envelope (`$AXIO_HOME/events.jsonl`, one JSONL line per event:
`seq`, `at`, `type`, `taskId`, `payload`) — the same file `BridgeJournalPoller` already tails
for Observability. No new store: worker events use this envelope, so the existing dashboard
poller derives worker spans with real correlation ids automatically (A10/A11), and
disabling Observability cannot affect worker execution (A12 — the poller is derived-only).

## What landed (02a77373, worker-host package)
- `src/journal.ts` — `WorkerJournal`, the SINGLE durable writer per journal file (A02):
  monotonic gap-free `seq`, write+fsync per append, serialized through one promise chain,
  `eventId` dedup (repeat append returns the existing event, no double line — A05),
  per-worker lease watermark fencing (lease below watermark → `WORKER_JOURNAL_STALE_LEASE`
  throw — A06), torn-tail-tolerant reads. Event carries `eventId`, `seq`, `at`, `type`,
  `schemaVersion: 1`, `taskId`, `causationId`, and payload with `workerId`, `attemptId`,
  `leaseGeneration`, `hostInstanceId`, `pid`, `processCreationTime`, `exitCode`, `reason`.
- `src/projection.ts` — `WorkerLifecycleProjection.rebuild(events)`: deterministic fold,
  terminal states sticky, spawn-intent entries superseded by the real worker record via
  `causationId`, terminal entries retained as tombstones (A08).
- `Win32ProcessWorkerHost` with `journalPath`: persists the spawn INTENT
  (`worker.spawn-requested`, reason spawn-intent) BEFORE `CreateProcessW`, then journals
  every registry event (`worker.running/stopping/exited/lost/reconciliation-required`)
  enriched with OS identity. Spawn failure after intent → `worker.lost` reason spawn-failed.
- `recoverFromJournal()`: after a restart, rebuilds the projection, marks every non-terminal
  entry `worker.reconciliation-required`, probes the recorded pid+creationTime via the OS,
  and applies `worker.lost` — it NEVER respawns (A07), never adopts a foreign process even if
  the pid is alive with a different creation time (A09).
- Without `journalPath`: behavior identical to G1.3, no journal file (A13).

## Acceptance evidence (real files + real processes)
- A01/A03 — `g14-journal.spec.ts` A01/A03: real cmd.exe worker through spawn→running→stopping
  →exited; journal file contains all four event types with monotonic unique seq, schemaVersion
  1, hostInstanceId, pid on real-worker events, OS-observed exitCode (1 from terminateJob,
  same as G1.2 A05). PASS.
- A02 — single writer by construction: one `WorkerJournal` instance owns the file; appends are
  chain-serialized; no other component writes worker events (registry only emits to the host's
  listener). PASS.
- A04 — projection rebuilt twice from the same journal file yields identical entries
  (`exited`, exitCode, pid) and zero pending reconciliation after a clean lifecycle. PASS.
- A05 — duplicate `eventId` append returns the original seq; file has exactly 1 line. PASS.
- A06 — lease 3 after watermark 5 throws `WorkerJournalStaleLease`; equal lease allowed. PASS.
- A07 — failure injection: journal with spawn-intent only (host "died" before create) → new
  host `recoverFromJournal()` yields exactly 1 result, state `lost`, journal gains
  `worker.reconciliation-required` + `worker.lost`, and NO `worker.running`/new process. PASS.
- A08 — after `pruneTerminal()` the projection rebuilt from the journal still shows the worker
  `exited` (tombstone); second replay identical. PASS.
- A09 — `reconcilePersisted` with a live foreign pid (own test runner) and wrong creationTime
  → `lost`, osAlive true, identityMatch false, `worker.lost` journalled. PASS.
- A13 — host without journalPath: spawn/stop unchanged, in-memory events only. PASS.
- A14 — `tsc -b` clean; `vitest run packages/subprocess/worker-host packages/subprocess/win32-process`
  = 93/93 (85 G1.3 + 8 G1.4) across 2 consecutive full runs; lint clean on touched files
  (incl. the koffi lifetime regression guard from REVIEW-23: deferred-free kept, suite green x2).
- A15 — failure-injection evidence = A07 crash-intent test + spawn-failed terminal marking.
- A10/A11/A12 — worker events use the exact envelope `BridgeJournalPoller` already consumes, so
  Board/Graph/Inspector/Observability derive worker lifecycle without a new dashboard; the
  poller is read-only, so disabling Observability cannot touch worker execution.

## Honest limits
- The journal writer is single-writer per file within one host process; cross-host concurrency
  on the SAME file is guarded by lease fencing + eventId dedup on reload, but simultaneous
  multi-host appends to one file are not designed (one host owns one journal file, matching
  the bridge single-writer model).
- Crash between `CreateProcessW` return and the first journal append is covered by the
  pre-create intent (replay → reconcile → lost via OS probe); no duplicate spawn is possible
  because recovery never spawns.
- Capability note from REVIEW-23 stands: CREATION_TIME_JOB_ASSIGNMENT_VERIFIED, not
  ABSOLUTE_CRASH_SAFE.

## Verdict requested
G1.4 acceptance A01–A15: PASS? On PASS, auto-move to G2 Structured stdio / ConPTY Adapters
(sendInput is currently WORKER_INPUT_UNSUPPORTED).
