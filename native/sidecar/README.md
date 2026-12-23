# native/sidecar — Rust sidecar POC (branch `rust-sidecar-poc`)

POC chứng minh một process Rust nhỏ có thể nhận làm **canonical event journal**
(`events.jsonl`), **single-writer lock** (`writer.sqlite`) và **ConPTY/Job worker
supervision** của bridge — tương thích 100% với `BridgeStore` Node ở
`extensions/axioren-orchestrator/src/store.js` (HEAD).

Xem số liệu đo thật ở [../../audit/rust-sidecar-poc/REPORT.md](../../audit/rust-sidecar-poc/REPORT.md).

## Build

```powershell
$env:RUSTUP_HOME='C:\Users\My PC\scoop\persist\rustup-msvc\.rustup'
$env:CARGO_HOME='C:\Users\My PC\scoop\persist\rustup-msvc\.cargo'
cargo build --release   # trong native/sidecar -> target/release/*.exe
```

## Binaries

- `axio-sidecar` — subcommands:
  - `serve --home DIR --port N` — JSONL-over-TCP 127.0.0.1 (ops: `ping`, `head`,
    `append`, `events_since`), giữ writer lock cả vòng đời process (sidecar = single writer)
  - `bench --home DIR --n N --mode fast|naive` — benchmark, in 1 dòng JSON
  - `read --home DIR` — validate log theo đúng rule fail-closed của Node
  - `append-one --home DIR --type T [--payload JSON]` — append 1 event
  - `lock-test --home DIR` — thử acquire writer lock (exit 3 nếu đang bị giữ)
- `conpty_demo` — spawn child trong Job (KILL_ON_JOB_CLOSE, gán lúc creation qua
  `PROC_THREAD_ATTRIBUTE_JOB_LIST`) + ConPTY (`PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE`,
  `STARTF_USESTDHANDLES` với std handles NULL, inherit=0), stream output, rồi chứng
  minh child bị reap bởi kill-on-close. Mirror đúng recipe
  `packages/subprocess/win32-process/src/process.ts`.

## Giao thức file (phải giữ y hệt để Node đọc được)

- `events.jsonl`: mỗi dòng `{seq, at, type, goalId, taskId, payload}`, seq liên tục từ 1,
  torn tail (dòng cuối hỏng) được bỏ, seq trùng khác nội dung hoặc gap → fail-closed
- `writer.sqlite`: `PRAGMA busy_timeout=0; BEGIN IMMEDIATE` giữ nguyên transaction
- `state.json`: KHÔNG thuộc sidecar ở POC này — Node `load()` tự rebuild từ events

## Bench / interop

```powershell
node bench/bench-node.mjs <path-to-store.js-from-HEAD> <home> 2000 real
node bench/interop.mjs <path-to-store.js> target/release/axio-sidecar.exe <workdir>
```
