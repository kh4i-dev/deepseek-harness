# Rust sidecar POC — báo cáo đo đạc thật

Branch: `rust-sidecar-poc` (base `1990741e`, master 30/11). Code: `native/sidecar/`.
Máy: G14-2024, Windows, rustc 1.100.1, node v24.22.1. Thời điểm đo: 30/11/2026 22:30–23:30 +07.

Mục tiêu: chứng minh một process Rust nhỏ có thể nhận làm canonical journal +
writer lock + ConPTY/Job supervision của bridge, tương thích file 100% với
`BridgeStore` Node (`extensions/jev-hub-bridge/src/store.js` @ HEAD), trước khi
quyết định tách daemon sang Rust rồi mới tới Tauri.

## 1. Kết quả interop (tương thích với Node) — `bench/interop.mjs`, exit 0

| Check | Kết quả |
|---|---|
| Node ghi 300 events bằng `BridgeStore.append` thật → Rust `read` validate | PASS (head=300) |
| Rust append 25 events → Node `readEventsFile` + `foldEvents` | PASS (325 events, seq liên tục, fold eventSeq=325) |
| Node giữ `BEGIN IMMEDIATE` trên `writer.sqlite` → Rust `lock-test` bị từ chối (exit 3) | PASS |
| Rust `serve` giữ lock → Node `acquireWriter()` ném `writer-busy` | PASS |
| Append qua TCP (`serve`) → Node `eventsSince` thấy event seq 326 | PASS |

→ Cùng một bridge home, hai runtime đọc/ghi và chặn writer lẫn nhau đúng nghĩa.

## 2. Benchmark append journal (n=2000 events, payload ~350B, mỗi append đều fsync)

| impl / mode | p50 ms | p95 ms | p99 ms | throughput | total | RSS |
|---|---|---|---|---|---|---|
| node `real` (BridgeStore.append: re-read log + fold + flush state.json) | 7.35 | 10.12 | 11.19 | 138 ev/s | 14.48 s | **139 MB** |
| node `jsonl` (chỉ append+fsync, bỏ flush) | 1.90 | 2.63 | 3.07 | 508 ev/s | 3.94 s | 69 MB |
| rust `naive` (cùng thuật toán re-read như Node) | 23.43 | 29.91 | 34.38 | 49 ev/s | 40.45 s | 9.8 MB |
| **rust `fast` (sidecar: giữ fd + head trong memory, O(1) append)** | **0.33** | **0.41** | **0.64** | **2925 ev/s** | **0.68 s** | **7.3 MB** |

So sánh sidecar (`fast`) với cách Node đang chạy (`real`):
- append p50 nhanh hơn **~22×** (0.33 ms vs 7.35 ms), p95 **~24×**
- throughput **~21×** (2925 vs 138 ev/s)
- RAM process **~19×** ít hơn (7.3 MB vs 139 MB)
- replay/đọc lại validate 2000 events: rust 15 ms, node 4.6 ms (Node đọc nhanh hơn ở vòng này vì không clone string 2 lần như bản naive của Rust — không phải bottleneck của sidecar vì sidecar không re-read mỗi append)

Ghi chú trung thực: bản `naive` của Rust (re-read toàn bộ log mỗi append) chậm hơn
cả Node `real` (23 ms vs 7.3 ms p50) do đọc file 2 lần + clone chuỗi mỗi dòng — điểm này
củng cố kết luận: **phải giữ head trong memory + fd mở** (đúng thiết kế `fast`), không
được re-read như `BridgeStore.append` hiện tại.

## 3. ConPTY + Job Object native — `conpty_demo.exe`

```json
{"ok": true, "conpty_bytes": 113, "stream_ms": 1071.9, "child_exited_on_own": true,
 "exit_code": 0, "reaped_by_kill_on_close": true, "mem_before_mb": 1.0, "mem_after_mb": 1.0}
```

- Spawn child trong Job `KILL_ON_JOB_CLOSE` **ngay lúc creation** qua
  `PROC_THREAD_ATTRIBUTE_JOB_LIST` (không race với `AssignProcessToJobObject`) +
  ConPTY qua `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE`, `STARTF_USESTDHANDLES` với std
  handles NULL + `bInheritHandles=0` — đúng recipe `win32-process/src/process.ts`
  (bản đầu inherit=1 làm output rò ra console cha và treo ReadFile — đã ghi nhận).
- Stream output thật qua pipe ConPTY (mẫu có ANSI escape + `conpty-alive`/`conpty-done`).
- Đóng pseudoconsole + job handle → child bị reap bởi kill-on-close, không cần
  TerminateProcess. Private memory 1.0 MB trước/sau (không leak).

## 4. Kích thước binary

| binary | size |
|---|---|
| `axio-sidecar.exe` | 1.98 MB (đã gồm SQLite bundled) |
| `conpty_demo.exe` | 187 KB |

So với Electron shell ~235 MB exe + 199 MB app.asar + ~2.2 GB RAM runtime.

## 5. Cách tái hiện

```powershell
$env:RUSTUP_HOME='C:\Users\My PC\scoop\persist\rustup-msvc\.rustup'
$env:CARGO_HOME='C:\Users\My PC\scoop\persist\rustup-msvc\.cargo'
cd native/sidecar && cargo build --release
# store.js thật từ HEAD:
git show HEAD:extensions/jev-hub-bridge/src/store.js > $env:TEMP/store.js
node bench/bench-node.mjs $env:TEMP/store.js <home> 2000 real
target/release/axio-sidecar.exe bench --home <home2> --n 2000 --mode fast
node bench/interop.mjs $env:TEMP/store.js target/release/axio-sidecar.exe <work>
target/release/conpty_demo.exe
```

## 6. Kết luận cho quyết định tiếp theo

- Journal + writer lock + ConPTY/Job hoàn toàn port được sang Rust với **tương thích
  file 100%** và số liệu tốt hơn rõ rệt (RAM ~7 MB, append O(1), 2925 ev/s).
- `state.json` (snapshot/fold) hiện do Node tự rebuild từ events — phase sau port fold
  sang Rust hoặc để Node giữ projection, sidecar chỉ làm canonical log + lock.
- Bước tiếp theo đề xuất: (a) sidecar `serve` nhận toàn bộ `append` của bridge qua TCP
  và Node chỉ đọc (`eventsSince`/replay), đo end-to-end trong app thật; (b) port
  `win32-process` ConPTY spawn sang sidecar, so sánh với bản koffi hiện tại (137/137 test);
  (c) sau đó mới tới Tauri để bỏ Electron/Node ở vỏ desktop.
