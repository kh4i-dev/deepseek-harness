# AXIOREN Rust Sidecar IPC Protocol v1.0

Tài liệu đặc tả giao thức IPC giữa Control Plane (`extensions/axioren-orchestrator`) và Rust Sidecar (`native/sidecar`) theo kiến trúc Hybrid (ADR-001).

## 1. Kiến trúc truyền tải

Sidecar chạy một TCP server chỉ lắng nghe trên loopback `127.0.0.1:<port>` và giữ độc quyền single-writer lock trên `<home>/writer.sqlite`.

- **N-API synchronous client** (`native/sidecar/src/ipc.rs`): hàm `sidecarRequest(port: number, timeoutMs: number, requestJson: string): string` dùng trong Node để giữ API đồng bộ với `BridgeStore`.
- **TCP line-delimited JSON** (`native/sidecar/src/main.rs`): mỗi request và response là một dòng JSON kết thúc bằng `\n`.

### Giới hạn mặc định
- Max request line: `16 MiB` (`16 * 1024 * 1024` bytes)
- Max response line: `64 MiB` (`64 * 1024 * 1024` bytes)
- Timeout tối thiểu (N-API): `1 ms`

### Xác thực
- Khi biến môi trường `AXIO_SIDECAR_TOKEN` được đặt trên process `axio-sidecar serve`, mọi request JSON phải mang `"token": "<secret>"`.
- Token sai hoặc thiếu trả `{"ok":false,"error":"unauthorized"}`. Token tuyệt đối không được ghi vào log, ready file, hoặc thông báo lỗi.

### Ready File
Khi `serve --ready-file <path>` sẵn sàng nhận kết nối, sidecar ghi một dòng JSON:
```json
{"ok":true,"serving":true,"port":58786,"head":0,"pid":17840,"version":"1.0.0"}
```

## 2. Operations (`op`)

Mọi request là JSON object có trường `"op"` (và `"token"` nếu bật auth):

| `op` | Request fields | Success response |
| --- | --- | --- |
| `ping` | `{}` | `{"ok":true,"pong":true,"head":<number>}` |
| `health` | `{}` | `{"ok":true,"status":"healthy","version":<string>,"pid":<number>,"uptime_ms":<number>,"head":<number>,"active_connections":<number>,"total_appends":<number>,"rss_mb":<number>,"writer_lock_held":true}` |
| `head` | `{}` | `{"ok":true,"seq":<number>}` |
| `append` | `{"type":<string>,"goalId"?:<string\|null>,"taskId"?:<string\|null>,"payload"?:<any>}` | `{"ok":true,"event":{"seq":<number>,"at":<iso8601>,"type":<string>,"goalId":<string\|null>,"taskId":<string\|null>,"payload":<any>}}` |
| `events_since` | `{"seq"?:<number>,"limit"?:<number>}` | `{"ok":true,"events":[...]}` |
| `projection` | `{}` | `{"ok":true,"head":<number>,"state":{...}}` |
| `shutdown` | `{}` | `{"ok":true,"stopping":true}` |

Mọi lỗi nghiệp vụ hoặc request không hợp lệ trả về:
```json
{"ok":false,"error":"<message>"}
```

## 3. Mã lỗi chuẩn (Node & CLI)

- `SIDECAR_BINARY_MISSING`: không tìm thấy binary `axio-sidecar` (hoặc path trong `AXIO_SIDECAR_BIN`).
- `SIDECAR_IPC_FAILED`: lỗi kết nối/đọc/ghi TCP hoặc vượt quá giới hạn kích thước/timeout tại tầng N-API.
- `SIDECAR_INVALID_RESPONSE`: phản hồi từ sidecar không phải JSON hợp lệ.
- `SIDECAR_REFUSED`: sidecar trả về `{"ok":false,...}`.
- `writer-busy` (exit code `3`): `<home>/writer.sqlite` đang bị process khác giữ transaction lock `BEGIN IMMEDIATE`.

## 4. Quy tắc Fail-Closed

- Node `BridgeStore` khi cấu hình `{ sidecar }` **không bao giờ** fallback ghi trực tiếp vào `events.jsonl` nếu IPC thất bại.
- `append` chỉ tăng `seq` liên tiếp `head + 1`; dữ liệu JSON hỏng ở cuối log (torn tail) bị cắt bỏ an toàn khi mở lại mà không làm lệch chuỗi `seq`.
