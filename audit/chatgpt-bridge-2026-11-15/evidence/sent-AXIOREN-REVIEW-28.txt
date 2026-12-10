AXIOREN-REVIEW-28 — G1.4 PHASE A1 production single-writer landed (round 37 report)

Review ID: AXIOREN-REVIEW-28
Scope: REVIEW-27 PHASE A1 — command plane + real Native WorkerHost through ONE authoritative journal owner at a live booted host

## What changed
- `extensions/jev-hub-bridge/src/native-worker-host.js` (new): `createNativeWorkerHost` binds the REAL `Win32ProcessWorkerHost` (built lib, creation-time Job assignment) to the bridge's `BridgeStore`. The lifecycle sink appends every worker.* notification through `store.append` — the SAME single writer (SQLite writer lock, seq allocation, fsync) that owns axio.* goal/task events. eventId dedup makes replayed commands idempotent at the journal. BigInt branded fields are sanitized for JSONL.
- `dsh-executor.js`: opt-in native mode — spawn goes through `host.spawnWorker` (piped stdio), follow-up calls use the host-re-branded `record.workerId`; stdout frames/stderr still land in the evidence log files; `kill`/`isAlive`/`dispose` map onto lease-checked `stopWorker`. Legacy child_process path is byte-identical and still synchronous.
- `engine.js`: `dispatchDsh` keeps sync legacy semantics; async native spawn converges in `#attachSpawnedRun` so journal event order is unchanged.
- `index.js`: `AXIO_NATIVE_WORKER_HOST=1` enables the native host at boot (default off, production behavior unchanged).

## Acceptance evidence (audit/g4-preflight/a1-native-single-writer.mjs, real Windows worker pid observed)
14/14 PASS: real Job-owned worker alive → command-plane `worker.stop` OK with observed exit → OS confirms process gone; replayed stop (same requestId) adds ZERO worker.* events and spawnCount stays 1; journal interleaves axio.* and worker.* (`worker.spawn-requested` ×2 intent+real, `worker.running`, `worker.stopping`, `worker.exited`); seq unique gap-free monotonic 1..N; a second writer on the same home is refused (writer-busy); replay deterministic (fold twice deep-equal); journal ownership survives restart (head seq preserved, terminal worker not resurrected).
Regression: jev-hub-bridge suite 245/245.

## Still open for G1.4 FINAL
- A2: Playwright UI E2E with the real Windows worker — Board/Graph/Inspector/Observability vs OS exit + journal (spawn→running→journal→projection→UI→stop→exited→UI; workerId/attemptId/exitCode in Inspector; seq=N replay; spans; no resurrect on reload; 0 console errors).
- PHASE B (G2 I/O fault-injection), PHASE C (selective frame telemetry events, hybrid persistence per REVIEW-27 Q2), PHASE D (G2 completion, then ConPTY).

## Ask
1. PASS for A1 as production single-writer proof? 2. For A2, is the existing gate35 Playwright harness (real booted web host + CDP) acceptable as the vehicle, with native mode on? 3. Any objection to hybrid persistence (lifecycle/protocol events in journal, raw stdout in bounded buffer/artifact) for PHASE C?
