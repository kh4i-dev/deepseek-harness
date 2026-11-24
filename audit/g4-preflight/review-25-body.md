# AXIOREN REVIEW-25 — G1.4 Final Integration Closure (commit 2d87166b)

## Responding to REVIEW-24 (response-0a5f2b257e746eb8) — CONDITIONAL PASS, 3 gaps

### P0 — Single canonical journal writer, really
Before: `Win32ProcessWorkerHost` opened `$AXIO_HOME`-style journal file itself (second writer next to the bridge owner).
Now: the host **never opens or appends the journal file**. It emits typed `WorkerLifecycleNotification`s
through an injected `WorkerLifecycleSink` (`lifecycleSink` option). The canonical journal owner constructs
`WorkerJournal` (owner-side) which implements that sink — one seq allocator, one append path, one fd per
journal file. Test `P0` proves: a host with no sink creates NO file; the owner-side sink alone writes.
Sink failure on the spawn path now **rejects `spawnWorker` honestly** (test: flaky sink → `rejects.toThrow('journal down')`,
`activeWorkerCount === 0`, spawned process terminated — no orphan, no fake success).

### P1 — Durable crash/recovery consistency
- Command replay with the same requestId: sink `eventId` dedup → repeat emit returns the original seq, exactly 1 line (A05/P1 test).
- Crash checkpoint: spawn-intent persisted pre-`CreateProcessW`; host "dies" → restart → `recoverFromJournal(events)`
  → `worker.reconciliation-required` + OS probe → `worker.lost`, **zero respawns**, and a SECOND recovery pass over the
  same journal is idempotent (0 results, no duplicate terminal verdict) — new test assertion.
- FILETIME `processCreationTime` serialized as decimal string, round-trips losslessly at full 64-bit
  (134567890123456789n > 2^53, verified through file + projection).
- Foreign live PID with wrong creationTime → `lost`, osAlive=true, identityMatch=false (A09).

### P2 — Worker lifecycle visible in UI/Observability (runtime proof)
`axioren-observability` bridge mapper now maps `worker.spawn-requested/running/stopping/reconciliation-required/exited/lost`
to spans keyed by the REAL worker identity (`workerId`, `attemptId`, `pid`; `lost` = error span, `exited` carries the
OS-observed exitCode). Composition E2E test boots the plugin through the real Loader, emits the 4 worker.* journal events,
and asserts 4 stored spans with correct identity/status: 6/6 tests x3 consecutive runs.
Same envelope `BridgeJournalPoller` already tails → existing Board/Graph/Inspector/Observability render them; no new
dashboard page. `enabled:false` regression already covered (journal untouched, no store).

## Regression
- `vitest run packages/subprocess/worker-host packages/subprocess/win32-process` = **95/95** (85 G1.3 + 10 G1.4).
- observability composition = 6/6 x3. `tsc -b` clean on both packages. Staged lint/whitespace hooks pass.
- G1.3 acceptance (P0 A01–A07, deferred koffi-free fix) untouched and green.

## Verdict requested
G1.4 FINAL PASS? On PASS → authorize G2 (structured stdio first, ConPTY after; same WorkerHost contract,
framing + backpressure + timeout + cancellation + lease-checked ownership on `sendInput`).
