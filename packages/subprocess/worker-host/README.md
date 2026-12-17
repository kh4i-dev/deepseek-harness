---
description: "Typed Native WorkerHost contract and ownership registry for the G4 Windows worker runtime."
kind: "package-library"
---

# @deepseek-ai/dsh-worker-host

## Summary

G1.1 slice of AXIOREN G4 (Windows Event-Driven Worker Runtime, authorized by AXIOREN-REVIEW-17 after G0 PASS). This package owns the typed WorkerHost contract and the in-memory ownership registry behind it. It performs no OS calls and owns no execution loop; the Win32 process layer in `packages/subprocess/win32-process` drives the registry from G1.2.

## Table of Contents

- [Summary](#summary)
- [Behavior](#behavior)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

## Behavior

- **Contract** — `WorkerHost` exposes `spawnWorker`, `observeWorker`, `sendInput`, `cancelWorker`, `stopWorker`, `getStatus`, `reconcileWorker`, `dispose`. Every command carries `workerId`, `attemptId` and `leaseGeneration`; stale leases are rejected before any process is touched. IDs are branded (`dsh-brand`), never bare strings.
- **Identity** — a worker's OS identity is `pid` + `processCreationTime` (FILETIME from the OS) + `hostInstanceId` + `leaseGeneration` + `runtimeAdapterId`, because Windows reuses PIDs.
- **State machine** — `WorkerRegistry` enforces `spawning → running → stopping → exited | lost | reconciling`. `exited` and `lost` are terminal: resurrection is rejected. Duplicate stop after exit is an idempotent no-op; duplicate spawn with the same lease is an idempotent no-op; a different lease on a live id is a `DuplicateWorkerError`.
- **Canonical events** — the registry emits `worker.spawn-requested`, `worker.running`, `worker.stopping`, `worker.exited`, `worker.lost`, `worker.reconciliation-required` events for mapping onto the existing journal schema. It is not a second journal.
- **Stop semantics** — `cancelWorker({ graceful: true })` stays graceful only when the worker declares `graceful-cancel`; otherwise it degrades to forced termination. Stop never means exit: terminal state requires an observed process exit.

## Model Experience

### Host worker registry

#### What the model sees

Nothing: this library defines only the host `WorkerHost` TypeScript contract and in-memory ownership registry with no tools or session injections.

#### Token effect

Zero tokens added; callers and higher-level adapters own any model-visible worker status summaries.

#### KV Cache effect

None; no model-facing prompts, prefixes, or tool schemas are registered or mutated.

## Known Limitations and Deferred Work

- The registry is in-memory per host instance; crash-safe persistence into the canonical journal is G1.4/G3 work, not this package.
- `WorkerHost` has no OS-backed implementation yet; that is G1.2/G1.3 on top of `win32-process`.
- PERSIST_AND_RECONCILE termination policy stays UNSUPPORTED until an independent supervisor exists; TERMINATE_ON_HOST_EXIT is the only supported policy.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
