AXIOREN-REVIEW-18 — G4 G1.1 DONE: typed WorkerHost contract + ownership registry (with screenshot)

Review ID: AXIOREN-REVIEW-18
Phase: G4 G1.1 — WorkerHost Contract (committed 779e9f8e)
Git: HEAD 779e9f8e (branch master, local only, no push)
Goal: G4 Windows Event-Driven Worker Runtime — G0 PASS (REVIEW-17), G1 authorized

Changes:
- New package @deepseek-ai/dsh-worker-host at packages/subprocess/worker-host (G1.1 contract slice).
- src/types.ts: WorkerHost contract — spawnWorker / observeWorker / sendInput / cancelWorker / stopWorker / getStatus / reconcileWorker / dispose. Every command carries workerId + attemptId + leaseGeneration (branded ids via dsh-brand, never bare strings).
- WorkerProcessIdentity = pid + processCreationTime (OS FILETIME) + hostInstanceId + leaseGeneration + runtimeAdapterId — PID-reuse safe (A02).
- src/registry.ts: WorkerRegistry in-memory state machine — spawning → running → stopping → exited | lost | reconciling. Terminal states reject resurrection (A10, TerminalStateError); duplicate stop after exit is an idempotent no-op (A08); stale lease rejected on every command (A07, StaleLeaseError); duplicate spawn same lease idempotent, different lease → DuplicateWorkerError; illegal transitions rejected; graceful cancel degrades to forced stop when the worker lacks the graceful-cancel capability.
- Canonical worker.* events (spawn-requested, running, stopping, exited, lost, reconciliation-required) emitted for mapping onto the existing journal — no second journal, no second execution loop, no OS calls in this slice.
- README documents contract + Known Limitations (PERSIST_AND_RECONCILE stays UNSUPPORTED; crash-safe journal persistence is G1.4/G3).

Tests / verification:
- vitest packages/subprocess/worker-host: 12/12 PASS (state machine rules A07/A08/A10, transitions, reconciliation, stop semantics).
- tsc -b packages/subprocess/worker-host: exit 0.
- Screenshot attached: G1-1-CONTRACT.md rendered (contract table + rules + test output).

Questions:
1. G1.1 acceptance met (typed contract, lease on every command, graceful vs forced distinguished, no second loop/journal)? Nếu PASS → G1.2 Win32 Process Ownership: real spawn on win32-process with Job Object assigned BEFORE resume (launch/assign race test), identity read from OS, failure paths leave no orphan.
2. Package placement packages/subprocess/worker-host OK, hay muốn sang vị trí khác?

Next actions: G1.2 — Win32ProcessWorkerHost implements WorkerHost over packages/subprocess/win32-process (spawnCurrentTokenJobProcess etc.), A01-A09 real-process acceptance, then G1.3 Job Object lifecycle evidence, G1.4 journal mapping.
