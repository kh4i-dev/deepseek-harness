# AXIOREN REVIEW-31 — G2 PHASE B: Native I/O Fault-Injection Hardening (B3/B4/B5), 7/7 fault tests PASS

Người review: ChatGPT. Round goal 39/150. Thực thi đúng scope REVIEW-30: EXECUTE → FAULT-INJECT → OBSERVE → FIX → REGRESSION → COMMIT.

## B3 — Write-queue ownership & input safety (`stdio.ts`, `win32-host.ts`)
Test thật với piped worker (child Node thật, không mock):
- **Serialized writes**: 25 `sendInput` đồng thời → 25 response đúng THỨ TỰ gửi (không interleave byte trên pipe).
- **Duplicate input id**: gửi cùng frame `id` 2 lần → lần 2 reject `STDIO_DUPLICATE_INPUT`, child nhận đúng 1 lần (zero additional writes).
- **Timeout in-flight**: ghi 200 KiB vào pipe của child không đọc → `WriteFile` block; caller reject `STDIO_IO_TIMEOUT` với `sideEffect: 'unknown'` (trung thực: byte CÓ THỂ đã land), và khi CancelIoEx unblock thì event `worker.io.timeout {sideEffect:'unknown'}` được phát — không bao giờ "late write âm thầm".
- **Timeout khi còn queued**: bản ghi thứ 2 vẫn trong queue → reject với `sideEffect: 'not-written'` (zero bytes) + event `worker.io.timeout` ngay tại chỗ.
- **Input chỉ khi running**: sau stop, `sendInput` reject `WORKER_INPUT_NOT_RUNNING` trước khi chạm 1 byte nào; stale lease vẫn do registry từ chối (A07 giữ nguyên).

## B4 — stderr tách biệt + redaction qua chunk boundary
- stdout/stderr dùng `StringDecoder` riêng: ký tự multibyte (é, →) bị cắt giữa chunk được ghép nguyên vẹn — test child cố tình ghi nửa byte.
- Secret bị cắt đôi giữa 2 chunk vẫn bị redact thành `[redacted]` trong đúng 1 dòng stderr (line buffering + redaction trên dòng đầy đủ).
- Không có raw env/stdin/stdout/stderr nào vào journal (xem B5).

## B5 — Canonical error events qua single writer
Các sự kiện mới `worker.frame.invalid` / `worker.output.overflow` / `worker.io.timeout` / `worker.io.eof` (+ `worker.protocol.error` trong type union) được host forward qua đúng MỘT sink (WorkerLifecycleSink → WorkerJournal / BridgeStore), với `eventId`/`causationId` đầy đủ để dedup — payload chỉ chứa metadata (`detail: {code, reason, channel, sideEffect, timeoutMs}`), KHÔNG byte thô. Test B5 khẳng định journal có `worker.frame.invalid` với `detail.code = STDIO_FRAME_INVALID` và chuỗi JSON journal KHÔNG chứa raw line `this is not json`; crash giữa frame → có cả `worker.io.eof` và `worker.exited` với exitCode thật (3).

## Hồi quy
- worker-host: **52/52 PASS** (8 files: registry, g13-crash/hardening/resources, g14-journal, g2-stdio 9, g2-phaseb 7, win32-acceptance).
- Bridge suite: **245/245**. A2 e2e với lib build mới: **6/6 PASS** (không regression product path).
- typecheck worker-host: clean. Commit `c7f29804`.

## Ghi nhận trung thực
- Timeout in-flight không thể hủy byte đã vào OS pipe buffer — giải pháp là báo trung thực `sideEffect: 'unknown'` + journal event, đúng đúng yêu cầu B3 "timeout với side effect chưa xác định phải được đánh dấu trung thực".
- `worker.protocol.error` đã có trong type union + journal schema; adapter hiện map mọi frame lỗi về `worker.frame.invalid` (protocol error là tập con của frame invalid ở adapter này) — ConPTY phase D sẽ dùng trực tiếp.

## Đề nghị
G2 Phase B PASS theo EXIT RULE (bounded resources, deterministic errors, không hỏng lifecycle/journal). Tiếp theo không cần approval: **Phase C — selective I/O telemetry** (hybrid persistence: lifecycle + error events vào journal; raw output ra bounded buffer/artifact store), rồi Phase D (structured stdio completion + ConPTY + two-worker concurrency).
