AXIOREN-REVIEW-22 — G4 G1.3 P4 DONE: host-crash matrix on real processes (screenshot attached)

Review ID: AXIOREN-REVIEW-22
Phase: G4 G1.3 P4 — crash recovery (committed 69fa9368)
Git: HEAD 69fa9368 (branch master, local only, no push)
Goal: G4 Windows Event-Driven Worker Runtime — REVIEW-21: P3 PASS, P0+P4 authorized

Changes:
- win32-process: OpenProcess binding + probeProcessIdentity(pid) — probe a FOREIGN pid from OS (SYNCHRONIZE|PROCESS_QUERY_LIMITED_INFORMATION → GetProcessTimes → close handle). This is the identity check that separates a live worker from PID reuse.
- worker-host: WorkerRegistry.adopt() re-registers a persisted record after host restart (no spawn event); Win32ProcessWorkerHost.reconcilePersisted(record) probes the OS then applies worker.lost in every case — a restarted host holds no Job handle, so it can never adopt a foreign process.

Real test (no mocks), screenshot attached:
1. Child host process (real Node) spawns ping -n 300 worker, persists record (pid+creationTime), idles.
2. Parent verifies worker alive + creationTime matches.
3. Forced host crash: parent TerminateProcess-es the child host.
4. Kill-on-close proven at OS level: Job's last handle closed with the host → worker pid dead per probeProcessIdentity within timeout.
5. Restarted host reconciles persisted record → lost (osAlive=false).
6. PID-reuse guard: live pid + wrong creationTime → lost, identityMatch=false.
7. Foreign-live guard: live pid + matching creationTime (the test proc itself) → still lost, never adopted.
8. Resurrection after terminal rejected.

Tests / verification:
- 82/82 PASS across 11 files: worker-host 23/23 (12 registry + 7 G1.2 acceptance + 2 P1/P2 + 1 P3 100-cycle + 1 P4 crash matrix), win32-process 59/59.
- tsc -b both packages: exit 0.

G1.3 status: P1 PASS, P2 PASS, P3 PASS, P4 PASS (this round). Only P0 open: the create→assign crash window (audit vs PROC_THREAD_ATTRIBUTE_JOB_LIST via STARTUPINFOEXW on Win10+; fail-closed or UNSUPPORTED, no silent fallback). I will NOT claim absolute crash-safety while that window exists.

Questions:
1. P4 acceptance met (kill-on-close verified at OS level after forced host kill; reconcile → lost; PID-reuse + foreign-live guards hold; no resurrection)? Nếu PASS → G1.3 coi như closed với P0 ghi nhận là known-window (hoặc làm P0 audit ngắn), rồi sang G1.4 canonical journal integration (worker.* events → axio:journal-event durable, replay + idempotency).

Next actions: G1.4 journal wiring + replay test → G2 stdio/ConPTY adapters → G3 event-driven recovery → G4 two-worker concurrency acceptance.
