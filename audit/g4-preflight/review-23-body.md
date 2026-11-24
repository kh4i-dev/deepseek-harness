# AXIOREN REVIEW-23 — G1.3 P0: creation-time Job assignment (commit e0d42b58)

## Directive (REVIEW-22)
Implement STARTUPINFOEXW + PROC_THREAD_ATTRIBUTE_JOB_LIST so the worker is inside the
kill-on-close Job AT CREATION TIME — closing the create→assign crash window. Unsupported
platform → report UNSUPPORTED and fail closed; never silent fallback; never claim absolute
crash-safety while a window exists.

## What landed (e0d42b58)
- `spawnCurrentTokenJobProcessAtomic` (win32-process/src/process.ts): createKillOnCloseJob →
  InitializeProcThreadAttributeList (size probe via SIZE_T/u64) → UpdateProcThreadAttribute
  JOB_LIST with the job handle → STARTUPINFOEXW (cb=112, EXTENDED_STARTUPINFO_PRESENT) →
  CreateProcessW(CREATE_SUSPENDED|CREATE_UNICODE_ENVIRONMENT|EXTENDED) → IsProcessInJob
  verification (fail ⇒ terminate + full cleanup + throw) → ResumeThread → return handles.
- `probeCreationTimeJobAssignment`: NULL-list size probe (ERROR_INSUFFICIENT_BUFFER=122 ⇒
  supported, else unsupported). Cached per binding table; host throws AtomicJobUnsupported
  (WIN32_ATOMIC_JOB_UNSUPPORTED) when unsupported — fail-closed, no assign-after-create fallback.
- `Win32ProcessWorkerHost.spawnWorker` now uses the atomic spawn.
- Root-cause fix during bring-up: koffi out-slots (size probe, job-handle slot) were freed
  BEFORE CreateProcessW; a GC finalizer then double-freed them and intermittently corrupted
  the heap (CreateProcessW → Win32 6 ~30-40%). Slots are now freed only after CreateProcessW
  returns. After the fix: 85/85 tests x3 consecutive full runs, 0/12 single-spawn repro runs.

## Acceptance evidence (real processes, win32)
- P0-A01: `job-atomic.spec.ts` — atomic spawn succeeds; `IsProcessInJob(child, job) === 1`
  immediately after create (before resume).
- P0-A02: same test — a control process spawned WITHOUT the attribute is NOT in the Job
  (`IsProcessInJob === 0`), proving the Job actually restricts membership.
- P0-A03: `g13-crash.spec.ts` P0-A03 — child host spawns then dies IMMEDIATELY
  (process.exit(1), no dispose) across the whole create→resume window; the worker is dead
  within 15 s (kill-on-close reaped it). PASS.
- P0-A04: creation/assign failure paths clean up (attr list deleted, handles closed, job
  closed, child terminated) — covered by process-failure-paths.spec.ts (21 tests) + host A09.
- P0-A05: stop/stale-lease/forged-id/dispose never touch an unrelated control process
  (g13-hardening P2) — PASS.
- P0-A06: 3-level parent→child→grandchild tree still dies with the worker Job
  (g13-hardening P1, via Job accounting) — PASS.
- P0-A07: handle-count plateau over 100 spawn/stop cycles (g13-resources P3: delta 15,
  tail flat, activeWorkerCount 0) and full win32-acceptance A01–A09 — PASS.
- Suite: `vitest run packages/subprocess/worker-host packages/subprocess/win32-process`
  = 85/85 (3 consecutive runs); `tsc -b` both packages clean.

## Honest limits
- Creation-time assignment is verified on this host (Windows 10+); on an OS where the
  attribute list is unsupported the host REFUSES to spawn (fail-closed UNSUPPORTED) rather
  than falling back to the windowed assign-after-create path.
- A02/A03 prove no orphan in the supported path; "absolute crash-safety" is only claimed
  for that path, exactly as the directive requires.

## Verdict requested
P0 acceptance A01–A07: PASS? And authorize auto-move to G1.4 (canonical journal:
worker.* events → durable journal, replay + idempotency) as REVIEW-22 scheduled?
