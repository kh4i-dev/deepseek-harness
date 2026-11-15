---
kind: upgrade-guide
description: AXIOREN bridge rejects invalid task graphs, unobserved reviews, inconsistent logs and CLI commands without explicit execution authority.
---

# AXIOREN bridge execution and recovery

English | [中文](guide.zh.md)

## Change

The experimental `jev-hub-bridge` validates all task names, write specifications and dependencies before admission. Duplicate names, missing dependencies and cycles return HTTP 422 without launching workers. Dependent tasks wait for verified prerequisites. `AXIO_MAX_WORKERS` limits concurrent workers; tasks sharing the DSH workspace run serially.

The canonical event log replaces existing snapshots on boot. Corrupt or conflicting event records block recovery. A SQLite writer lock prevents simultaneous owners of the same bridge home. Task review requires a persisted workspace inventory from before execution and a complete inventory afterward. Legacy tasks without that evidence cannot be approved automatically. Effects outside the observed workspace remain UNKNOWN.

The CLI dispatcher defaults to restricted execution and returns `UNSUPPORTED_CONTAINMENT`: a working directory is not a filesystem sandbox. Native full access requires a configured absolute executable path and SHA-256, a trusted owner authorization callback, an exact-command unexpired grant, durable grant consumption, explicit environment and action auditing. Grants cannot be replayed.

## Migration

1. Stop the bridge before changing its profile. Preserve its `events.jsonl` and `state.json`; do not delete logs to bypass a recovery error.
2. Submit unique task names and the `dependsOn` field. Fix missing dependencies or cycles before retrying a rejected goal.
3. Use an isolated workspace with no active external writers. Existing tasks missing a before-inventory require manual review and a new task; do not fabricate a baseline after execution.
4. Keep restricted CLI blocked until a containment provider exists. Callers requiring native commands must configure the explicit full-access grant API in `extensions/jev-hub-bridge/src/dispatcher/cli-capability.js`; approval of a path or cwd alone is insufficient.
5. Run `pnpm test` from `extensions/jev-hub-bridge`. Confirm rejected input has zero spawn and dependent tasks run only after prerequisite verification.
