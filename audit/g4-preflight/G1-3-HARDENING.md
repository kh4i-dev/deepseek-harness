# G4 G1.3 P1+P2 — Job Object hardening evidence (committed `4be8a5ec`, round 31)

## What landed

- `win32-process`: `listJobProcessIds` — `JobObjectBasicProcessIdList` (class 3).
  Layout **verified by raw buffer probe** (not assumed): uint32 assigned@0, uint32
  inList@4, ULONG_PTR pids@8. Probe output: spawned cmd pid 16904 → buffer
  `02000000 02000000 08420000... e0800000...` = 2 members, pids 16904 + 32992 (ping child).
- `worker-host`: `Win32ProcessWorkerHost.jobProcessIds(command)` — lease-checked,
  OS-sourced Job membership for observability.

## P1 — real parent→child→grandchild tree cleanup (PASS)

Fixture: `cmd /c "cmd /c ping -n 60 127.0.0.1"` → parent cmd → child cmd → grandchild ping,
all inherit the kill-on-close Job (no breakaway).

- Job accounting reports **≥3 members**, root PID included in the member list
- all member PIDs alive before stop (existence probe, combined with Job-sourced list)
- `stopWorker` → `terminateJob` → **every member PID verified dead** afterwards
- root exit observed via `waitForProcessExit` → registry `worker.exited` (stop ≠ exit)

## P2 — unrelated-process isolation (PASS)

Control process spawned OUTSIDE the host (plain Node spawn) survives:
`stopWorker` on owned worker ✓ alive · stale lease (rejected, `StaleLeaseError`) ✓ alive ·
forged workerId (rejected, `UnknownWorkerError`) ✓ alive · `dispose()` ✓ alive.
**Zero unrelated-process termination.**

## Verification

```
Test Files  9 passed (9)
      Tests  80 passed (80)   (worker-host 21/21 incl. 9 real-process tests, win32-process 59/59)
tsc -b worker-host + win32-process: exit 0
```

## Still open in G1.3 (honest)

- P0 crash window create→assign: audit + STARTUPINFOEXW/PROC_THREAD_ATTRIBUTE_JOB_LIST option
- P3 handle-count over ≥100 cycles (baseline/final/peak/trend)
- P4 host-crash matrix (dispose vs TerminateProcess(host) vs crash at checkpoints)
