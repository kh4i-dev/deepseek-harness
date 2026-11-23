# G4 G1.1 — Typed WorkerHost Contract (committed `779e9f8e`, round 29)

Package: `@deepseek-ai/dsh-worker-host` at `packages/subprocess/worker-host`

## Contract (G1.1 acceptance)

| Method | Lease-checked | Notes |
| --- | --- | --- |
| spawnWorker | yes | registers worker, emits `worker.spawn-requested` |
| observeWorker / getStatus | yes | read-only projection |
| sendInput | yes | typed input to owned worker |
| cancelWorker | yes | graceful only with `graceful-cancel` capability, else forced |
| stopWorker | yes | stop ≠ exit; terminal only on observed exit |
| reconcileWorker | yes | spawning/running/stopping → `reconciling` → running/exited/lost |
| dispose | — | TERMINATE_ON_HOST_EXIT: stops every owned worker |

## Identity (A02)

`pid` + `processCreationTime` (OS FILETIME) + `hostInstanceId` + `leaseGeneration` + `runtimeAdapterId` — PID reuse safe. All ids branded via `dsh-brand`.

## State machine rules proven by tests (12/12 PASS)

- **A07** stale lease rejected on every command (`StaleLeaseError`)
- **A08** duplicate stop after exit = idempotent no-op, no event, no regression
- **A10** terminal states (`exited`, `lost`) reject resurrection (`TerminalStateError`)
- duplicate spawn, same lease = idempotent; different lease = `DuplicateWorkerError`
- illegal transitions rejected (`IllegalWorkerTransition`)
- canonical `worker.*` events emitted for journal mapping — **no second journal, no second loop**

## Verification

```
Test Files  1 passed (1)
      Tests  12 passed (12)
tsc -b packages/subprocess/worker-host → exit 0
```

## Next (G1.2)

Win32 process ownership on top of `packages/subprocess/win32-process`: real spawn with Job Object assignment before resume (launch/assign race), identity from OS, failure paths leave no orphan.
