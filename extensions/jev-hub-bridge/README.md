# jev-hub-bridge — experimental AXIOREN orchestration

English | [中文](README.zh.md)

This out-of-tree Cordis plugin powers AXIOREN Mode 2 (Native Orchestrator) directly inside the DSH host without external Hub daemons, routing goals across `dsh-agent-loop`, `axio-dispatcher`, and 4 BYOA CLI adapters (`claude-code`, `codex`, `opencode`, `gemini-cli`) with optional per-task Git worktrees, verifies task results, and serves Board/Members/Graph/Replay views. The [roadmap](../../ROADMAP.md) defines its acceptance scope; the package is not a complete desktop-control platform.

## Orchestrate workspace

In a Web profile with the bridge mounted, the composer has a **Direct | Swarm** switch that is remembered per session. In Swarm mode, Enter starts a mission; a card above the composer shows each worker, its model, its status and why it is blocked, with **Stop** for the whole mission. **Inspector** opens the Graph, Swarm and Worktrees tabs, where a finished worktree can be reviewed, merged or discarded. **AXIOREN Orchestrate** in the sidebar lists recent missions; select one to return to its session, because the shell does not list a session that has missions but no chat turns. A supervised stop waits for the owned worker exit before settling the task. Missing data renders as UNKNOWN rather than guessed.

## Admission and scheduling

`POST /goal` accepts `text`, optional `goalId`, and either `parts[]` or `autoPlan: true` (via `src/goal-planner.js` or `POST /plan` for preview-only decomposition). Each part has a unique `name`, `complexity`, `spec` and optional `dependsOn`. Schema, duplicate names, missing dependencies and cycles are checked before events or workers; invalid requests return HTTP 422. An existing goalId returns HTTP 409 without rerunning tasks.

A task dispatches only after every prerequisite is `done` with verdict `verified`. Failed, blocked or cancelled prerequisites block downstream tasks. `AXIO_MAX_WORKERS` is a positive integer, default 2; switching to a project in worktree mode raises it to 4 unless you set it. Under `AXIO_WORKSPACE_MODE=worktree`, independent `dsh-agent-loop`, `axio-dispatcher`, and BYOA tasks run in parallel inside isolated per-task Git worktrees with auto-checkpointing on `mergeTask`, manual checkpoint, rollback, diff, merge, and PR operations; under `shared`, DSH tasks sharing a workspace run serially so inventories attribute changes accurately. A dependent task's worktree starts with the verified commits of its prerequisites merged in, and its diff shows only its own changes. It is `blocked` with `WORKSPACE_DEPENDENCY_CONFLICT` when they conflict, or `WORKSPACE_DEPENDENCY_UNAVAILABLE` when a prerequisite's worktree was discarded.

The caller or AI Auto-Planner (`src/goal-planner.js`) supplies parts; the engine routes via deterministic rules across `dsh-agent-loop` (focused single-file), `axio-dispatcher` (in-process multi-step NIM tool loop with per-task `spec.dispatcher.model` and peer-to-peer Swarm Shared Message Board tools `swarm_post`/`swarm_read` via `src/swarm-board.js`), and preferred BYOA adapters (`R-preferred-agent`: `claude-code`, `codex`, `opencode`, `gemini-cli`). Each part picks its own CLI with `preferredAgent` and that CLI's model with `spec.model`, passed as `--model`; without `spec.model` the CLI uses its default. For `dsh-agent-loop`, `spec.dispatcher.model` or `spec.model` selects that NIM model for the run through a temporary per-run patch overlay in the bridge home (deleted when the worker exits); without one the worker uses the default model from the launcher's `dsh-worker.patch.yml`. Headless worker prompts carry the task description, allowed write paths and repair feedback; exact file content is requested only for a pinned write on a task without a description. Per-step usage from the worker's JSONL output is summed into the task budget. The plan preview edits both per task, and `GET /cli-models?agent=<id>` lists suggestions. `antigravity` has no model option, so a part that sets one for it fails instead of running another model. Operators and views can also query or post board messages on canonical `axio.swarm.message` journal events via `GET /swarm/messages` and `POST /swarm/message`. All verification and deterministic/layer-2 LLM review (`AXIO_REVIEWER_MODE=deterministic|deterministic+llm`) remain fail-closed inside the bridge. A planned part gets 150,000 tokens plus 50,000 for each further file, up to 400,000. A dispatcher run whose answer is cut off, or that stops or is about to run out of turns while declared files are missing, is told to write them; `fs_read` returns long files in pages. A restart keeps the worktree of a stopped, timed out or failed task until it is discarded.

One project is open at a time. Switching project or workspace mode while a task is active returns HTTP 409 `PROJECT_BUSY`, and so does a goal for another project. A queued task waits until its own project is open again. Merge, pull request and discard always use the repository the task ran in.

`worker.stop`, `task.cancel` and `runtime.emergencyStop` end a running BYOA CLI or `dsh-agent-loop` worker and, on Windows, every process it started. They report success only after it exits, and the task becomes `blocked` without a retry. A run longer than `AXIO_BYOA_TIMEOUT_MS` ends the same way; a `dsh-agent-loop` run longer than `AXIO_DSH_TIMEOUT_MS` (which defaults to the BYOA limit) is stopped with its process tree and the task becomes `blocked` with a timeout reason. When OpenCode reports that its model refused the call and that it will wait more than 5 minutes to try again, the bridge stops it and the task becomes `blocked` with the model's message. `worker.stop` and `runtime.emergencyStop` also end an `axio-dispatcher` or `axio-core` loop and drop the model call it is waiting for; `task.cancel` lets that call finish first. When a CLI task ends without a verified result, its status reason carries the CLI's own error, with recognizable credentials masked.

## Event log and recovery

`<AXIO_HOME>/events.jsonl` is canonical. `state.json` is a checkpoint rebuilt from the log on boot, including when the snapshot exists or is corrupt. Append is fsynced before checkpointing. Gaps, malformed JSON and conflicting duplicate sequences block recovery with a structured error; events are not discarded to manufacture PASS.

`writer.sqlite` holds an exclusive SQLite write transaction for the bridge lifetime. The OS releases the lock on process death; ownership is not inferred from a PID in a stale lock file. Do not run two bridges on one home. Writer ownership is released only after monitoring, in-flight operations and owned workers have stopped.

Admission records the whole goal/tasks in one event before dispatch. Each DSH attempt records spawn intent before launch, then PID and attempt identity after launch. An unmatched attempt or a still-live worker not owned by the new executor quarantines the workspace and becomes BLOCKED, without automatic retry. Quarantine is durable; the owner must inspect worker/effects before using a clean workspace, rather than delete evidence to unlock it.

Restart at `verifying` reruns verification using the recorded baseline without repeating writes. Recovery retries only with a complete original inventory, no undeclared changes and a dead previous worker. Matching hashes reconcile acknowledgment before verification; mismatches or unknown outcomes become BLOCKED. Retry and reviewer repair are bounded. After the bridge process dies, an interrupted BYOA CLI or `axio-dispatcher` task runs again under the same limits; a CLI whose recorded PID still exists is quarantined instead, and an interrupted `axio-core` task becomes BLOCKED. `task.resume` accepts the task's current attempt as `expectedFence` when no command-plane lease exists; it cannot revive a BLOCKED task. Tasks with their own worktree recover in parallel; tasks that share the project directory recover one at a time.

## Workspace review

Before launch, the bridge inventories every DSH workspace file except `.git` administrative data. After execution it detects created, modified, deleted and renamed files, including tracked/untracked files. The reviewer receives the complete change set, verification and declared-artifact diffs. Extra changes, missing inventory or links/junctions without safe observation cannot receive APPROVE.

A legacy task missing its baseline cannot adopt the post-execution filesystem as a replacement. Shared workspaces must have no external writers during a run. Inventory observes files; it is not an OS sandbox. Unobserved effects outside the workspace and descendants remain UNKNOWN.

The default reviewer is `deterministic-diff-v1`. Setting `AXIO_REVIEWER_MODE=deterministic+llm` layers an independent fail-closed LLM reviewer on top of deterministic checks without overriding out-of-scope or missing-inventory blockers. Rejection for declared-file content can trigger bounded repair; missing inventory or out-of-scope changes cannot. Model claims are not verification evidence. Manual verification cannot approve a live worker or run twice concurrently for one task. A declared `*.test.js`, `.mjs` or `.cjs` file that uses `node:test` is also run, under Node's permission model with a minimal environment: it can read only the worktree, write only a temporary directory, and start no process, but network access is not blocked. A failing test sends the task to repair with the test output; a missing package or a refused permission is recorded as unknown (`conclusive: false`) and does not fail the task. A task's declared `spec.env` values are passed to its tests; the bridge's own settings and other parent environment variables are not. Admission rejects keys owned by the bridge or the worker CLI, executable lookup or process startup, and a model-generated plan cannot set `spec.env`. With `AXIO_VERIFY_VITEST=1`, a declared `*.test.*` or `*.spec.*` file that imports `vitest` is run too, with the Vitest installed in the project's root `node_modules`, on a temporary copy of the worktree without Git-ignored files; a failure goes to repair in the same way. Vitest needs native addons and child processes, so this mode limits ordinary file access but does not contain hostile code: turn it on only when model-written code may run with your rights. Other test frameworks are not run. With `AXIO_VERIFY_TYPES=1`, the TypeScript files a task declares are type-checked with the project's own `typescript` and root `tsconfig.json`, on the same kind of copy. Errors in declared files go to repair; errors only in other files, a missing compiler or a run that does not finish are recorded as unknown. No worker code is run.

## CLI execution authority

`src/dispatcher/cli-capability.js` defaults to `executionMode: 'restricted'` and enforces Windows ACL restricted containment via `@deepseek-ai/dsh-sandbox-windows-acl` when the host platform supports it, failing closed with `UNSUPPORTED_CONTAINMENT` otherwise. A cwd or basename allowlist alone does not restrict a program's filesystem authority.

Full access is native authority with `sandboxed: false`. A trusted caller must configure absolute executable path/SHA-256, `authorizeFullAccess`, absolute `grantHome` and an audit callback, or toggle it explicitly through the audited `sandbox.toggleFullAccess` command and unified permission dock (`src/permission-dock.js`). Grants contain an id, owner, expiry and `commandSha256` matching the resolved command/executable/cwd/environment; they are durably consumed before launch and cannot be reused. Model arguments cannot grant authority. Only permitted configured environment variables are passed, without inheriting the whole parent environment. Receipts expose `accessMode`, `sandboxed` and unobserved effects.

BYOA CLI adapters (`claude-code`, `codex`, `opencode`, `gemini-cli`) probe local binaries through Apps Center (`adapter-registry.js`) and never launch through `cmd.exe`: a batch shim that cannot be resolved to its program is refused with `BYOA_UNSAFE_SHIM`. Each run may edit files in its worktree without asking: Claude Code gets `--permission-mode acceptEdits`, Codex `--sandbox workspace-write`, Gemini CLI `--approval-mode auto_edit`; Antigravity follows its own settings. Other permissions stay as the user configured them in that CLI. The MCP/ACP/browser/GUI/remote dispatcher adapters still return `NOT_IMPLEMENTED`.

An OpenCode worker can only read, search and edit files in its own directory. Shell, MCP servers, web access and automations are denied, and the project's own OpenCode configuration is not loaded because it could lift those limits. Workers use a bridge-owned config directory (`AXIO_OPENCODE_CONFIG_DIR`, default `<AXIO_HOME>/opencode-worker`), so the user's global config, plugins and MCP servers are not loaded; an empty value uses the user's own OpenCode config. The verify plan still runs after the worker finishes. `AXIO_OPENCODE_SHELL=1` turns the shell on; its commands then run with your full file access, so use it only for goals and repositories you trust. The limits of the other CLIs are their own. No CLI worker receives `AXIO_*` variables or variables that look like secrets, except the key it signs in with.

When a CLI model refuses a run (`MODEL_REFUSED`), the task retries with the next model in the operator's ordered fallback list `AXIO_<AGENT>_FALLBACK_MODELS` (comma separated; OpenCode defaults to other free models; an empty value disables fallback). Prefix an entry with `paid:` and set `AXIO_MODEL_FALLBACK_ALLOW_PAID=1` to allow a paid model; paid entries are skipped otherwise. `spec.fallbackModels` can narrow the list, and a model-generated plan cannot set it. Each switch is journaled (`axio.task.model.fallback`) and does not use another task attempt.

A run counts as refused when OpenCode reports a quota error (`provider.go-limit`, `provider.go-active`, `provider.free-limit` and similar) or when the model would wait more than 5 minutes. The bridge then prefers other models until the time the provider gave, or for 30 minutes (1 minute for a rate limit), and never longer than 6 hours. A used-up plan covers every model of that provider, `provider.go-active` covers all `-free` models, and other refusals cover one model. Cooldowns are shared by all tasks and survive a restart (`axio.model.cooldown`). When every allowed model is cooling down, a task still asks its own model once.

In the web UI, Swarm sends tasks to OpenCode unless you pick another target CLI, and to the native worker when OpenCode is not available. NIM plans the goal first; if it is missing or fails, the target CLI plans it in an empty directory outside the project. API callers that name no `preferredAgent` keep the routing above.

## Configuration and transport

| Variable | Meaning |
|---|---|
| `AXIO_HOME` | Isolated bridge home: log, checkpoint, token and writer lock |
| `AXIO_BRIDGE_PORT` | Loopback command listener; `0` requests an OS-assigned port recorded in plugin.log |
| `AXIO_ORCHESTRATOR` | Set to `0` to run direct mode without starting the orchestrator bridge |
| `AXIO_SIDECAR` | Set to `1` to run with the Rust sidecar IPC runtime (`native/sidecar`) |
| `AXIO_WORKSPACE_MODE` | `shared` (default) or `worktree` for parallel per-task Git worktree isolation |
| `AXIO_REVIEWER_MODE` | `deterministic` (default) or `deterministic+llm` for layer-2 fail-closed review |
| `AXIO_VERIFY_VITEST` | `1` runs the Vitest files a worker declares during verification; off by default because the code runs with your rights |
| `AXIO_VERIFY_TYPES` | `1` type-checks the TypeScript files a worker declares during verification; off by default because it adds a full `tsc` run per task |
| `AXIO_DISPATCHER_MODEL` | Default NIM model for `axio-dispatcher` (overridable per task via `spec.dispatcher.model`) |
| `AXIO_CORE_API_KEY` | NIM model key for `axio-dispatcher`, the `axio-core` executor and the LLM reviewer; falls back to `NENE_KEY_NVIDIA` when unset |
| `AXIO_WORK_ROOT`, `AXIO_DSH_WORK` | Runtime directories and workspaces |
| `AXIO_SCRATCH_ROOT` | Granted scratch root, not generic platform TEMP |
| `AXIO_DSH_HOME`, `AXIO_AGENTS_HOME` | Isolated worker homes; the launcher puts the DSH worker in `<bridge home>/dsh-worker` while the web shell keeps its own `DSH_HOME`; invalid/missing homes block before spawn |
| `AXIO_CLI_ENTRY`, `AXIO_PATCH_FILE` | Built CLI and worker profile overlay; the launcher writes `<bridge home>/dsh-worker.patch.yml` when a NIM key resolves and sets `AXIO_PATCH_FILE` to it (empty without a key, so `dsh-agent-loop` probes OFFLINE) |
| `AXIO_MAX_WORKERS` | Positive worker cap, default 2; a value you set is never raised |
| `AXIO_BYOA_TIMEOUT_MS` | Wall-clock limit (ms) of one BYOA CLI run, default 1800000 (30 minutes) |
| `AXIO_OPENCODE_MODEL` | Model for OpenCode tasks that name none, default `opencode/deepseek-v4.1-flash-free`; empty leaves the choice to OpenCode's own settings |
| `AXIO_OPENCODE_SHELL` | Set to `1` to give OpenCode workers a shell, which can reach files outside the worktree; off by default |
| `AXIO_OPENCODE_CONFIG_DIR` | Config directory for OpenCode workers, default `<AXIO_HOME>/opencode-worker`; empty uses the user's OpenCode config |
| `AXIO_<AGENT>_FALLBACK_MODELS` | Ordered comma-separated fallback models on `MODEL_REFUSED`; prefix `paid:` for a paid model; OpenCode defaults to other free models; empty disables |
| `AXIO_MODEL_FALLBACK_ALLOW_PAID` | Set to `1` to allow fallback entries marked `paid:` |
| `AXIO_DISCUSS_TURN_TIMEOUT_MS` | Wall-clock limit (ms) of one Discuss turn, default 120000 |
| `AXIO_DISCUSS_SYNTHESIZER` | Participant writing minutes: `claude-code` (default) or `opencode` |
| `AXIO_DISCUSS_<PARTICIPANT>_MODEL` | Optional model override for a Discuss participant (`AXIO_DISCUSS_OPENCODE_MODEL`, `AXIO_DISCUSS_CLAUDE_CODE_MODEL`) |
| `AXIO_BYOA_ENV_ALLOW` | Comma-separated names of secret-looking variables that CLI workers may receive; `AXIO_*` names are never passed |
| `AXIO_DSH_TIMEOUT_MS` | Wall-clock limit (ms) of one `dsh-agent-loop` worker run, default equals `AXIO_BYOA_TIMEOUT_MS`; timeout kills the process tree and records the timeout reason |
| `AXIO_POLICY_MODE`, `AXIO_POLICY_EXTRA_ROOTS` | Declared-write checks, not arbitrary CLI containment |
| `AXIO_BRIDGE_TOKEN` | Command-token override; never print it in logs |
| `AXIO_PROMPT_TOKEN_BUDGET` | Estimated-token budget for the composed dispatcher system prompt; an over-budget run stops before the first model call (`prompt-budget`), default 32768 |
| `AXIO_TOOL_TIMEOUT_MAX_MS` | Hard cap (ms) for the per-call `timeoutMs` a model may request on `cli_run`; an over-cap request fails closed before any process spawns, default 300000 |
| `AXIO_GOAL_HANDLER_TIMEOUT_MS` | Handler budget for `POST /goal` and `POST /plan` (they run the AI Auto-Planner over NIM, 16-30s+); other routes keep `AXIO_HTTP_HANDLER_TIMEOUT_MS`, default 120000 |
| `AXIO_PLANNER_TIMEOUT_MS` | Total planner time: the chosen model gets two thirds of it, then one fast model gets the rest, so a failure returns 422/503 within the goal handler budget, default 90000 |
| `AXIO_VERIFY_BROWSER_TIMEOUT_MS` | Chromium budget for `html-runtime-smoke` verify checks; 12s proved too tight under full-suite load, default 30000 |

Dispatcher run-loop failover: when the base NIM baseUrl is nvidia.com, the fast tool-call model `nvidia/nemotron-3.5-lightning-30b-a3b` (`NIM_FAST_FALLBACK_MODEL`) is appended as an automatic last-resort fallback after the task's configured models — reasoning models like glm/minimax exceed 120s per call on large prompts, and the failover loop (timeout/429/5xx) otherwise has no remaining model.

Launch the product web shell (DSH web composition + bridge, persistent home) via `node scripts/start-axioren.mjs` from the repo root.

Discuss mode runs a bounded discussion between OpenCode and Claude Code before planning: up to two participants, 1-3 rounds (default 2), a fresh session per turn and empty temporary directories with file and shell tools denied. Every state change goes through the command plane (`discuss.start`, `discuss.stop`, `discuss.turn.append` with a fence, `discuss.approve`) and canonical `axio.discuss.*` journal events; `GET /discussions` lists them. The synthesizer writes structured minutes that the user must approve; approval never creates a goal, and a discussion interrupted by a restart is marked `interrupted`.

The command endpoint uses a per-home Bearer token, Host/Origin/CSRF checks and no wildcard CORS. The UI reads same-origin `/axio-bridge/*` using host authentication without guessing a port from localStorage. Read routes include health, projection, events, discussions and orchestration/replay. Same-origin POST is limited to `/goal`, `/plan`, `/command`, `/swarm/message`, `/projects/select` and `/tasks/:id/discard`; other writes return 405. Discard deletes the task's worktree and branch, and returns 409 while the task is still active. The authenticated listener is separate.

Since D2 the boot sequence lives in `src/core.js` (`createBridgeCore`) — one source shared by the Cordis plugin (`src/index.js`) and the host-free runner `src/standalone.js`, which `scripts/start-axioren.mjs` spawns for the P6 product surface (no DSH host, no jev profile). The runner keeps the same Bearer fence and rejects browser Origins; the P6 gateway talks to it as a loopback driver. `AXIO_WORK` is the neutral name for the Task B workspace; `AXIO_DSH_WORK` remains a one-release alias (`AXIO_DSH_HOME`/`AXIO_AGENTS_HOME` stay distinct isolation homes and are not merged).

Direct chat (product UI) uses `POST /chat` on the loopback command listener: `{ model, messages[] }` runs one NIM turn with the requested model verbatim (no fast-fallback substitution), returning `message` (content text), `reasoning` (when the model returns reasoning content), `finishReason`, `usage` and `elapsedMs`; a missing NIM key fails closed with 503 `NIM_UNAVAILABLE`. The P6 gateway (`scripts/axioren-gateway.mjs`) injects the Bearer token server-side, so the browser never sees the token and the bridge Origin fence sees a loopback driver.

Authentication resolves before engine/timer/writer acquisition. Plugin disable stops admission, drains operations and owned workers, then closes server/writer. The executor kills only child handles it created, never an arbitrary PID. All orchestration runs natively via `dsh-agent-loop`, `axio-dispatcher`, and the optional Rust sidecar without external coordinator daemons.

## Tests and evidence scope

Run `npm test` (or `pnpm test`) in the package directory (`node --test --test-concurrency=1`). Tests cover P1-P7 including admission/DAG, AI Auto-Planner, Swarm Shared Message Board, canonical journal and process-crash windows, workspace scope, grants, auth, lifecycle, recovery, projection and replay. The Vitest orchestration suites (`npx vitest run --config vitest.config.mts --root .`, 26 tests across 8 spec files) cover the R4-R10 contracts, including the real-repo swarm soak in `tests/swarm-soak.spec.js`. Live multi-model NIM Swarm Auto-Pilot verification (`scripts/live-nim-swarm-autopilot.mjs`) runs against `AXIO_CORE_API_KEY` (preferred) or `NENE_KEY_NVIDIA` when present, while Playwright E2E and Desktop acceptance remain separate.

The faux adapter invokes real DSH tools but is not model-live. Saved NIM matrix/T11/T12/T14 evidence does not establish host integration of NIM reviewer, budget, role registry or streaming. EXE/Electron/GUI remote control, Tailscale, Telegram and Discord remain planned until independently accepted.

The [upgrade guide](../../docs/upgrade-guide/v0.2.2-rc.3/axioren-bridge-remediation/guide.md) describes admission, log, inventory and CLI-authority changes. It does not rewrite historical failed evidence as PASS.

## Dispatcher run identity

The `axio.dispatcher.run` journal event records the configured provider and model, measured usage, turns, tool calls, stop reason, and error. Board task details and Members read the reconstructed projection; Replay exposes these fields only after the recorded run event. Older runs without identity remain unknown. NIM calls currently use non-streaming responses with timeout, bounded retry and circuit breaking; streaming and model discovery are not enabled by this adapter. Three consecutive timeouts, network errors, 429 or 5xx responses stop calls to that model for 60 seconds; the next call then tests it again.

Direct offers a mode switch in the conversation header. Its Orchestrate action selects the existing AXIOREN workspace panel; returning to Direct selects the existing Conversation without creating a Session.

## Execution loop ownership — scope limitation

One authoritative loop owner per execution attempt is enforced structurally and in the journal: `AgentExecutionAdapter` refuses a second start on a live attempt (`LoopOwnerError`), the engine writes the `axio.task.loop.owner` open/close pair around every run, and the command plane refuses concurrent writers (fencing/lease tests AC1–AC4). The recorded journal shows no attempt with two open owners.

What is NOT unified: the `axio-dispatcher` executor runs its model/tool loop in-process (`ToolDispatcher.runLoop`), beside the DSH `AgentLoop` service that `dsh-agent-loop` executor workers run. Routing the dispatcher's model calls through the shared AgentLoop service — so every executor path converges on one loop implementation — is open architectural work (ARCH-01). Until then, both paths keep the same ownership contract and the same single-writer journal, but they are two loop implementations. Streaming and live usage signals stay unsupported on the dispatcher path (see the capability declarations); live-model acceptance (ARCH-07) remains blocked on credentials.

## Orchestration hardening (v1.0.0-rc1 and later)

Headless chaos verification needs no model key: `node scripts/chaos-gate.mjs` runs scenarios T1-T5 (journal gaps, stale fences, crash windows, gate conflicts, double resolve) and reports GO/NO-GO, with evidence under `audit/`.

When `autoCheckpoint` is enabled, settle, verify and review each commit a durable `axio.task.checkpoint`, and verification claims are durable journal events (`axio.task.verify.started`/`axio.task.verify.abandoned`) fenced by `bootSeq`, so a restart neither re-runs a settled node nor double-verifies a live one.

Dispatcher prompts are composed from ordered sections (`src/prompt-sections.js`); the joined system prompt is measured against `AXIO_PROMPT_TOKEN_BUDGET` (default 32768 estimated tokens) and an over-budget run stops before the first model call (`prompt-budget`, fail-closed). Each verdict transition emits one aggregate `axio.run.eval` event folded into `goal.eval`.

With `spec.dispatcher.architect: true` the dispatcher makes one tool-less model call before the editor tool loop; the plan enters the `ARCHITECT_PLAN` prompt section and is recorded as the durable `axio.task.architect.plan` event, and a failed or empty plan stops the run (`architect-plan-failed`) without a silent fallback.

`tests/swarm-soak.spec.js` soaks the orchestrator on a real temporary Git repo: 4 goals x 2 tasks in parallel worktrees, a real `answer_conflict` gate on a shared path, first-resolution-wins resolution (the stale second resolve gets 409 with `currentHeadSeq`), merged writes with no lost update, per-goal verdicts and evals, and journal replay from disk.

Workers may pass `timeoutMs` per `cli_run` call, capped by the bridge hard cap `AXIO_TOOL_TIMEOUT_MAX_MS` (default 300000 ms; per-call default 30000 ms); over-cap requests are rejected before any process spawns, and the rejection message states the current cap so the model can adjust without guessing. Every `cli_run` result carries the applied `timeoutMs` and the measured `elapsedMs`, so the model sees the real cost of its own command in the very next tool result; every dispatcher turn additionally records telemetry — `turnTelemetry` plus per-receipt `elapsedMs` in `axio.dispatcher.run` — for audit and replay.
