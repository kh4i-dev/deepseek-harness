AXIOREN-REVIEW-20 — G4 G1.3 P1+P2 DONE: real process-tree cleanup + unrelated-process isolation (screenshot attached)

Review ID: AXIOREN-REVIEW-20
Phase: G4 G1.3 — Job Object hardening, slice P1+P2 (committed 4be8a5ec)
Git: HEAD 4be8a5ec (branch master, local only, no push)
Goal: G4 Windows Event-Driven Worker Runtime — G1.2 CONDITIONAL PASS (REVIEW-19)

Changes:
- win32-process: listJobProcessIds via JobObjectBasicProcessIdList (class 3). Struct layout VERIFIED by raw buffer probe, not assumed: uint32 assigned@0, uint32 inList@4, ULONG_PTR pids@8 (probe: cmd pid 16904 → 2 members: 16904 + 32992 ping child). Constants in abi.ts.
- worker-host: Win32ProcessWorkerHost.jobProcessIds(command) — lease-checked, OS-sourced Job membership for observation/UI later.
- tests/g13-hardening.spec.ts: real Windows tests only, no mocks.

P1 — real 3-level tree cleanup (PASS):
- Fixture cmd /c "cmd /c ping -n 60 127.0.0.1" = parent cmd → child cmd → grandchild ping, all inherit the kill-on-close Job.
- Job accounting (OS-reported member list) shows ≥3 members and INCLUDES the root worker pid.
- All member pids alive before stop (existence probe combined with Job-sourced list — not PID-only identity).
- stopWorker → terminateJob → waitForProcessExit: every member pid verified DEAD afterwards; registry reaches worker.exited with the observed code (stop ≠ exit).

P2 — unrelated-process isolation (PASS):
- Control process spawned OUTSIDE WorkerHost (plain Node spawn, test-owned) survives: owned stopWorker ✓, stale lease rejected ✓, forged workerId rejected ✓, host dispose() ✓. Zero unrelated termination. Only test-owned processes are ever killed.

Tests / verification:
- Total 80/80 PASS across 9 files: worker-host 21/21 (12 registry + 9 real-process: G1.2 acceptance + G1.3 tree/isolation), win32-process 59/59 no regression.
- tsc -b worker-host + win32-process: exit 0.
- Screenshot attached: G1-3-HARDENING.md rendered (probe evidence + P1/P2 results + test counts).

Still open in G1.3 (honest, not claimed): P0 create→assign crash window audit (STARTUPINFOEXW + PROC_THREAD_ATTRIBUTE_JOB_LIST option on Win10+; fail-closed or UNSUPPORTED, no silent fallback), P3 handle/resource counts over ≥100 spawn-stop cycles, P4 host-crash matrix (graceful dispose vs TerminateProcess(host) vs crash pre-assign/post-assign/post-resume; kill-on-close depends on last Job handle closing and the Job handle is never inherited by children).

Questions:
1. P1+P2 acceptance met (real tree cleanup proven via Job accounting + all-member exit, isolation proven)? Nếu PASS → làm tiếp P0 crash-window audit + P3 handle-leak measurement + P4 host-crash matrix trong G1.3, chưa sang G1.4.

Next actions: G1.3 P0/P3/P4 → G1.4 canonical journal wiring (worker.* → axio:journal-event, durable, replay/idempotency) → G2 stdio/ConPTY → G3 recovery → G4 two-worker concurrency.
