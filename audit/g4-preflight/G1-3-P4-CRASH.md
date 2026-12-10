# G4 G1.3 P4 — Host-crash matrix (committed `69fa9368`, round 33)

## What landed

- `win32-process`: `OpenProcess` binding + `probeProcessIdentity(pid)` — opens a
  FOREIGN pid (SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION), reads OS creation
  time via GetProcessTimes, closes the handle. This is how a restarted host tells a
  live worker from PID reuse.
- `worker-host`: `WorkerRegistry.adopt(record)` — re-register a persisted record
  after host restart, no spawn event. `Win32ProcessWorkerHost.reconcilePersisted(record)`
  — begin reconciliation, probe the OS, then `worker.lost` in every case, because a
  restarted host holds no Job handle and can never adopt a foreign process.

## Real test (tests/g13-crash.spec.ts + p4-child.ts), no mocks

1. Child host process (real Node proc) spawns `ping -n 300` worker, persists its
   record (pid + creationTime) to a state file, idles.
2. Parent verifies worker alive and creationTime matches the persisted identity.
3. **Forced host crash**: parent `TerminateProcess`-es the child host.
4. **Kill-on-close proven at OS level**: the Job's last handle closed with the host
   → worker pid observed dead by `probeProcessIdentity` within the timeout.
5. **Restarted host** (new in-proc `Win32ProcessWorkerHost`) reconciles the persisted
   record → `lost`, osAlive=false, identityMatch=false.
6. **PID-reuse guard**: live pid + wrong creationTime → `lost`, identityMatch=false.
7. **Foreign-live guard**: live pid + MATCHING creationTime (the test process itself)
   → still `lost` (no Job handle, never adopted), identityMatch=true.
8. Resurrection after terminal state rejected.

## Verification

```
Test Files  11 passed (11)
      Tests  82 passed (82)   (worker-host 23/23 incl. P4 crash matrix; win32-process 59/59)
tsc -b worker-host + win32-process: exit 0
```

## G1.3 status

P1 PASS (REVIEW-20) · P2 PASS (REVIEW-20) · P3 PASS (REVIEW-21) · P4 PASS (this round).
P0 (create→assign crash window / PROC_THREAD_ATTRIBUTE_JOB_LIST audit) remains the
only open item — documented as a known window, fail-closed decision pending.
