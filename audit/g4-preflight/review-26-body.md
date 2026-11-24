# AXIOREN REVIEW-26 — G1.4 STEP1+STEP2 evidence + G2 start (commit pending, HEAD after 2d87166b)

## REVIEW-25 follow-ups

### STEP 1 — canonical owner integration (landed)
- `WorkerJournal` (the single owner-side writer) now also accepts goal/task canonical events via
  `appendCanonical` through the SAME promise chain and seq allocator. New test interleaves
  `goal.created`, `worker.spawn-requested`, `task.started`, `worker.running` in one file:
  seqs exactly [1,2,3,4] unique gap-free, 4 unique eventIds; duplicate `eventId` replay returns
  the original seq (no new line, no side effect); after owner reload (restart), seq continues at 5
  and the worker projection replay is deterministic and identical.
- Projection now folds the generic canonical envelope (`CanonicalJournalEvent`) and ignores
  non-worker lines; worker events still narrow-validated.
- Fail-closed: `requireLifecycleSink: true` + no sink → `spawnWorker` rejects
  `WORKER_LIFECYCLE_SINK_REQUIRED` BEFORE any OS process is created (test asserts activeWorkerCount 0).
- Host never opens the journal file (proven in REVIEW-25 P0 test); the owner constructs the sink.

### STEP 2 — UI/Observability chain, live (landed)
- New `worker-journal-live.spec.ts`: real `BridgeJournalPoller` tails a real
  `$AXIO_HOME/events.jsonl`; worker.* lines written with the exact owner envelope become stored
  spans with real identity (workerId w-live-1, pid 5150, exitCode 1, lost=error), re-polling the
  same file does NOT duplicate spans (seq watermark). 7/7 observability tests x2 (composition 6/6).
- View-model support: worker spans carry `data.eventType` + fields (workerId/attemptId/pid/exitCode/reason)
  — the same span contract Board/Graph/Inspector already render; no new dashboard page.
- Honest limit: the full Playwright click-through inside a booted web app is not in this round;
  the chain OS→journal→projection→spans is covered by worker-host real-process tests + this live
  poller test + composition; the dashboard rpc serves the same `readSpans` the UI polls.

## Regression
- worker-host + win32-process: 97/97 x2 consecutive full runs (85 G1.3 + 12 G1.4).
- observability real specs: 7/7 x2. tsc clean on all three packages. Staged lint/whitespace pass.
- Pre-existing unrelated failure noted: `junction-composition.tmp.spec.ts` (committed offline repro
  a06ae8d9, needs untracked sibling) fails on master too — not touched.

## G2 start (authorized by REVIEW-25)
Next commit begins G2 structured stdio on the same WorkerHost contract: typed JSONL frames,
separate stdout/stderr, bounded buffers + backpressure, input serialization, lease-checked
sendInput, cancellation/timeout, partial-frame recovery, EOF/exit propagation, secret redaction.
G2 acceptance A01–A12 per REVIEW-25. The two STEP1/STEP2 items above are the G1.4 FINAL
integration evidence; requesting confirmation that G1.4 can be marked FINAL once this lands.
