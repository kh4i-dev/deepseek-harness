# R3 Instructions — Dispatch Ledger Default-On (từ Gemini Reviewer, 10/12)

## VERDICT history
- R1: PASS (6 commits baseline + retained/GC + negative).
- R2: PASS (setProject auto không đè mode + negative WORKSPACE_NOT_GIT fail-loud; root cause chốt bằng pid/engine-tag — KHÔNG có dual instance, là setProject mutate singleton).

## R2 nợ đã chốt sạch (Gemini xác nhận)
- 2 skipped = SKIPPED có chủ đích (Agent Note gated + Windows platform-gated).
- .gitignore sạch; agent-loop SRC diff = 0 (test expectations tách commit cf8dfe8).
- Lưu ý UI giữ lại: người dùng vẫn chạy được workspace non-git khi gửi TƯỜNG MINH `workspaceMode: 'shared'` — chỉ chặn fail-closed khi auto hạ engine đang chạy worktree.

## R3 — Single choke-point Dispatch Ledger (Default-On)
1. `engine.dispatchTask` — ngay đầu, TRƯỚC rẽ nhánh executor:
   - Mở bản ghi Dispatch Ledger: `{task_id, dispatch_id, attempt_no, base_rev, executor_kind}` (Task ≠ Dispatch).
   - Emit durable `team/dispatch` vào journal.
   - Truyền `(dispatch_id, base_rev)` vào dsh-executor (process con) hoặc axio-dispatcher (in-process).
2. **Settle single cửa:** cả 2 executor trả kết quả kèm `dispatch_id` ban đầu về `settle_attempt`.
   - dispatch_id superseded/cancelled/không khớp active → **`stale-result-rejected`** fail-closed, cấm ghi/merge đĩa.
   - forged/unknown dispatch_id → REJECTED, đĩa sạch.
3. **Default-On:** bỏ opt-in; schema_version đồng bộ TS agent-team ↔ Rust sidecar.
4. Phạm vi: CHỈ Dispatch Ledger (Decision Gate + bỏ last-writer-wins để R4).

## Exit Gate
- Swarm thật cả 2 nhánh executor: journal có `team/dispatch` (task_id, dispatch_id, base_rev) + `settle_attempt` khớp active dispatch.
- Negative #1: Dispatch #1 supersede bởi #2 → bơm kết quả #1 trễ → event `stale-result-rejected`, không ghi đè state #2.
- Negative #2: bơm dispatch_id không tồn tại → REJECTED fail-closed, đĩa sạch.
- Báo cáo 5 mục + `git diff --check` = 0 → DỪNG chờ VERDICT R4.

## Kế hoạch đầy đủ (R3→R11) đã lưu trong phiên Gemini — tóm tắt
R3 ledger · R4 gate+bỏ LWW · R5 durability barrier+waterfall lock · R6 chaos gate T1-T5+philosophy sync · R7 checkpoint-per-step · R8 eval+token budget · R9 architect/editor (zero loop surgery) · R10 soak real repo · R11 README pair + release v1.0.0-rc1.
