# AXIOREN Mission Control — API Contract

**Version:** 1.0 (baseline `98d1b8fe`)
**Scope:** Observation panel backend → panel UI communication. No command adapter in this version; all mutation endpoints return `UNSUPPORTED` with explicit error codes.
**Authentication:** Bearer token via `Authorization: Bearer <AXIO_MC_TOKEN>`; token ≥ 32 chars.
**Origin:** Loopback only (`http://127.0.0.1:<AXIO_MC_PORT>`). CSP restricts `connect-src 'self'`.

---

## 1. Data Models

### 1.1 Fleet Observation
```json
{
  "worker": "string",                    // Codex | DSH | Antigravity | AutoClaw
  "processes": "number[]",               // Observed Windows PIDs (executable match)
  "availability": "string",              // "Process observed" | "Process not observed"
  "status": "UNKNOWN",                   // Reserved; no heartbeat source
  "model": "UNKNOWN",
  "quota": "UNKNOWN",
  "heartbeat": null
}
```
**Unsupported fields:** `status`, `model`, `quota`, `heartbeat` always `UNKNOWN`/`null` — no agent heartbeat source exists.

### 1.2 Task (from bridge journal projection)
```json
{
  "taskId": "string",
  "goalId": "string",
  "name": "string",
  "status": "accepted|queued|running|verifying|done|blocked|failed|interrupted|recovering|cancelled",
  "executor": "hub-orchestrator|dsh-agent-loop",
  "verdict": "verified|rejected|failed|null",
  "title": "string",
  "dependencies": "string[]",
  "attempts": "number",
  "maxAttempts": "number",
  "sideEffects": [{ "writeId": "string", "path": "string", "sha256": "string" }],
  "budget": { "tokenBudget": "number|null", "usedTokens": "number|null", "tokensUnknown": "boolean" }
}
```
**Status mapping (backend → board column):**
| Bridge status | Board column |
|---------------|--------------|
| accepted      | Backlog      |
| queued        | Assigned     |
| running       | Running      |
| verifying     | Review       |
| done          | Done         |
| blocked       | Blocked      |
| failed        | Blocked      |
| interrupted   | Blocked      |
| recovering    | Running      |
| cancelled     | Blocked      |

### 1.3 Integration Queue (Git)
```json
{
  "checkout": "string",                  // Absolute path
  "commits": "string",                   // Last 5: "%h %s"
  "changedFiles": "string|null",         // `git status --short` output
  "conflicts": "string|null",            // `git diff --name-only --diff-filter=U`
  "readiness": "string"                  // Always "Review required; current changes have not all been verified"
}
```

### 1.4 Registry Projection (Bridge Journal)
```json
{
  "source": "string",                    // Journal file path
  "projection": {                        // From `buildOrchestrationProjection(parseJournal(text))`
    "goals": "object[]",
    "tasks": "object[]",
    "events": "object[]"
  }
}
```
**If no journal configured:** `registry` = `null`, error `No active canonical bridge journal configured; no replacement registry created`.

### 1.5 Evidence Receipts
```json
{
  "receipts": [{ "name": "string", "data": "object" }],  // Valid JSON from evidence dir
  "errors": [{ "source": "evidence/<name>", "message": "string" }]  // Read/parse failures
}
```
Files matching `/^[a-z0-9-]+\.json$/` only; errors preserved per file.

### 1.6 Error Envelope (per-source)
```json
{ "source": "fleet|git|registry|evidence", "message": "string" }
```
Collected into top-level `errors: ErrorEnvelope[]`.

---

## 2. Endpoints

### 2.1 GET `/` — Static Panel
- **Auth:** None (serves HTML only, no credentials/task data)
- **Response:** `text/html` — `panel.html` with CSP headers
- **CSP:** `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'`

### 2.2 GET `/api/observe` — Single Observation Snapshot
- **Auth:** Required (`Authorization: Bearer <token>`) → `401` / `403` on failure
- **Method:** `GET` only → `405` on others
- **Cache:** 5-second in-memory cache (stale-while-revalidate)
- **Response:** `application/json`
```json
{
  "observedAt": "ISO8601",
  "readOnly": true,
  "fleet": "FleetObservation[]",
  "registry": "RegistryProjection|null",
  "worktrees": "string",                 // Raw `git worktree list --porcelain`
  "integration": "IntegrationQueue|null",
  "evidence": "EvidenceReceipts",
  "errors": "ErrorEnvelope[]"
}
```
- **Missing capability:** Any unavailable source (journal, evidence dir) → `null` + error in `errors[]`
- **No mutation endpoints exist** — all POST/PUT/DELETE return `405` / `UNSUPPORTED`

---

## 3. Command Operations

Implemented by the mounted command plane (`src/command-plane/**`). Each command is
validated against a strict field allowlist, authorized, checked against the
authoritative registry, claimed by a durable `requestId` receipt, and only then
handed to a handler. A refused command never reports success, and a command that
needs a port this host does not own fails closed with `UNSUPPORTED` instead of
pretending the action happened.

| Operation | Command | Notes |
|-----------|---------|-------|
| `POST /api/command` | from `command` in the body | Body is `{ command, payload }`, or flat with `command` alongside the fields |
| `POST /api/task/<id>/assign` | `task.assign` | `taskId` comes from the path |
| `POST /api/task/<id>/stop` | `worker.stop` | `taskId` comes from the path; stop names a runtime-issued handle, never a pid |
| `POST /api/desktop/release` | `desktop.release` | Handle id must be runtime-issued |
| `POST /api/emergency/stop` | `runtime.emergencyStop` | Requires `confirm: true` and a reason of at least 8 characters |
| `GET /api/command/surface` | — | Lists the implemented commands and known executors |

Implemented commands: `task.assign`, `task.reassign`, `task.resume`, `dispatch.pause`,
`dispatch.resume`, `worker.stop`, `desktop.release`, `runtime.emergencyStop`.

Result code → HTTP: `OK`/`DUPLICATE` 200 · `INVALID_COMMAND` 422 · `UNAUTHENTICATED` 401 ·
`FORBIDDEN` 403 · `NOT_FOUND` 404 · `LEASE_HELD`/`LEASE_EXPIRED`/`STALE_FENCE`/
`HANDOFF_UNSAFE`/`CONFLICT`/`BLOCKED` 409 · `UNSUPPORTED` 501 · `REGISTRY_UNAVAILABLE` 503 ·
`INTERNAL` 500.

**Result envelope:**
```json
{ "ok": false, "code": "UNSUPPORTED", "reason": "…", "command": "task.assign", "requestId": "…", "at": "…" }
```

A repeated `requestId` with the same payload returns the recorded result with
`code: "DUPLICATE"` and `duplicate: true`, and writes nothing further to the journal.
The same `requestId` with a different payload is a `CONFLICT`.

### 3.1 Operations still unsupported

| Operation | HTTP Response | Reason |
|-----------|---------------|--------|
| `POST /api/goal` | 405 | goal admission stays on the bridge `POST /goal` route |
| `POST /api/task/<id>/pause` | 405 | the engine has no per-task pause |
| `POST /api/worker/<id>/signal` | 405 | only runtime-owned handles may be stopped; there is no arbitrary signal endpoint |
| `POST /api/integration/merge` | 405 | no auto-merge; review stays manual |

**Standard refusal body for those paths:**
```json
{ "error": "Command adapter unavailable; no action dispatched" }
```

---

## 4. Capability Matrix (Backend → Panel)

| Capability | Backend Source | Panel Display | Status |
|------------|----------------|---------------|--------|
| Fleet PIDs | `observeFleet()` | Worker cards | ✅ |
| Fleet status/model/quota | `UNKNOWN` | Shown as `UNKNOWN` | ⚠️ Explicit |
| Task board | Bridge journal → `buildOrchestrationProjection` | Kanban columns | ✅ |
| Task assignment UI | Command plane `task.assign` | Buttons issue a real command | ✅ Backend ready; panel wiring pending |
| Git integration | `observeGit()` | Commits / changes / conflicts | ✅ |
| Evidence receipts | `readEvidence()` | Timestamped list | ✅ |
| Command dispatch | **None** | Disabled | ❌ Blocked |
| Worker stop/pause | **None** | Disabled | ❌ Blocked |
| Desktop control | **None** | Disabled | ❌ Blocked |

---

## 5. Environment Contract (Required for Launch)

| Variable | Requirement | Example |
|----------|-------------|---------|
| `AXIO_MC_PORT` | 1024–65535 (or 0 for OS assign) | `31614` |
| `AXIO_MC_TOKEN` | ≥ 32 chars, high entropy | `a1b2c3d4e5f6...` |
| `AXIO_MC_REPO` | Absolute path to integration checkout | `E:\\Workspace\\Projects\\Axioren` |
| `AXIO_MC_JOURNAL` | Optional: bridge `events.jsonl` | `C:\\...\\bridge-home\\events.jsonl` |
| `AXIO_MC_EVIDENCE` | Optional: evidence receipt dir | `C:\\...\\evidence` |
| `AXIO_MC_GIT` | Absolute `git.exe` path | `C:\\Program Files\\Git\\bin\\git.exe` |
| `AXIO_MC_POWERSHELL` | Absolute `pwsh.exe` path | `C:\\Program Files\\PowerShell\\7\\pwsh.exe` |

**Validation:** Plugin throws on missing/invalid config; no silent defaults.

---

## 6. Security Invariants

1. **Loopback only** — server binds `127.0.0.1`, CSP `connect-src 'self'`
2. **Token in URL fragment** — panel reads `location.hash` token, then `history.replaceState` removes it
3. **No credentials in panel** — HTML contains zero tokens, keys, or process environments
4. **Observation only** — no command endpoints; all mutation returns `UNSUPPORTED`
5. **Process isolation** — `observeFleet` returns PIDs only; no command lines, envs, or tokens
6. **Read-only Git** — `observeGit` uses `--porcelain`, never mutates index/worktree
7. **Receipt directory sanitized** — only `/^[a-z0-9-]+\.json$/` files read

---

## 7. Testing Contract

| Test | Scope | Command |
|------|-------|---------|
| Unit: `parseJournal` | Canonical JSONL validation | `node --test test/observe.test.js` |
| Unit: `fleetFromProcesses` | Windows executable case-insensitivity | `node --test test/observe.test.js` |
| Unit: server auth/routing | 401/403/404/405/200 | `node --test test/server.test.js` |
| Integration: live panel | Browser fetch `/api/observe` with token | Manual / Playwright |

---

## 8. Versioning & Evolution

- **Breaking change:** New top-level field in `/api/observe` response, or removal of `readOnly: true`
- **Non-breaking:** New optional field in nested objects, new `errors[]` source, new `UNKNOWN` value
- **Panel must tolerate:** Missing `registry`, missing `integration`, empty `fleet`, partial `errors`
- **Panel must NOT assume:** Task mutability, worker heartbeat, quota/model availability, command endpoints

---

## 9. Ownership Boundaries (Non-Negotiable)

| Boundary | Owner | Rule |
|----------|-------|------|
| Bridge journal (`events.jsonl`, `state.json`) | Whichever host holds the writer lock | Exactly ONE writer at a time. The mounted command plane takes `acquireWriter()` on that home and releases it on dispose; a second host fails closed with `REGISTRY_UNAVAILABLE` instead of racing. The panel never writes the journal directly |
| Command path | Mission Control host | Every mutation goes through the command plane: validate → authorize → registry → durable `requestId` receipt → handler. There is no direct journal write from the UI |
| Git worktrees / index | Integration checkout | Mission Control reads only; never `git add/commit/push` |
| Worker processes | Worker owners | Stop names a runtime-issued handle id; a bare pid is rejected by the contract |
| Evidence receipts | Probes / acceptance runs | Mission Control reads only; never generates |
| Command adapter | Mission Control host | Implemented for the commands in §3. Commands whose ports this host does not own fail closed with `UNSUPPORTED`, never as a fake success |
| Lease / fencing | Command plane over the bridge journal | Fences are durable: `axio.task.lease.claimed/renewed/released` and `axio.command.accepted/completed` are appended to the same canonical log |

---

*Baseline `98d1b8fe`; §3 and §9 updated when the command plane was mounted in the host. `extensions/mission-control/` is the source of truth.*