# R4 Instructions — Decision Gate + Xóa Last-Writer-Wins (Gemini Reviewer, 10/12)

## VERDICT history
- R1 PASS · R2 PASS (root cause setProject mutate — KHÔNG dual engine) · **R3 PASS** (ledger default-on single choke-point; live journal seq 8 open → 14 settled → 31 stale-rejected tự bắt lỗi repair double-settle; worktree thật).

## 3 chi tiết chốt gọn trong R4
1. **Repair/onRetry thẳng hàng**: retry/repair mở `dispatch_id` MỚI (attempt+1) — không double-settle vào dispatch cũ.
2. **baseRev thật**: ghi HEAD commit SHA thật (baseCommit) lúc mở dispatch/worktree thay vì fallback 0 — gốc đối chiếu 3-way giữa 2 worker.
3. **Projection khớp event**: agent-team projection đọc đúng `team/dispatch` (status=stale-rejected) và tái dựng ledger từ events.jsonl (không dựa Map in-memory).

## R4 phạm vi
- Decision Gate GĐ2 (first-resolution-wins, answer_conflict) vào **pha reconcile** Swarm.
- **Xóa/chặn cứng** last-writer-wins khi 2 worker sửa cùng file.
- 2 worktree cùng đụng 1 path + xung đột merge với baseRev thật: giữ nguyên vẹn cả 2 diff từ 2 worktree, emit `team/gate` (answer_conflict) — merge xuống repo gốc CHỈ sau resolution hợp lệ từ gate/resolver.
- Vá luôn repair/onRetry mở dispatch_id mới.

## Ràng buộc cứng
- agent-loop SRC diff = 0.
- Resolver KHÔNG đọc file đã ghi đè trên main — đối chiếu 2 diff nguyên vẹn từ 2 worktree.
- Không thêm hidden in-proc state ngoài projection events.jsonl.

## Exit Gate
- Live E2E T1 Swarm Conflict (GLM thật + git worktree thật): Worker A timeout=5000+retries:3, Worker B timeout=10000+backoff:true, song song 2 worktree:
  - 0 lost update (file đích hợp lệ, đủ 2 trường + 1 timeout chốt).
  - Journal có `team/dispatch` cả 2 worker + `team/gate`/`answer_conflict` + resolution thật.
  - `git worktree list > 1` khi chạy, về 1 sau reconcile + cleanup.
- Negative #1: merge/finalize conflict chưa có gate resolution → REJECTED, repo gốc không đổi hash. Resolution thứ 2 vào gate đã chốt → từ chối (first-resolution-wins).
- Negative #2: repair/onRetry → dispatch_id mới, không double-settle.

## Kế hoạch còn lại
R5 durability barrier + waterfall lock · R6 chaos gate + philosophy sync · R7 checkpoint-per-step · R8 eval + token budget · R9 architect/editor · R10 soak · R11 README pair + v1.0.0-rc1.
