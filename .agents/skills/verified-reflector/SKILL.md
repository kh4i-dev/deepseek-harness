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
