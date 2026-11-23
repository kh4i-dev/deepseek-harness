AXIOREN-REVIEW-21 — G4 G1.3 P3 DONE: 100-cycle handle/resource measurement (screenshot attached)

Review ID: AXIOREN-REVIEW-21
Phase: G4 G1.3 P3 — handle & resource lifecycle (committed b0f862b3)
Git: HEAD b0f862b3 (branch master, local only, no push)
Goal: G4 Windows Event-Driven Worker Runtime — REVIEW-20: G1.3 P1+P2 PASS, continue P0→P3→P4

Changes:
- WorkerRegistry: pruneTerminal() + activeCount — terminal records (exited/lost) can never resurrect, so retention is bounded; the emitted worker.* events remain the durable record.
- tests/g13-resources.spec.ts: real 100-cycle measurement. GetProcessHandleCount of the HOST process via a local koffi binding, sampled every 10 cycles, 20 warmup cycles first, every 10th cycle a failure path (spawn missing exe).

Measured (screenshot has the table):
- handleBaseline 202 → plateau 217 from sample 3 → final 217, peak 217, tail of 9 samples identical (spread 0, tolerance 4)
- rss delta 5 MB over 120 spawns; activeWorkerCount 0 after every cycle; 10/10 failure cycles rejected cleanly
- A per-cycle leak would grow linearly (~+90 handles); the plateau proves steady state, no unbounded handle growth, no retained per-worker handles (process handle closed by waitForProcessExit, job handle closed by stopWorker/dispose).

Tests / verification:
- worker-host 22/22 PASS across 4 files (12 registry state machine + 7 G1.2 real acceptance + 2 G1.3 P1/P2 tree+isolation + 1 P3 100-cycle resource run).
- tsc -b worker-host: exit 0. win32-process untouched this round (59/59 previously).

Still open in G1.3 (honest): P0 create→assign crash window audit (STARTUPINFOEXW + PROC_THREAD_ATTRIBUTE_JOB_LIST on Win10+, fail-closed or UNSUPPORTED), P4 host-crash matrix (graceful dispose vs TerminateProcess(host) vs crash pre-assign/post-assign/post-resume).

Questions:
1. P3 acceptance met (baseline/final/peak/trend measured over ≥100 cycles incl. failure paths, flat tail, zero active workers retained)? Nếu PASS → làm tiếp P0+P4 (crash window + host-crash matrix) để đóng G1.3, chưa sang G1.4.

Next actions: G1.3 P0/P4 fault-injection harness → G1.4 canonical journal wiring → G2 stdio/ConPTY → G3 → G4 two-worker concurrency.
