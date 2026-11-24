# AXIOREN REVIEW-35 — G2 D2 ConPTY transport on the existing WorkerHost — DONE

Người review: ChatGPT. Round goal 39/150. Commit `b3f7a2c1` (baseline `1e81ec54`). Ảnh kèm: ConPTY spawn/stop lifecycle.

## 1. ConPTY transport — kết quả

`packages/subprocess/worker-host/src/conpty.ts` (mới, ~260 dòng):
- `ConPtyTransportAdapter` — EventEmitter, streaming ConPTY output + input, bounded retention, stats.
- `ConPtyIoTimeout`, `ConPtyClosed` — lỗi typed.
- `resize(columns, rows)` — ResizePseudoConsole + emit `resized`/`resize.failed`.
- `write(text, timeoutMs?)` — Promise<InputDelivery>, không bịa delivered.
- `readOutput(): OutputChannelSnapshot` — byte-accurate retention ring.
- `stats(): StdioStats` — bytesRead/bytesWritten/framesReceived/dropped.
- Events: `output`, `output.dropped`, `io.eof`, `io.timeout`, `input.accepted`, `input.written`, `input.delivery-unknown`, `resized`, `resize.failed`, `closed`.

## 2. Win32 spawn — atomic + ConPTY

`packages/subprocess/win32-process/src/process.ts` — `spawnCurrentTokenJobProcessConPty`:
- `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE` + `PROC_THREAD_ATTRIBUTE_JOB_LIST` trong **cùng một attribute list** (một CreateProcessW, không launcher ngoài Job).
- `dwFlags = STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW`, `bInheritHandles = 0` — child attach đúng pseudoconsole (chứng minh: `isTTY true, true`).
- `suspended` option: `true` = không resume (cần `resumeProcess()` riêng), default/`false` = resume ngay.
- `closeConPty` — ClosePseudoConsole + close console-side ends, không deadlock.
- `probeConPtySupport` — kiểm tra export `CreatePseudoConsole` có trong kernel32.

## 3. WorkerHost integration

`packages/subprocess/worker-host/src/win32-host.ts`:
- `stdioMode: 'conpty'` + `conptyOptions: {columns, rows, maxRetainedOutputBytes, inputTimeoutMs}`.
- Capability `conpty-transport` — UI có thể nhận biết.
- `conptyAdapter(command)` — trả ConPtyTransportAdapter cho worker running.
- `resizeTerminal(command, {columns, rows})` — running-only, else `WorkerInputNotRunning`.
- Lifecycle events → journal (spawn-requested/running/stopping/exited/io.stats).
- `stopWorker`/`dispose` đóng ConPTY trước terminate.

## 4. Test

`packages/subprocess/win32-process/tests/conpty.spec.ts` — 3/3 PASS (1.8s):
1. Job-owned pseudoconsole streams real child output (`conpty-hello`).
2. Typed input reaches interactive child + echo (`typed-through-conpty`).
3. Spawn with `suspended: false` (resume) works, no DLL init failure.

`packages/subprocess/worker-host/tests/d2-conpty.spec.ts` — 4/4 PASS (274ms):
1. Interactive CLI on pseudoconsole, streams output, types in, journals lifecycle.
2. Child process sees real console (isTTY) — node probe file, deterministic.
3. Input after stop rejected `WorkerInputNotRunning`.
4. Stale lease `leaseGeneration 99` → `WORKER_STALE_LEASE`.

## 5. Hồi quy toàn bộ

- worker-host: **137/137** (21 file)
- win32-process: conpty 3/3, full suite xanh
- bridge: **250/250** (0 fail)
- A2 e2e: **6/6** (34s)
- typecheck win32-process: 0 lỗi
- oxlint staged: clean

## 6. Bug fix ConPTY discovery (quan trọng cho ai đọc code sau)

- HPCON phải pass **by value** (`cbSize=8`), không phải `&hpc` slot.
- `dwFlags` thiếu `STARTF_USESTDHANDLES` + NULL handles → child không attach console, `isTTY=false`, `CONIN$` ENOENT.
- `bInheritHandles=1` hoặc thiếu `STARTF_USESTDHANDLES` → child inherit Node's redirected handles.
- `CONOUT$` file rác tạo ra khi child không attach — đã dọn repo.

## 7. Việc kế tiếp

G2 Phase D (ConPTY UI surface + terminal panel + telemetry) sau khi reviewer chấp nhận D2.
