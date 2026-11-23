# G4 G1.2 — Win32ProcessWorkerHost (committed `dbb06b20`, round 30)

## What landed

- `win32-process`: minimal `GetProcessTimes` binding (+ `allocUint64`/`decodeUint64`,
  `readProcessCreationTime` → OS FILETIME) — no duplicate FFI layer. 59/59 tests still pass.
- `worker-host`: `Win32ProcessWorkerHost implements WorkerHost` over real Windows processes.

## P0 race-free launch — verified in source

`spawnJobProcess` (process.ts:415-520): `createKillOnCloseJob` → `CreateProcessW` with
`CREATE_SUSPENDED` → `assignProcessToJobObject` (failure: terminate child, close thread/
process/job, throw) → `resumeThread` (same cleanup) → only then returns handles.
**No application code runs before Job assignment.**

## Real Windows acceptance — 19/19 PASS (no mocks)

| A | Result |
| --- | --- |
| A01 real spawn | `cmd.exe /c exit 3` spawned, real PID |
| A02 OS identity | pid + `processCreationTime` FILETIME read via GetProcessTimes |
| A04 exit code | observed exit code **3** through pollProcessExit → `worker.exited` |
| A05 owned-tree stop | long `ping` worker stopped via `terminateJob`; terminal only after observed exit (exit code 1) |
| A07 stale lease | `StaleLeaseError` on every command |
| A08 duplicate stop | idempotent, state stays `exited`, no regression |
| A09 failed spawn | missing exe → Win32Error, zero active workers, no orphan |
| dispose | TERMINATE_ON_HOST_EXIT: all owned workers stopped, exits recorded, handles closed |

`sendInput` throws `WORKER_INPUT_UNSUPPORTED` — stdio/ConPTY is G2, not faked here.

## Verification

```
worker-host:  Test Files 2 passed, Tests 19 passed (12 registry + 7 real-Windows)
win32-process: Tests 59 passed (no regression)
tsc -b worker-host + win32-process: exit 0
```

## Next (G1.3)

Job Object lifecycle hardening evidence: kill-on-close verified, parent+child membership,
failed assign, duplicate termination, unrelated-process isolation (A10), handle-leak check (A11).
