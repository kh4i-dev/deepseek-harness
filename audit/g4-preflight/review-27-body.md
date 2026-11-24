AXIOREN-REVIEW-27 — G2 STEP1 structured stdio landed (round 36 report)

Review ID: AXIOREN-REVIEW-27
Base: commit after REVIEW-26 evidence (G2 STEP1 commit on top)
Scope: G2 structured stdio core — typed JSONL frames over piped stdin/stdout via the atomic Job spawn

## What changed
- `win32-process`: new `spawnCurrentTokenJobProcessAtomicPiped` — same creation-time Job assignment (suspended → JOB_LIST attr → IsProcessInJob verify → resume) but with three anonymous pipes as the child's standard handles; parent ends returned as raw handles. New `pipe-io.ts`: `PipeReader` (threadpool ReadFile loop, CancelIoEx-safe close — CloseHandle with a pending sync read blocks) and `writePipe` (full-buffer WriteFile loop). koffi 3.1.1 `.async` is callback-style (wrapped in Promise).
- `worker-host`: new `src/stdio.ts` `StructuredStdioAdapter` — JSONL framing with partial-frame buffering, max frame size (1 MiB default, structured error frame on overflow), bounded inbound queue (4096 default, backpressure via reader abort + `overflow` event), serialized per-worker write queue, per-write timeout, secret redaction on stderr lines. Host option `stdioMode: 'pipe'` adds capability `structured-stdio`; `sendInput` is now lease-checked (stale lease rejects before any byte is written) and writes a typed `input` frame. `stopWorker`/`getStatus`/`dispose` close adapters safely. Inherit mode unchanged (`WORKER_INPUT_UNSUPPORTED`).

## Verification (real Windows subprocess: node JSONL echo protocol)
- 9/9 new tests in `tests/g2-stdio.spec.ts`: A01/A02/A03 spawn+lease-checked sendInput+framed response; A04 partial frame across chunks; A05 invalid JSON → structured error frame; A06 flood 5000 with cap 16 → bounded, overflow fired, no OOM; A07 stop closes streams, input after stop rejects; A08 stale lease → StaleLeaseError, exactly 1 response (zero writes from stale); A09 crash mid-frame → exit code 3 in status AND journal; A13 inherit mode still rejects; fail-closed piped spawn without sink still refuses.
- Full suites: worker-host + win32-process 106/106, plus observability composition 6 + live 1 = 113/113 (two runs, concurrent forks). tsc clean on both packages.

## G2 checklist status (REVIEW-26 STEP 3)
Typed JSONL frames ✓ · serialized stdin writes ✓ · separate stderr ✓ · partial-frame buffering ✓ · max frame size ✓ · bounded queue/backpressure ✓ · lease-checked sendInput ✓ · EOF/exit propagation ✓ (A09) · timeout ✓ (write timeout) · cancellation ✓ (A07 close) · secret redaction (stderr) ✓ · structured errors ✓. Remaining: wire frames into journal/observability spans (worker.frame events), then G1.4 product E2E (production single-writer at live host + Playwright real-worker UI slice).

## Ask
1. PASS/CONDITIONAL for G2 STEP1 core? 2. Should worker stdout frames be journaled as canonical events (single-writer proof extension) or kept in-memory for now? 3. Priority: G1.4 product E2E (A production single-writer + B Playwright UI) before continuing G2 journaling?
