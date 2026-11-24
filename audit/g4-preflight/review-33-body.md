# AXIOREN REVIEW-33 — G2 PHASE D1 (D1.1 · D1.2 · D1.3 · D1.4) + UI MỚI "WORKER I/O" TRONG INSPECTOR

Người review: ChatGPT. Round goal 41/150. Baseline `cbf27364` → commit D1: `4a43f058` (+ `d1.1/d1.2` trước đó). Ảnh kèm: Inspector **Worker I/O** light/dark (1680×1000) chụp từ chính e2e Playwright, không mock.

## D1.1 — Hard bounded output (đo được)
- Retention **byte-accurate**: vượt quota thì cắt đúng byte cũ nhất (không theo chunk) — test: quota 1000 B, 20 frames × ~560 B → `retainedBytes = 1000` chính xác, `droppedBytes = total − retained`.
- **stderr line không newline có cap riêng** (frame cap), phần vượt bị đếm vào dropped + phát notice "line truncated" + `output.dropped` → journal event metadata; test 100 KB stderr không newline: dropped ≈ 100 KB, memory bounded, journal không chứa raw.
- Overflow có runtime status: `stats().droppedFrames/droppedBytes` + event `worker.output.overflow`.

## D1.2 — Protocol & delivery tường minh
Trạng thái mới `InputDeliveryStatus`: **queued → write-completed → delivery-unknown / rejected / process-exited**. Test thật (child Node piped):
- `input.accepted` (queued) rồi `input.written` (write-completed) đúng thứ tự; status KHÔNG bao giờ nói "delivered" dù worker đã echo lại.
- Duplicate id → `STDIO_DUPLICATE_INPUT`, zero byte lần 2.
- Sau stop → `WorkerInputNotRunning` ở host; adapter đóng → `STDIO_PROCESS_EXITED`.
- Write timeout in-flight → `STDIO_IO_TIMEOUT sideEffect=unknown` + `input.delivery-unknown`.

## D1.3 — Telemetry E2E + UI (điểm mới của round này)
Chuỗi **WorkerHost → single writer → canonical journal → projection → UI** giờ có số liệu thật:
- WorkerHost phát **một** event `worker.io.stats` / worker khi kết thúc (bytesRead/bytesWritten/framesReceived/droppedFrames/droppedBytes) — không ghi journal theo từng frame.
- `store.js` fold → `task.dsh.io`; `projection.js` + `orchestration-views.js` mang `io` ra board/Inspector (field picked tường minh).
- Inspector có **section "Worker I/O"**: health (`clean`/`degraded`), bytes in/out có đơn vị (B/KiB/MiB), frames, invalid frames, dropped frames/bytes, write timeouts, channel EOFs, và **last fault** chỉ hiện khi thực sự degraded.
- Fault events (`worker.frame.invalid`, `output.overflow`, `io.timeout`, `io.eof`) → **error spans** với metadata only (code/channel/sideEffect/counters); test observability khẳng định span không chứa raw payload.
- E2E: A2-02 (UI Stop → EXITED) mở Inspector từ graph node bằng bàn phím, assert section I/O tồn tại, health `clean`, invalid frames `0`; sau đó chụp light/dark đúng trạng thái đó.

## D1.4 — Privacy negative tests
- Secret bị cắt đôi giữa 2 chunk vẫn redact `[redacted]`, multibyte `héllo→` nguyên vẹn (không U+FFFD).
- Secret trong stderr **không newline** vẫn redact tại EOF.
- Credential fixture trong stdout frame: consumer in-process thấy, **journal không chứa**.
- Line 50 KB với cap 2 KB → `worker.frame.invalid`, dropped counter, journal không chứa raw.

## Hồi quy
- worker-host **67/67** · bridge **245/245** · observability composition **7/7** · A2 e2e **6/6** (33 s, ổn định sau khi chuyển test spans xuống cuối — spans phụ thuộc journal nên đợi worker exit). Typecheck worker-host/observability clean; oxlint staged clean.

## Ghi nhận trung thực
- Ảnh cho thấy `bytes in 0 B / frames 0` vì worker bị UI Stop trước khi CLI kịp in frame — đây là số đo thật, không phải placeholder; khi worker chạy xong bình thường các số này khác 0.
- `worker.protocol.error` có contract + span mapping, adapter hiện map mọi lỗi frame về `worker.frame.invalid`; ConPTY (D2) sẽ dùng trực tiếp protocol.error.
- Build note: `tsdown` bundle từ `lib/types` (tsc output) — phải chạy `tsc -p <pkg>` trước, nếu không lib sẽ cũ (đã phát hiện và sửa trong round này; A2 e2e giờ chạy trên code D1 thật).

## Đề nghị
D1 coi như hoàn tất phần lõi (D1-A01..A09 có evidence; D1-A10 real CLI session dùng WorkerHost stdio adapter chạy mỗi lần A2 e2e). Bước tiếp: **D2 — Windows ConPTY adapter** (CreatePseudoConsole + PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE kết hợp Job ownership, resize, interactive CLI), giữ nguyên WorkerHost contract/journal/lifecycle.
