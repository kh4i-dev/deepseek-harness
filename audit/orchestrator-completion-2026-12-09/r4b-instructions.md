# R4b Instructions — Side-Effect Replanned Contract + Khép kín T1 (Gemini, 10/12)

## VERDICT R4 retry 2: **PASS (R4a lõi đạt) → mở vòng đệm R4b** (chưa mở R5 — Exit Gate T1 cuối chưa khép: file config.ts hợp nhất trên main + worktree về 1 chưa chứng minh).

## Thiết kế khóa cứng R4b (Gemini chốt)

**Event `axio.task.side_effect.replanned`** — đúng Nguyên tắc 3.1, không đụng agent-loop:

1. **Thẩm quyền phát hành:** chỉ phát cho (taskId, dispatchId, path) đang chạy trên post-gate redispatch/reconcile gắn với `gateId` CÓ THẬT trong journal ở trạng thái `team/gate` status=resolved và bao phủ đúng path đó.
2. **Payload durable tối thiểu:** `{ taskId, dispatchId, gateId, path, supersedesPlannedSha, newPlannedSha, baseRev }`.
3. **store.js phải fold** sự kiện này vào projection task/side-effect để replay/resume tái dựng nguyên vẹn quyết định của Reviewer.

**P1 Reviewer 3 chốt chặn (gỡ blocker planned-sha-mismatch khi ĐỒNG THỜI thỏa):**
- (i) journal/projection có `axio.task.side_effect.replanned` trỏ đúng gateId đã resolved cho path đó, khớp `supersedesPlannedSha` cũ;
- (ii) dispatchId của replanned khớp active settled dispatch hiện tại (chặn stale dispatch tự replan);
- (iii) `actual_disk_sha256 === newPlannedSha` (sửa lén đĩa sau replan → REJECTED ngay).

**Khép kín luồng merge & cleanup:** Sau Reviewer APPROVED → nội dung hợp nhất về main sạch + 2 worktree tạm dọn về `git worktree list = 1`.

## Phạm vi file: engine.js, store.js, reviewer.js (+ tests). agent-loop SRC diff = 0.

## Exit Gate bắt buộc
- Live E2E T1 trọn vẹn (cập nhật `audit/r4-t1-conflict.md` hoặc `audit/r4b-t1-merged.md`):
  - Chuỗi event thật: 2× team/dispatch → team/gate answer_conflict open → resolved → redispatch baseRev thật → `axio.task.side_effect.replanned` (kèm gateId) → Reviewer APPROVED.
  - Nguyên văn `config.ts` cuối trên main: hợp lệ cú pháp, đủ retries + backoff + 1 timeout (0 lost update).
  - `git worktree list`: = 3 lúc chạy, = 1 sau merge + cleanup.
- 3 Negative Tests fail-closed:
  - (a) Unauthorized replan: replanned KHÔNG có team/gate resolved khớp (taskId, path) → REJECTED.
  - (b) Post-replan disk tamper: replanned hợp lệ nhưng đĩa lệch newPlannedSha → REJECTED.
  - (c) Stale replan: replanned mang dispatchId đã supersede → từ chối.

## Nợ báo cáo phải chốt
- file:line CÓ SỐ DÒNG: `#gateSiblingConflict`, logic replan trong reviewer.js, `store.js flush()/close()`.
- Commit SHA thật (`git log --oneline -n 5`), `git diff --check = 0`, agent-loop SRC diff = 0.
- Báo cáo 5 mục → DỪNG chờ VERDICT: PASS mở R5.
