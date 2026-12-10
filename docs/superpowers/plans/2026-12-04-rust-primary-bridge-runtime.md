# Rust Primary Bridge Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the independent Rust sidecar the default canonical writer and projection owner for every AXIOREN bridge host without changing the synchronous `BridgeStore` API or creating a second writer.

**Architecture:** `axio-sidecar serve` owns `writer.sqlite` and `events.jsonl`. A small N-API addon performs synchronous JSONL-over-TCP calls so the existing Node engine, command plane and native worker notifications keep their current API. The Node store becomes a read/projection cache in Rust mode; explicit legacy mode remains only for isolated tests and emergency diagnosis. Rust then owns replay projection through the same protocol.

**Tech Stack:** Rust 1.100, serde/serde_json, rusqlite bundled SQLite, windows-sys, napi-rs, Node 24 ESM, node:test.

**Spec:** `audit/rust-sidecar-poc/REPORT.md`; behavioral source of truth `extensions/jev-hub-bridge/src/store.js`; roadmap `ROADMAP.md`.

## Global Constraints

- Work on branch `rust`; do not rename/delete `master`, reset dirty files, push, or release an installer.
- Exactly one canonical writer per `AXIO_HOME`; no silent Node fallback when Rust is requested or default-enabled.
- Preserve `events.jsonl` fields and fail-closed rules, `BridgeStore.append()` synchronous return semantics, event listeners and snapshot behavior.
- No token or secret in logs, journals, plan artifacts or memory.
- Legacy store mode is explicit (`AXIO_RUST_SIDECAR=0`) and never selected because a binary/request failed.
- Each slice passes its focused tests before commit; existing unrelated dirty paths stay uncommitted.

## Review Focus

- Two hosts pointed at one home: the second Rust sidecar must fail writer-busy and no host may degrade to Node writes; covered by Task 2 integration tests.
- A torn tail before Rust takes ownership: the valid prefix survives and the next sequence remains contiguous; covered by Task 1 Rust tests.
- Sidecar death between an accepted write and the Node response: the caller receives an explicit error, never a fabricated success; covered by Task 2 tests.
- Rust/Node projection differences for worker, budget and loop-owner events: replay fixtures must produce the same state; covered by Task 4 parity tests.
- Existing uncommitted UI/test files from other work must not enter runtime commits; every commit stages exact paths.

---

### Task 1: Harden the Rust Journal Server

**Files:**
- Modify: `native/sidecar/src/journal.rs`
- Modify: `native/sidecar/src/main.rs`
- Test: `native/sidecar/src/journal.rs` (`#[cfg(test)]`)

**Interfaces:**
- Produces: `serve --home DIR --port N --ready-file FILE`; stdout/stderr ready record contains the bound port; JSONL ops `ping`, `head`, `append`, `events_since`.
- Produces: exact event JSON keys `seq,at,type,goalId,taskId,payload`, including null ids.

- [ ] **Step 1: Write failing tests** for null-id serialization, torn-tail recovery and multiple single-request TCP clients.
- [ ] **Step 2: Run** `cargo test journal` and the new server integration probe; confirm the new assertions fail for the current implementation.
- [ ] **Step 3: Implement** shared mutex-protected appender, per-connection workers, bounded request lines/timeouts, token check when `AXIO_SIDECAR_TOKEN` is set, actual bound-port ready reporting and exact serialization.
- [ ] **Step 4: Run** `cargo test` and rebuild release; expect all Rust tests PASS.
- [ ] **Step 5: Commit** only Task 1 paths: `test(sidecar): harden canonical journal server`.

### Task 2: Add the Synchronous N-API IPC Client

**Files:**
- Modify: `native/sidecar/Cargo.toml`
- Create: `native/sidecar/src/ipc.rs`
- Create: `native/sidecar/npm/.gitignore`
- Create: `native/sidecar/scripts/build-native.mjs`
- Create: `extensions/jev-hub-bridge/src/sidecar-client.js`
- Test: `extensions/jev-hub-bridge/test/sidecar-client.test.js`

**Interfaces:**
- Produces: native `sidecar_request(port: number, timeoutMs: number, requestJson: string): string` returning one JSON response or throwing.
- Produces: `requestSidecar({ port, token, timeoutMs, request })` synchronous JS wrapper returning parsed JSON.
- Consumes: Task 1 JSONL protocol.

- [ ] **Step 1: Write a failing Node test** that loads the addon, sends `ping` to a real Rust server and rejects malformed/error responses.
- [ ] **Step 2: Run the focused test**; expect FAIL because the addon/loader does not exist.
- [ ] **Step 3: Implement** napi-rs synchronous `TcpStream` request/response, build-copy script and JS loader with explicit missing-binary errors.
- [ ] **Step 4: Build and run** `node --test test/sidecar-client.test.js`; expect PASS and no persistent helper process after the test.
- [ ] **Step 5: Commit** only Task 2 paths: `feat(sidecar): add synchronous native IPC client`.

### Task 3: Make Rust the Default Bridge Writer

**Files:**
- Modify: `extensions/jev-hub-bridge/src/store.js`
- Create: `extensions/jev-hub-bridge/src/rust-runtime.js`
- Modify: `extensions/jev-hub-bridge/src/index.js`
- Modify: `extensions/jev-hub-bridge/src/command-plane/host-mount.js`
- Test: `extensions/jev-hub-bridge/test/rust-store.test.js`
- Modify: existing boot fixtures only where they must explicitly select legacy mode.

**Interfaces:**
- Consumes: `requestSidecar()` and sidecar lifecycle from Tasks 1–2.
- Produces: `startRustSidecar({ home, repoRoot, env, log }): { port, close(), backend: 'rust' }`.
- Produces: `BridgeStore` Rust mode selected by `{ sidecar: { port, token } }`; `append()` still returns the event synchronously.

- [ ] **Step 1: Write failing store tests** proving Rust append/fold/listeners/snapshot behavior, writer-busy fail-closed and no local SQLite acquisition in Rust mode.
- [ ] **Step 2: Run focused tests**; expect FAIL before Rust mode exists.
- [ ] **Step 3: Implement** store delegation and host-owned sidecar start/health/stop lifecycle; default plugin boot to Rust, with `AXIO_RUST_SIDECAR=0` as the only legacy selector.
- [ ] **Step 4: Run** the focused tests plus the complete bridge `node --test --test-concurrency=1` suite; expect PASS with no orphan sidecar.
- [ ] **Step 5: Run** `native/sidecar/bench/interop.mjs` and the existing command-plane E2E ladder; expect parity and no duplicate writer.
- [ ] **Step 6: Commit** only Task 3 paths: `feat(bridge): make Rust the default canonical writer`.

### Task 4: Move Replay Projection to Rust

**Files:**
- Create: `native/sidecar/src/projection.rs` (delegated implementation reviewed here)
- Modify: `native/sidecar/src/main.rs`
- Modify: `extensions/jev-hub-bridge/src/store.js`
- Test: `native/sidecar/src/projection.rs`
- Test: `extensions/jev-hub-bridge/test/rust-store.test.js`

**Interfaces:**
- Consumes: canonical `Event` from `journal.rs`.
- Produces: `fold_events(&[Event]) -> Result<Value, JournalError>` and JSONL op `state`.
- Produces: Rust-mode `BridgeStore.load()` uses the Rust `state` response; legacy mode retains `foldEvents` for compatibility tests.

- [ ] **Step 1: Add failing parity fixtures** from real Node journals covering goal/task, dispatch, budget, worker counters and loop ownership.
- [ ] **Step 2: Run fixtures**; confirm current server has no `state` operation and parity tests fail.
- [ ] **Step 3: Review/integrate** full `applyEventToState` semantics in Rust and serve `state`; make Rust-mode boot consume it.
- [ ] **Step 4: Run** Rust tests, focused Node tests and the complete bridge suite; expect PASS.
- [ ] **Step 5: Commit** only Task 4 paths: `feat(sidecar): own bridge replay projection`.

### Task 5: Reconcile Runtime Evidence and Roadmap Debt

**Files:**
- Modify: `native/sidecar/README.md`
- Create: `audit/rust-primary-runtime/REPORT.md`
- Modify: `ROADMAP.md`
- Modify: `docs/upgrade-guide/` only if the default runtime change requires a guide under repo policy.

- [ ] **Step 1: Record exact HEAD, binary sizes, RSS, writer ownership, restart/recovery and full-suite results**; do not reuse POC numbers as new runtime evidence.
- [ ] **Step 2: Reconcile ROADMAP.md and project tasks** against evidence already present; keep unfinished ConPTY, Desktop/Tauri, model-live and acceptance items open.
- [ ] **Step 3: Update docs and HANDOFF/MEMORY** with commands run, blockers and the next Rust worker-supervision slice.
- [ ] **Step 4: Commit** only docs/evidence paths: `docs(rust): record primary runtime acceptance`.
