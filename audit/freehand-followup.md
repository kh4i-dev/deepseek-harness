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
- Chaos gate re-run: xem `audit/r6-chaos-gate-headless.md` (T1 nay 33/33, tổng 124/0 GO).

## 5. Ba điểm kiến trúc từ nhận xét commit 34b98bdc2a (đã khép kín)

1. **Telemetry phản hồi cho model (không chỉ hậu kiểm):** mỗi `cli_run` result nay mang `timeoutMs` (đã áp dụng) và `elapsedMs` (đo thật quanh spawn/provider) ở cả nhánh restricted lẫn full-access — model thấy độ trễ của chính lệnh mình ngay trong tool result lượt kế tiếp, không cần đọc journal, không đụng vòng lặp lõi, không thêm system-reminder. `turnTelemetry`/`receipt.elapsedMs` trong `axio.dispatcher.run` vẫn giữ vai trò audit/benchmark.
2. **Tự khám phá khi đụng trần:** thông điệp `timeout-over-cap` và `invalid-timeout` đều ghi rõ giá trị cap hiện hành (`maxTimeoutMs` trong cả error string lẫn field); biên của `invalid-timeout` chặn chặt `0`, số âm, thập phân, `NaN`, `±Infinity`, chuỗi, boolean (`Number.isInteger` + `<= 0`), và `String()` thay `JSON.stringify` để NaN/Infinity vẫn đọc được trong lỗi. Over-cap trả TRƯỚC khi spawn/consume grant (đã có test: không grant, không audit privileged, không thư mục grants).
3. **Đối chiếu với cơ chế khóa/giám sát (R5):** xác minh trong code — engine `tick()` (mỗi 2s) chỉ kiểm pid sống của `dsh-agent-loop`, không kiểm lease với dispatcher in-process; `task.lease` 120s (`engine.js:952`) chỉ được đọc để hiển thị status (`bridge-engine.js:58`), không bị thực thi thu hồi; command-plane lease TTL mặc định 60s (clamp [5s, 600s], `ownership.js`) chỉ chặn *lệnh* qua plane (LEASE_EXPIRED), còn task đang chạy ghi journal qua `engine.ev` (single writer) nên không bị ảnh hưởng; `assign` nhận `ttlMs` tới 600s > cap 300s. Test mới chứng minh: task `axio-dispatcher` ở `running` với lease đã hết hạn 180s vẫn giữ nguyên `running` sau `tick()`, không quarantine/interrupted/workspace.released — tác vụ build/test hợp lệ tới 300s không bị gắn cờ treo giữa chừng.

## 6. Hai ràng buộc GHIM LẠI cho pha siết độ bền R5 sau này (không phải lỗi hiện tại)

Hiện tại không có xung đột (mục 5 đã chứng minh), nhưng nếu R5 nâng cấp cơ chế khóa thì 2 ngưỡng sau phải đi cùng nhau:

1. **`task.lease` (120s, `engine.js:952`) vs `AXIO_TOOL_TIMEOUT_MAX_MS` (300s):** hiện `task.lease` chỉ display-only. Nếu R5 biến nó thành reaper thu hồi task treo THẬT, thì 120s < 300s sẽ thành xung đột — một `cli_run` hợp lệ 5 phút sẽ bị reaper giết giữa chừng. Lúc đó hoặc heartbeat/gia hạn lease trong lúc `cli_run` đang chạy, hoặc ràng buộc `task.lease TTL > AXIO_TOOL_TIMEOUT_MAX_MS` và kiểm chứng bằng test (mở rộng test ở `tests/tool-timeout-telemetry.spec.js` phần lease).
2. **Command-plane lease TTL (mặc định 60s, clamp [5s, 600s]) vs tác vụ dài:** task đang chạy không sao (ghi journal qua `engine.ev`), nhưng lệnh can thiệp từ ngoài (cancel/status update) qua command-plane trong lúc `cli_run` chạy 3–5 phút sẽ đụng `LEASE_EXPIRED` nếu lease hết hạn. Bên gọi phải truyền `ttlMs` lớn hơn cap lúc `assign`, hoặc plane phải có heartbeat định kỳ gia hạn lease trong lúc task còn `running` (hiện plane chỉ expose `heartbeat()`, chưa có timer production — xem `plane.js:188`, `routes.js` heartbeat mới chỉ là SSE keep-alive).

> **Đã khép ở R5** (`audit/r5-lease-heartbeat.md`): (1) engine `task.lease` có heartbeat gia hạn qua event `axio.task.lease.heartbeat` khi loop owner còn mở — task có heartbeat không bao giờ bị reaper thu hồi, reaper mặc định TẮT (`AXIO_TASK_LEASE_REAPER=1` mới bật, điều kiện bật ghi trong audit doc); (2) command-plane có command `task.heartbeat` đi qua pipeline serialize + requestId (renew trong clamp [5s, 600s], đúng owner/fence thì OK, hết hạn thật vẫn `LEASE_EXPIRED` fail-closed) nên cancel/status update không bị chặn giữa chừng tới 300s.
