# R4c Report — Closed-Loop Merged-Writes Sync (đã Gemini duyệt PASS & SEALED)

Trạng thái: R4c APPROVED (PASS & SEALED) — START R5 theo đặc tả Gemini.

## Kết quả live E2E (đã gửi Reviewer)
- goal ozyoew / orch14 / 80 events: gate resolved (seq 42) → replanned (seq 43, newSha=6baceae0) → redispatch (seq 46) → settled (seq 50) → reviewer APPROVED (seq 60, blockers=[]) → done (seq 61) → verdict verified (seq 62).
- config.ts cuối: timeout_ms=5000, retries=3, backoff=true — đủ 2 trường, 0 lost update.

## R5 — đặc tả Gemini chốt (thực thi tiếp)
1. Durability Sync Barrier: mọi mutation trọng yếu (gates/resolve, settle, replanned, verified) chỉ trả HTTP 200 sau khi event seq tương ứng flush xuống đĩa (Write-Ahead Commit Gate — syncBarrier(seq) trong store.js).
2. Torn-Tail Recovery: rebuild() kiểm tra frame JSONL cuối; torn write cắt an toàn tới seq hợp lệ.
3. Waterfall Priority Lock: per-goalId serialized priority mutex P0 (Gate Resolve/Replan) > P1 (Settle/Reviewer Verdict) > P2 (New Dispatch/Worktree GC).
4. Stale Fence & GC Guard: request trễ → 409 kèm currentHeadSeq; POST /worktrees/gc không thu hồi worktree của goal chưa verified/đang giữ lock.
5. Negative tests: torn-tail recovery, priority race (2× resolve + settle trễ + GC đồng thời → đúng 1 thắng 200, trễ 409), live T1/T2 NIM thật.
6. Clean diff: git diff --check = 0, agent-loop SRC diff = 0, commit SHA thật.
