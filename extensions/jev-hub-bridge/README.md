# jev-hub-bridge — experimental AXIOREN orchestration

English | [中文](README.zh.md)

This out-of-tree Cordis bridge accepts goals over HTTP, selects Hub REST or DSH headless, verifies task results and provides Board/Members/Graph/Replay views. The [roadmap](../../ROADMAP.md) defines its acceptance scope; the package is not a complete desktop-control platform.

## Orchestrate workspace

In a Web profile with the bridge mounted, open **AXIOREN Orchestrate** in the sidebar. Work opens the goal form. The summary shows live goal and task counts, and the Board opens task evidence from a focusable task title. Board, Graph, Review, Agents, Replay and Apps show data from the bridge, and the inspector exposes task details and dispatch controls. **Open Direct chat** returns to the active conversation. Graph supports zoom, fit, mouse panning, and opening worker details with Enter or Space. Empty Graph and Review views link back to Work. Replay loads a read-only snapshot for the selected event and offers retry if loading fails; it does not substitute live data for a missing snapshot. Dependencies are resolved among tasks in the same goal. A supervised stop waits for the owned worker exit before settling the task. Missing data renders as UNKNOWN rather than guessed, and every surface reads the theme's tokens so light and dark stay correct.

## Admission and scheduling

`POST /goal` accepts `text`, optional `goalId` and `parts[]`. Each part has a unique `name`, `complexity`, `spec` and optional `dependsOn`. Schema, duplicate names, missing dependencies and cycles are checked before events or workers; invalid requests return HTTP 422. An existing goalId returns HTTP 409 without rerunning tasks.

A task dispatches only after every prerequisite is `done` with verdict `verified`. Failed, blocked or cancelled prerequisites block downstream tasks. `AXIO_MAX_WORKERS` is a positive integer, default 2. Independent tasks can run concurrently within that cap; DSH tasks sharing a workspace run serially so inventories can attribute changes.

The caller supplies parts; the bridge has no automatic text-to-plan decomposition. The current rules select Hub for multi-step verification/DAG work and DSH for focused/trivial work. Hub owns its delegated run's internal DAG, verification, review and budget. A dispatcher or NIM helper is not product integration merely because its source or driver exists.

## Event log and recovery

`<AXIO_HOME>/events.jsonl` is canonical. `state.json` is a checkpoint rebuilt from the log on boot, including when the snapshot exists or is corrupt. Append is fsynced before checkpointing. Gaps, malformed JSON and conflicting duplicate sequences block recovery with a structured error; events are not discarded to manufacture PASS.

`writer.sqlite` holds an exclusive SQLite write transaction for the bridge lifetime. The OS releases the lock on process death; ownership is not inferred from a PID in a stale lock file. Do not run two bridges on one home. Writer ownership is released only after monitoring, in-flight operations and owned workers have stopped.

Admission records the whole goal/tasks in one event before dispatch. Each DSH attempt records spawn intent before launch, then PID and attempt identity after launch. An unmatched attempt or a still-live worker not owned by the new executor quarantines the workspace and becomes BLOCKED, without automatic retry. Quarantine is durable; the owner must inspect worker/effects before using a clean workspace, rather than delete evidence to unlock it.

Restart at `verifying` reruns verification using the recorded baseline without repeating writes. Recovery retries only with a complete original inventory, no undeclared changes and a dead previous worker. Matching hashes reconcile acknowledgment before verification; mismatches or unknown outcomes become BLOCKED. Retry and reviewer repair are bounded.

## Workspace review

Before launch, the bridge inventories every DSH workspace file except `.git` administrative data. After execution it detects created, modified, deleted and renamed files, including tracked/untracked files. The reviewer receives the complete change set, verification and declared-artifact diffs. Extra changes, missing inventory or links/junctions without safe observation cannot receive APPROVE.

A legacy task missing its baseline cannot adopt the post-execution filesystem as a replacement. Shared workspaces must have no external writers during a run. Inventory observes files; it is not an OS sandbox. Unobserved effects outside the workspace and descendants remain UNKNOWN.

The default reviewer is deterministic. Rejection for declared-file content can trigger bounded repair; missing inventory or out-of-scope changes cannot. Model claims are not verification evidence. Manual verification cannot approve a live worker or run twice concurrently for one task.

## CLI execution authority

`src/dispatcher/cli-capability.js` defaults to `executionMode: 'restricted'` and returns `UNSUPPORTED_CONTAINMENT` without spawning because no real containment provider exists. A cwd or basename allowlist does not restrict a program's filesystem authority.

Full access is native authority with `sandboxed: false`. A trusted caller must configure absolute executable path/SHA-256, `authorizeFullAccess`, absolute `grantHome` and an audit callback. Grants contain an id, owner, expiry and `commandSha256` matching the resolved command/executable/cwd/environment; they are durably consumed before launch and cannot be reused. Model arguments cannot grant authority. Only permitted configured environment variables are passed, without inheriting the whole parent environment. Receipts expose `accessMode`, `sandboxed` and unobserved effects.

AXIOREN has no Full Access UI toggle yet. Do not present the adapter as a completed product flow. MCP/ACP/browser/GUI/remote dispatcher adapters still return `NOT_IMPLEMENTED`.

## Configuration and transport

| Variable | Meaning |
|---|---|
| `AXIO_HOME` | Isolated bridge home: log, checkpoint, token and writer lock |
| `AXIO_BRIDGE_PORT` | Loopback command listener; `0` requests an OS-assigned port recorded in plugin.log |
| `AXIO_ORCHESTRATOR` | Set to `0` to run direct mode without starting the orchestrator bridge |
| `AXIO_SIDECAR` | Set to `1` to run with the Rust sidecar IPC runtime |
| `AXIO_WORK_ROOT`, `AXIO_DSH_WORK` | Runtime directories and workspaces |
| `AXIO_SCRATCH_ROOT` | Granted scratch root, not generic platform TEMP |
| `AXIO_DSH_HOME`, `AXIO_AGENTS_HOME` | Isolated worker homes; invalid/missing homes block before spawn |
| `AXIO_CLI_ENTRY`, `AXIO_PATCH_FILE` | Built CLI and worker profile overlay |
| `AXIO_MAX_WORKERS` | Positive worker cap, default 2 |
| `AXIO_POLICY_MODE`, `AXIO_POLICY_EXTRA_ROOTS` | Declared-write checks, not arbitrary CLI containment |
| `AXIO_BRIDGE_TOKEN` | Command-token override; never print it in logs |

The command endpoint uses a per-home Bearer token, Host/Origin/CSRF checks and no wildcard CORS. The UI reads same-origin `/axio-bridge/*` using host authentication without guessing a port from localStorage. Read routes include health, projection, events and orchestration/replay. Same-origin POST is rejected; authenticated command POST uses the separate listener.

Authentication resolves before engine/timer/writer acquisition. Plugin disable stops admission, drains operations and owned workers, then closes server/writer. The executor kills only child handles it created, never an arbitrary PID. All orchestration runs natively via `dsh-agent-loop`, `axio-dispatcher`, and the optional Rust sidecar without external coordinator daemons.

## Tests and evidence scope

Run `pnpm test` in the package directory. The entrypoint uses Node discovery and works on the current Windows/Node environment. Tests cover admission/DAG, canonical journal and process-crash windows, workspace scope, grants, auth, lifecycle, recovery, projection and replay. Real-runtime acceptance and JEV-R-008 remain separate from test fixtures.

The faux adapter invokes real DSH tools but is not model-live. Saved NIM matrix/T11/T12/T14 evidence does not establish host integration of NIM reviewer, budget, role registry or streaming. EXE/Electron/GUI remote control, Tailscale, Telegram and Discord remain planned until independently accepted.

The [upgrade guide](../../docs/upgrade-guide/v0.2.2-rc.3/axioren-bridge-remediation/guide.md) describes admission, log, inventory and CLI-authority changes. It does not rewrite historical failed evidence as PASS.

## Dispatcher run identity

The `axio.dispatcher.run` journal event records the configured provider and model, measured usage, turns, tool calls, stop reason, and error. Board task details and Members read the reconstructed projection; Replay exposes these fields only after the recorded run event. Older runs without identity remain unknown. NIM calls currently use non-streaming responses with timeout, bounded retry and circuit breaking; streaming and model discovery are not enabled by this adapter.

Direct offers a mode switch in the conversation header. Its Orchestrate action selects the existing AXIOREN workspace panel; returning to Direct selects the existing Conversation without creating a Session.

## Execution loop ownership — scope limitation

One authoritative loop owner per execution attempt is enforced structurally and in the journal: `AgentExecutionAdapter` refuses a second start on a live attempt (`LoopOwnerError`), the engine writes the `axio.task.loop.owner` open/close pair around every run, and the command plane refuses concurrent writers (fencing/lease tests AC1–AC4). The recorded journal shows no attempt with two open owners.

What is NOT unified: the `axio-dispatcher` executor runs its model/tool loop in-process (`ToolDispatcher.runLoop`), beside the DSH `AgentLoop` service that `dsh-agent-loop` executor workers run. Routing the dispatcher's model calls through the shared AgentLoop service — so every executor path converges on one loop implementation — is open architectural work (ARCH-01). Until then, both paths keep the same ownership contract and the same single-writer journal, but they are two loop implementations. Streaming and live usage signals stay unsupported on the dispatcher path (see the capability declarations); live-model acceptance (ARCH-07) remains blocked on credentials.
