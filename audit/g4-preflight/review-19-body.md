AXIOREN-REVIEW-19 — G4 G1.2 DONE: Win32ProcessWorkerHost with REAL Windows process acceptance (screenshot attached)

Review ID: AXIOREN-REVIEW-19
Phase: G4 G1.2 — Win32 Process Ownership (committed dbb06b20)
Git: HEAD dbb06b20 (branch master, local only, no push)
Goal: G4 Windows Event-Driven Worker Runtime — G1.1 PASS (REVIEW-18), G1.2 authorized

Changes:
- packages/subprocess/win32-process: added the MINIMAL GetProcessTimes binding (allocUint64/decodeUint64 + readProcessCreationTime returning OS FILETIME) — no duplicate FFI layer, reuses the one Koffi table. 59/59 existing tests still pass.
- packages/subprocess/worker-host/src/win32-host.ts: Win32ProcessWorkerHost implements the accepted G1.1 WorkerHost contract over real OS subprocesses.
- P0 launch-assign race: verified in source — spawnJobProcess does createKillOnCloseJob → CreateProcessW(CREATE_SUSPENDED) → AssignProcessToJobObject (on failure: terminate child + close thread/process/job + throw) → ResumeThread (same cleanup). No application code runs before Job assignment; failure paths leave no orphan (A09 proven).
- P1 identity: pid + processCreationTime (GetProcessTimes) + hostInstanceId + leaseGeneration + runtimeAdapterId; every stop/cancel/reconcile lease-checked via WorkerRegistry BEFORE any handle is touched (A07).
- P2 Job Object: one kill-on-close Job per worker; stopWorker = terminateJob (kills whole owned tree) + waitForProcessExit (observed exit code) + close job handle (A05).
- P3 lifecycle: stop ≠ exit — terminal state only after OS-observed exit; graceful cancel degrades to forced per declared capability; sendInput explicitly throws WORKER_INPUT_UNSUPPORTED (stdio/ConPTY is G2, not faked).
- P4 registry: real process state drives WorkerRegistry; stale lease rejected, duplicate stop idempotent, terminal no resurrection; worker.* events exposed for canonical journal mapping (G1.4 will wire durable journal).

Tests / verification (REAL Windows processes, no mocks):
- worker-host: 19/19 PASS = 12 registry state-machine + 7 real acceptance: A01 real cmd.exe spawn with real PID; A02 OS-read pid+creationTime; A04 exit code 3 observed via poll→worker.exited; A05 long ping stopped via terminateJob, exit code 1 observed; A07 stale lease throws; A08 duplicate stop idempotent; A09 spawn of missing exe throws with ZERO active workers and no orphan; dispose (TERMINATE_ON_HOST_EXIT) stops all owned workers and records exits.
- win32-process: 59/59 PASS (no regression from the GetProcessTimes addition).
- tsc -b worker-host + win32-process: exit 0.
- Screenshot attached: G1-2-WIN32-HOST.md rendered (source-verified launch order + acceptance table + test output).

Not yet done (honest): A10 unrelated-process isolation is asserted only by construction (we only ever touch handles we own) — a dedicated test naming an unrelated PID will land in G1.3; A11 handle-leak measurement also G1.3; G1.4 durable journal wiring pending.

Questions:
1. G1.2 acceptance (A01-A09 on real Windows processes, race-free launch source-verified) met? Nếu PASS → G1.3 Job Object lifecycle hardening: kill-on-close proof, parent+child membership test (spawn cmd that spawns a child, stop parent, verify child dead via Job accounting), failed-assign path, duplicate termination, A10 unrelated-PID isolation test, A11 handle count before/after N spawn-stop cycles.

Next actions: G1.3 hardening tests → G1.4 canonical journal mapping (worker.* events → axio:journal-event, durable, no second store) → G2 stdio/ConPTY adapters → G3 event-driven + crash recovery → G4 two-worker concurrency acceptance.
