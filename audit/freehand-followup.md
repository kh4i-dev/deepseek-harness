# Freehand follow-up report — model-selectable tool timeout + per-turn telemetry

## 1. Phạm vi (Neon duyệt "làm cả 2 mục")
Hai mục còn lại của bài đánh giá Freehand, áp dụng trong `extensions/jev-hub-bridge`:
1. Model chọn `timeoutMs` cho từng `cli_run` nhưng bridge chặn ở hard-cap `AXIO_TOOL_TIMEOUT_MAX_MS` — vượt cap ⇒ fail-closed **trước khi spawn/consume grant**.
2. Telemetry per-turn: `elapsedMs` từng receipt + `turnTelemetry` (modelElapsedMs, usage, toolCalls, toolElapsedMs) vào event durable `axio.dispatcher.run`.

Phần còn lại của bài (cắt static prefix / MCP tool đọc file của OpenCode host cho tầng Architect) nằm ngoài repo này — là cấu hình `~/.config/opencode` của máy, không đụng trong vòng này.

## 2. Files đổi
- `src/dispatcher/cli-capability.js` — `resolveToolTimeoutMs()` export; `DEFAULT_TOOL_TIMEOUT_MS=30000`, `DEFAULT_TOOL_TIMEOUT_MAX_MS=300000`; `readTimeoutCap` đọc `AXIO_TOOL_TIMEOUT_MAX_MS` (sai ⇒ throw lúc dựng adapter, fail loud); `createGrantedCli` nhận option `maxTimeoutMs`, check over-cap/invalid ngay đầu `execute()` trước mọi nhánh restricted/full-access; `timeoutMs` đã resolve ghi vào result + audit (`restricted.executed`, `privileged.authorized`).
- `src/axio-dispatcher.js` — `execute()` trả thêm `turnTelemetry` (per-turn modelElapsedMs từ m1, usage, toolCalls, tổng toolElapsedMs).
- `src/engine.js` — event `axio.dispatcher.run`: payload thêm `turnTelemetry`, mỗi receipt thêm `elapsedMs`.
- `tests/tool-timeout-telemetry.spec.js` (mới) — 6 test.
- README pair (EN+ZH) + `README.i18n.yaml` — thêm env `AXIO_TOOL_TIMEOUT_MAX_MS` + đoạn telemetry/timeout; pairing re-recorded, check consistent.

## 3. Bằng chứng test (6/6 PASS)
- `resolveToolTimeoutMs`: thiếu ⇒ default 30s; hợp lệ ⇒ pass; `0/-5/1.5/'abc'/true` ⇒ `invalid-timeout`; vượt cap ⇒ `timeout-over-cap` kèm `maxTimeoutMs` + `requestedTimeoutMs`.
- **Negative fail-closed**: `timeoutMs = cap+1` ⇒ `ok:false, code:'timeout-over-cap'`, `authorizeFullAccess` không được gọi (grant không bị consume), không có audit `privileged.*`, không có thư mục grants, không spawn process nào.
- Model chọn thật: `timeoutMs: 400` trên lệnh sleep 60s ⇒ `timedOut:true`, `result.timeoutMs === 400`, audit `privileged.authorized.timeoutMs === 400`.
- Không truyền ⇒ `result.timeoutMs === 30000` (hành vi cũ không đổi byte).
- Env `AXIO_TOOL_TIMEOUT_MAX_MS=1000` ⇒ cap 1000 áp dụng; env `'abc'` hoặc option `maxTimeoutMs: -1` ⇒ constructor throw (fail loud lúc dựng).
- Telemetry: dispatch thật qua engine — event `axio.dispatcher.run` có `turnTelemetry.length === 2` (`modelElapsedMs` 7/3 khớp `elapsedMs` của fake callModel, `usage` đúng, `toolCalls` 1 ở turn đầu), `receipts[0].elapsedMs` là số ≥ 0, task `done`.

## 4. Regression
- Bridge vitest: **32/32 PASS** (9 spec files).
- Legacy node --test các suite đụng cli-capability: cli-capability + dispatcher + p4-sandbox-permission + policy = **36/36 PASS**.
- agent-team + llm-failover + llm-retry: **138/138 PASS**.
- `git diff --check` = 0; agent-loop SRC diff = 0; vendor diff = 0.
- `verify-translation-pairing` cho README pair: consistent.
- Chaos gate re-run: xem `audit/r6-chaos-gate-headless.md` (T1 nay 32/32).
