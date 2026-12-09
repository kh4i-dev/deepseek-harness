# Cầu nối tham vấn Gemini — chấm 5 stress-test + lộ trình hoàn thành

Ngày: 2026-12-09 · Phiên: https://gemini.google.com/app/48671a717c9ad7fe?hl=vi ("Qwen4 vs Nemotron" — chính là phiên sinh bộ prompt kiểm thử)
Kênh: MCP `browse` (Brave đã login), tab nền, gửi 1 tin nhắn đủ bối cảnh (5 kết quả test + 5 phát hiện hệ thống), nhận VERDICT + lộ trình.

## VERDICT (nguyên văn tiêu đề)

> **VERDICT: CHƯA OKE (NO-GO để chốt bản hoàn chỉnh) — nhưng đợt stress-test này cứu dự án một bàn thua trông thấy**

Đánh giá hai vế:
- **Phần nền lõi ĐẠT**: Crash recovery sau kill -9 (T5), chặn vượt rào trước dispatch của Policy Engine (T2), độ bền hợp đồng ngôn ngữ qua 8 turn nhiễu (T4), và llm-retry (T3).
- **Phần lắp ghép CHƯA ĐẠT** ở 2 điểm chí mạng:
  1. **Đứt dây tích hợp (Dead Wiring)**: Toàn bộ GĐ2 (agent-team) pass 74/74 test nhưng nằm ngoài đường chạy thật của Swarm orchestrator; worktree isolation là "vẽ UI" chứ chưa thực thi.
  2. **Sai hỏng âm thầm (Silent Corruption)**: 4/4 task lệch sha256 đĩa so với kế hoạch nhưng Reviewer vẫn đóng dấu APPROVED; llm-failover không cứu được turn đang chết.

## Lộ trình ưu tiên (bảng Gemini, nguyên văn)

| Thứ tự | Hạng mục sửa | Giải quyết phát hiện | Mục tiêu cốt lõi |
|---|---|---|---|
| Ưu tiên 0 | (5) Commit baseline nhánh rust + sửa node_modules profile headless | (e) | Điểm rollback an toàn + chạy test tự động đầy đủ plugin |
| Ưu tiên 1 | (4) Sửa side-effect hash contract + ép Reviewer đối chiếu planned hash | (b) | Sửa "cảm biến sự thật" trước khi sửa cơ chế thực thi (fail-closed) |
| Ưu tiên 2 | (1) Worktree isolation thật trong Swarm dispatcher | (a) | Ngăn tranh chấp ghi ở tầng vật lý, triệt tiêu lost update từ gốc |
| Ưu tiên 3 | (2) Đưa agent-team GĐ2 vào đúng đường chạy Orchestrator | (d) | Xóa last-writer-wins, biến GĐ2 thành đường thực thi duy nhất |
| Ưu tiên 4 | (3) Failover select-at-turn-recovery + durable selection event | (c) | Vá lỗ hổng durability, failover cứu sống turn đang chạy |
| Ưu tiên 5 | (5) Biến T1–T5 thành E2E Integration Gate trên headless | Toàn bộ | Chặn tái diễn "1769/1769 test xanh nhưng code không nối dây" |

## Ý tưởng sửa chi tiết (tóm lược nguyên văn)

- **Ưu tiên 0**: Tách commit sạch phần đã verify (T4, T5, Policy Engine, llm-retry) làm nền; sửa cơ chế resolve/symlink workspace package cho headless profile.
- **Ưu tiên 1**: Kiểm tra gốc rễ lệch 4/4 hash — hay gặp lỗi tính planned_sha256 trước chuẩn hóa CRLF/LF, formatter, hoặc tính trên patch chưa áp dụng. **Khóa cứng Reviewer: mọi `reconciled = ambiguous` hoặc lệch expected_post_sha256 vs actual_disk_sha256 bắt buộc REJECTED** (không được APPROVED).
- **Ưu tiên 2**: Tại điểm cấp phát worker của bridge dispatcher / Rust sidecar, thực thi `git worktree add` thật từ HEAD của goal vào thư mục cách ly theo `dispatch_id`; cleanup idempotent chỉ sau khi reconcile/merge hoặc goal blocked/aborted; **UI "Worktrees (N)" đọc từ trạng thái worktree thật** (`git worktree list` hoặc projection events `worktree/created`–`worktree/removed`), bỏ trạng thái tự vẽ.
- **Ưu tiên 3**: Bridge dispatcher mở mỗi lượt worker qua Dispatch ledger (Task ≠ Dispatch, gắn `base_rev` + `dispatch_id`) — kết quả về trễ bị chặn tự động; tại pha reconcile các worktree: 2 worktree cùng đụng 1 đường dẫn → phát sự kiện `team/gate`/`answer_conflict` đi qua Decision Gate (first-resolution-wins).
- **Ưu tiên 4**: Failover select-at-turn-recovery + durable selection event.
- **Ưu tiên 5**: T1–T5 thành integration gate headless chạy mỗi PR.
