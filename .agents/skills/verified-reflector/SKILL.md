---
name: verified-reflector
description: End-of-session reflector for the verified-hindsight-loop sandbox — reads ephemeral fix traces, recalls verified lessons from the Hindsight sandbox bank, classifies each lesson into Rule/Skill vs Hard Hook vs Tool Wrapper, and writes git-diff proposals for human review. Never auto-applies. Use after a fix session with repeated failures or breaker trips, or on demand.
---

# Verified Reflector (Outer Loop)

Outer loop của sandbox Verified Inner Loop (xem `docs/02-fork-blueprint.md` §5 trong repo). Bạn KHÔNG sửa code trực tiếp từ skill này — đầu ra duy nhất là **đề xuất patch cho người duyệt tay**.

## Khi nào dùng

- User yêu cầu reflect / tổng kết phiên sau khi có breaker trip (`REPEAT_FAILURE`) hoặc nhiều lần sửa cùng một lỗi.
- Cuối phiên làm việc trong repo có bật plugin `verified-hindsight-loop`.

## Inputs

1. **Trace tạm**: `.dsh/verified-loop/traces/<sessionId>.jsonl` — record có `phase` (`tool-fail`/`tool-ok`/`verify-fail`/`verify-pass`), `errorSignature`, `errorNormalized`, `targetFiles`, `checkStatus`.
2. **Lesson đã verify trong Hindsight sandbox bank** (`coding-agent::sandbox-test`): dùng tool `hindsight_search_pages`/`hindsight_read_page`/`hindsight_reflect` nếu plugin chính chủ đang mount, hoặc gọi thẳng daemon `http://127.0.0.1:9077/v1/default/banks/coding-agent%3A%3Asandbox-test/memories/recall`. KHÔNG đọc/ghi bank dự án thật từ skill này.
3. **Trạng thái breaker**: hỏi plugin (nếu có command) hoặc suy từ trace (≥3 `tool-fail` cùng signature).

## Workflow

1. Đọc trace các phiên gần (trong retention window); gom nhóm theo `errorSignature` + `module`.
2. Với mỗi nhóm có transition `FAIL → verify-pass`: recall lesson tương ứng trong sandbox bank (metadata `verified: true`, tag `verified-fix`).
3. Phân loại EACH bài học vào đúng tầng sửa:
   - **Rule/Skill**: sai lệch hiểu biết/thói quen → sửa prose (rule block, SKILL.md, AGENTS.md) — xuất thành diff của file docs.
   - **Hard Hook**: lỗi tất định phải chặn (lặp file, signature nguy hiểm) → sửa config/registry của breaker hoặc guard — xuất thành diff của config plugin.
   - **Tool Wrapper**: lỗi thuộc tầng tool (schema, output quá dài, thiếu guard riêng) → xuất thành diff của tool package liên quan.
4. Xuất MỖI đề xuất thành patch file: `.dsh/verified-loop/proposals/<YYYY-MM-DD>-<topic>.patch` (định dạng `git diff` áp dụng được bằng `git apply`). Kèm dòng metadata trong patch comment: signature, module, bằng chứng FAIL→PASS (ts của `tool-fail` và `verify-pass` trong trace), lesson đã scrubbed.
5. In tóm tắt cho user: bao nhiêu đề xuất, tầng nào, file patch ở đâu. **Không tự `git apply`, không tự sửa source.**

## Guardrails

- Chỉ đề xuất từ bài học `verified: true` hoặc bằng chứng trace FAIL→PASS rõ ràng; KHÔNG biến log fail thô/thất bại chưa kiểm chứng thành "quy tắc".
- Không bao giờ đưa secret vào patch/đề xuất — nếu trace còn sót gì nghi secret, redact trước khi viết.
- Sandbox bank only (`coding-agent::sandbox-test`); không retain/ghi vào bank nào khác từ skill này.
- Single-agent: không spawn subagent để reflect.

## Review Gate & Optimal Stopping (Bắt buộc)

### 1. Phân loại bằng chứng (Chỉ được đề xuất sửa nhóm P0)
Mọi vấn đề tìm thấy từ session trace hoặc Hindsight `recall` PHẢI xếp vào đúng 1 trong 3 nhóm kèm trích dẫn `file:line` hoặc `error_signature`:
- **P0 — Blocker (Được phép xuất `git diff`):**
  - Lỗi thực sự làm fail kiểm chứng cứng (test/lint/typecheck/build) hoặc vi phạm guardrail (lộ secret, chạm core, ghi bank sai).
  - Lỗi lặp lại có hệ thống: cùng một `error_signature` đã xuất hiện ở **>= 2 phiên khác nhau** (xác nhận qua Hindsight `recall`) hoặc từng kích hoạt Circuit Breaker trong phiên hiện tại.
- **P1 — Unverified Risk (CHỈ ghi nhận, CẤM tạo patch):**
  - Giả định về hiệu năng, khả năng mở rộng, hoặc edge case chưa có bằng chứng lỗi thực tế trong trace.
- **P2 — Style / Preference (BỎ QUA hoàn toàn):**
  - Đổi tên, viết lại cú pháp theo gu model, thêm/bớt tầng trừu tượng hoặc refactor khi hệ thống đang chạy đúng.

### 2. Điều kiện dừng cứng (Stop Condition)
- Kết quả **`VERDICT: NO-OP (Không cần vá)`** là một kết quả **thành công và được khuyến khích** nếu không có mục nào đạt chuẩn P0. Không được tự bới thêm lỗi để lấp đầy báo cáo.
- **Tối đa 1 bản vá gọn cho mỗi phiên phản tư** (chọn đúng 1 tầng sửa ưu tiên: `Hard Hook` > `Tool Wrapper` > `Rule/Skill`). Không sửa dàn trải nhiều tầng cùng lúc.
- Không đề xuất sửa ngược lại một quyết định thiết kế đã pass kiểm chứng ở phiên trước nếu không có lỗi mới phát sinh (chống dao động kiến trúc).

### 3. Định dạng đầu ra bắt buộc
- `VERDICT`: `PATCH_PROPOSED` hoặc `NO-OP`
- `EVIDENCE`: Danh sách P0 (nếu có) kèm `error_signature` / `file:line` + số lần lặp.
- `DEFERRED (P1)`: Tối đa 3 gạch đầu dòng ghi nhận rủi ro chưa kiểm chứng (không kèm code sửa).
- `PROPOSED DIFF`: Chỉ xuất khi `VERDICT == PATCH_PROPOSED`.
