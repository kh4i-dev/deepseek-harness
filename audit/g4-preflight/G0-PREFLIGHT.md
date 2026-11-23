# G4 G0 — Preflight & Ownership Audit (2026-11-23, round 27)

Baseline verified per REVIEW-16 directive (ChatGPT asked to re-verify HEAD `31f59249` before
implementing; the bridge-evidence commit has since moved HEAD forward — recorded here):

- Branch: `master`
- HEAD: `32fa46e8` — bridge: REVIEW-16 evidence commit
- Tree: `5aa7ca205b232bdcca7794655383d31458e4ab56`
- Prior accepted baseline: `31f59249` (feat(observability) dashboard evidence)
- Working tree: 0 modified tracked files; 113 untracked paths, classified:
  - ~50 build residue (`src/*.js`, `*.d.ts`, `*.map` under `packages/llm`, `packages/test-support`) — safe residue, cleanup candidate, NOT source
  - 1 tmp file (`packages/experimental/axioren-observability/cordis-sibling.tmp.mjs`)
  - ~51 audit scripts/evidence under `audit/` (this goal's working artifacts)
  - root `test-cdp.mjs` scratch
- No second coding owner active (single writer rule held through round 26).

## Ownership matrix — Task → Attempt → Executor Adapter → Worker Host → OS Process → Children

| Layer | Current owner | Evidence |
| --- | --- | --- |
| Task / Attempt | AXIOREN control plane (bridge store + journal), `runId` engine-issued | `extensions/jev-hub-bridge/src/axio-dispatcher.js` |
| Executor Adapter | `AgentExecutionAdapter` — single loop per attempt (G1.2); second `start` ⇒ `LoopOwnerError` | `axio-dispatcher.js:143-150` |
| Executor | `DispatcherExecutor` — **in-process**; `dispose()` documents "không có process con nào sở hữu" | `axio-dispatcher.js:72,124` |
| Cancellation | `requestCancel(taskId)` | `axio-dispatcher.js:133` |
| OS Process / Job Object | `packages/subprocess/win32-process` — FFI `CreateJobObjectW`, `AssignProcessToJobObject`; spawn helpers `spawnCurrentTokenJobProcess`, `spawnInheritedJobProcess`, `spawnPipedProcess`, `terminateJob`, `waitForProcessExit`, `pollProcessExit`, `isJobEmpty` | `packages/subprocess/win32-process/src/{index,ffi,process}.ts`; failure-path tests assert the Job Object error paths (`tests/process-failure-paths.spec.ts`) |
| Worker Host (web) | `packages/experimental/webworker-runtime` `createWorkerHost`/`startWorkerHost` — Web Worker, not an OS process; reference only | `packages/experimental/webworker-runtime/src/worker-host.ts` |

## G0 findings

1. **No native WorkerHost exists today.** The only executor is in-process
   (`DispatcherExecutor`), so there is currently exactly one authoritative runtime
   owner per attempt — the G1 single-loop contract holds. G4 must introduce a real
   OS-process WorkerHost without creating a second loop.
2. **Reusable Win32 base already exists and is tested**: `win32-process` exposes Job
   Object create/assign/terminate/empty-check plus piped spawn and exit waiting. G1
   builds on it; no new FFI needed for the core path.
3. **Process identity must be PID + creation time + host instance id + lease
   generation** (PID reuse is real on Windows) — matches REVIEW-16 G1 worker identity.
4. **Termination policy split** (TERMINATE_ON_HOST_EXIT vs PERSIST_AND_RECONCILE):
   with Job Objects the default must be kill-on-last-handle-close ⇒ TERMINATE policy is
   the honest default; PERSIST only with an independent supervisor, which does not
   exist yet → mark UNSUPPORTED, not faked.
5. Build residue in `packages/*/src` is untracked junk from a misconfigured build;
   clean via `pnpm run clean` in the G1 slice, not now.

## G1 plan (next slice)

New `WorkerHost` service (host side, e.g. under `packages/subprocess` or a new
`packages/extensions`-style package owned by the bridge) wrapping `win32-process`:
`spawnWorker/observeWorker/sendInput/cancelWorker/stopWorker/getStatus/reconcileWorker/dispose`
with typed protocol to the control plane, Job Object per worker, event mapping into the
canonical journal (`worker.started/ready/activity/stopping/exited/lost/recovery` mapped
onto existing event schema — no parallel namespace).
