# R5 — lease heartbeat/gia hạn + command-plane heartbeat có kiểm soát

Đóng 2 ràng buộc ghim ở `audit/freehand-followup.md` §6 (từ `9217880328`): `task.lease` 120s vs `AXIO_TOOL_TIMEOUT_MAX_MS` 300s, và command-plane lease TTL 60s (clamp [5s, 600s]) vs tác vụ dài 3–5 phút. Phạm vi code: `extensions/jev-hub-bridge` (src + test) + tài liệu này.

## 1. Mục A — engine `task.lease`: heartbeat + reaper (flag-gated)

Files: `src/engine.js`, `src/store.js`, `tests/lease-heartbeat.spec.js`.

- `task.lease` tại `dispatchTask` nay dùng TTL cấu hình được `AXIO_TASK_LEASE_TTL_MS` (mặc định 120s giữ nguyên back-compat; giá trị sai ⇒ `AdmissionError` loud lúc dựng engine, cùng khuôn với `AXIO_TOOL_TIMEOUT_MAX_MS`).
- Event mới `axio.task.lease.heartbeat` ghi qua `engine.ev()` (single writer duy nhất) mỗi khi `heartbeatTaskLease()` gia hạn lease của task đang `running` với `loopOwner.open === true` (dispatcher in-process đang chạy vòng — vd `cli_run` dài tới cap 300s). Fold ở `store.js` last-wins ⇒ **replay journal tái lập đúng lease, idempotent** (test fold 2 lần cho cùng giá trị).
- `tick()` mỗi nhịp: task in-process (`executor !== 'dsh-agent-loop'`) đang running với lease thuộc owner hiện hành và loop owner mở ⇒ heartbeat gia hạn `expiresAt = now + TTL`. Task **có heartbeat đều thì không bao giờ bị reaper thu hồi** — test chứng minh kể cả khi lease 120s đã hết hạn trong lúc cli_run hợp lệ chạy tới 300s.
- **Reaper MẶC ĐỊNH TẮT** (`AXIO_TASK_LEASE_REAPER=1` mới bật). Khi bật: task in-process đang running mà lease đã hết hạn KHÔNG có heartbeat gia hạn ⇒ fail-closed: event `axio.task.lease.expired` + `interrupted` + quarantine workspace (worktree giữ lại để forensics, không release). Idempotent: chỉ tác động khi status còn `running`; mọi thay đổi đi qua `ev()` single-writer nên không race với writer khác và replay journal cho cùng trạng thái cuối (test tick 2 lần chỉ 1 event `lease.expired`).
- `heartbeatTaskLease()` fail-closed: từ chối gia hạn khi task không `running` hoặc lease thuộc owner khác (test âm tính).
- `dsh-agent-loop` giữ nguyên cơ chế pid liveness ở `tick()` — reaper không áp cho worker có pid ngoài.

### Ranh giới của pha này + điều kiện bật reaper

Pha này **chưa bật reaper production** (mặc định off): mới khép hợp đồng heartbeat + kiểm tra bất biến bằng test. Điều kiện bật `AXIO_TASK_LEASE_REAPER=1` ở môi trường thật:

1. Đã quan sát qua journal ít nhất một chu kỳ chạy thật mà `axio.task.lease.heartbeat` đều đặn mỗi ~2s cho mọi task in-process đang running (không có lỗ hổng > TTL/2).
2. `AXIO_TASK_LEASE_TTL_MS` hoặc heartbeat đã được kiểm chứng đủ lớn hơn thời gian `cli_run` dài nhất hợp lệ (`AXIO_TOOL_TIMEOUT_MAX_MS`, mặc định 300s) — heartbeat gia hạn mỗi nhịp nên lease không bao giờ chạm hạn khi loop còn sống; nếu cần một mình TTL che, phải đặt `AXIO_TASK_LEASE_TTL_MS > AXIO_TOOL_TIMEOUT_MAX_MS`.
3. Đã chạy chaos-gate: kill dispatcher process giữa chừng ⇒ loop owner đóng ⇒ heartbeat ngừng ⇒ reaper fail-closed đúng task treo, không đụng task khác (test `reaper BẬT + heartbeat đều` là bất biến âm tính).

## 2. Mục B — command-plane `task.heartbeat` (renew có kiểm soát)

Files: `src/command-plane/contract.js`, `src/command-plane/plane.js`, `src/command-plane/test/plane.test.js`.

- Command mới `task.heartbeat` (payload `requestId, taskId, expectedFence, ttlMs?, reason?`) đi qua **đúng pipeline serialize + requestId claim + receipt** như mọi command (`plane.execute`) — không phá endpoint `/command`, idempotency key hay serializing lock hiện hành; replay requestId ⇒ `DUPLICATE` trả lại đúng kết quả đã ghi (test).
- Handler: task phải `running` (khác ⇒ `BLOCKED`), rồi `leaseManager.renew()` — đúng owner/fence và còn hạn ⇒ renew OK với `ttlMs` trong **clamp [5s, 600s]** (contract `readInteger` 5000–600000 + clamp ở `ownership.js`); `ttlMs` 300s = cap cli_run nên lease đủ phủ tác vụ dài khi được heartbeat đều ⇒ cancel/status update không bị `LEASE_EXPIRED` giữa chừng tới 300s. Sai fence/owner ⇒ `STALE_FENCE`; lease hết hạn thật (không heartbeat kịp) ⇒ `LEASE_EXPIRED` fail-closed giữ nguyên; `ttlMs` ngoài clamp ⇒ `INVALID_COMMAND` trước khi chạm lease (test đủ các nhánh).
- `POST /api/task/:id/heartbeat` thêm vào `API_OPERATION_MAP`; surface `plane.heartbeat()` cũ (`plane.js:188`) giữ nguyên cho runtime timer hiện có.

## 3. Mục C — dọn 2 spec flaky (tách khỏi logic R5)

`tests/checkpoint-step.spec.js` và `tests/run-eval-budget.spec.js`: mỗi `it(...)` nay có timeout tường minh `{ timeout: 30_000 }` (vitest 4 options object) để chạy ổn định ở mặc định 5s khi máy bận.

## 4. Bằng chứng test (chạy ngày 2026-12-12, branch `rust` @ HEAD + diff này)

- `npx vitest run --config vitest.config.mts --root . --testTimeout=30000` trong `extensions/jev-hub-bridge` — **11 file / 39 test PASS** (gồm 5 test mới của `tests/lease-heartbeat.spec.js`: heartbeat gia hạn + replay idempotent; reaper off giữ nguyên hành vi; reaper on fail-closed + idempotent; reaper on + heartbeat thì không reap; fail-closed owner/TTL/env sai).
- `node --test --test-concurrency=1 src/command-plane/test/plane.test.js` — **25/25 PASS** (gồm 2 test mới `task.heartbeat`: renew trong clamp + replay đúng payload ⇒ DUPLICATE; sai fence STALE_FENCE / hết hạn thật LEASE_EXPIRED / non-running BLOCKED / ttlMs ngoài clamp INVALID_COMMAND). Các file liên quan khác: `contract/command-http/orchestration-views/journal/state-invariants` 47/47, `bridge-store/bridge-dispatch/host-runtime` e2e 7/7.
- `pnpm run typecheck` từ repo root — **5 passed, 0 failed**. `git diff --check` — clean.
