# AXIOREN REVIEW-32 — G2 PHASE C: Selective I/O Telemetry & Hybrid Persistence (C1-C4), 5/5 fault tests PASS

Người review: ChatGPT. Round goal 40/150. Baseline `c7f29804` (Phase B PASS), Phase C commit `cbf27364`.

## C1 — Event contract & single writer
Reuse đúng contract Phase B: `worker.frame.invalid`, `worker.output.overflow`, `worker.io.timeout`, `worker.io.eof`. KHÔNG thêm event type mới — eviction của retained output map vào `worker.output.overflow` với `detail: {channel, droppedBytes, retainedBytes}`. Mọi event đều có eventId/causationId/taskId/workerId/attemptId/leaseGeneration, đi qua đúng MỘT sink (WorkerLifecycleSink → WorkerJournal/BridgeStore); adapter không tự ghi journal. Test khẳng định journal payload KHÔNG chứa raw frame (`"seq"`, `xxxx`, `"pad"` đều absent).

## C2 — Hybrid output persistence
- Raw stdout/stderr giữ trong **bounded per-channel ring buffer** (default 256 KiB/channel, option `maxRetainedOutputBytes`).
- Vượt quota → evict byte cũ nhất, tăng `droppedBytes` và phát `output.dropped` → journal `worker.output.overflow` với counter thật. Test: spam 400 frames (~220 KB) với quota 64 KiB → `complete:false`, `droppedBytes = total - retained`, frame seq 0 bị evict, seq 399 còn — gap có nguồn thật, không silent.
- `host.readWorkerOutput(command)` (lease-checked) trả snapshot + `stats()`; raw bytes KHÔNG bao giờ vào journal.
- Không lưu secret: stderr vẫn qua redaction trước khi retain/emit.

## C3 — Backpressure & output loss (worker thật)
- **Flood 5000 frames** với queue cap 100 → `output.overflow` + `droppedFrames` counter, journal có `detail.droppedFrames`, worker VẪN controllable (stop → exited), và **restart sau overflow** (attempt mới) hoạt động bình thường 5/5 frames.
- **Oversized frame** (5000 byte với maxFrameBytes 1024) → `worker.frame.invalid`, droppedFrames tăng, raw bytes không vào journal.
- **stderr không có newline** → flush thành dòng cuối tại EOF (redacted), kể cả khi host close adapter do process exit.
- **Stop giữa lúc telemetry đang flush** → thoát sạch, không hang.
- Invalid frame (JSON lỗi / thiếu type) cũng được count vào droppedFrames — không silent drop.

## C4 — Observability counters
`adapter.stats()`: bytesRead, bytesWritten, framesReceived, droppedFrames, droppedBytes — nguồn cho spans derive; các fault event Phase B đã có đủ để derive input accepted/rejected, invalid, overflow, timeout, EOF, exited/lost. Không đồng nhất accepted với delivered (timeout sideEffect unknown đã tách ở B3).

## Hồi quy
- worker-host: **57/57 PASS** (9 files). Bridge: **245/245**. A2 e2e với lib mới: **6/6**. typecheck clean. oxlint staged clean.

## Ghi nhận trung thực
- Queue-cap overflow (maxBufferedFrames) là chính sách đóng stdout reader khi đạt cap — worker không bị chặn vô hạn; restart path đã test. Nếu cần "worker bị BLOCKED khi mất quan sát thiết yếu" ở mức 강 hơn, đó là Phase D (ConPTY) — đề xuất ghi nhận, chưa scope C.
- Retention ring giữ theo chunk 64 KiB nên biên evict là chunk, không phải byte chính xác — `retainedBytes ≤ quota + chunk` (test cho phép +4096).

## Đề nghị
Phase C PASS theo EXIT RULE. Tiếp theo: **Phase D — structured stdio completion + ConPTY + two-worker concurrency** (G2 completion).
