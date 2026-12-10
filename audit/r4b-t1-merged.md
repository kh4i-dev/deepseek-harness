# R4b Live E2E — T1 (goal `p3pypu`, orch11, 10/12) — kết quả trung thực

## Đã chứng minh
- 2 worker song song, **2 worktree thật** (worktree list = 3 khi chạy).
- 2× `team/dispatch` open + settled đúng cửa; repair (nếu có) mở dispatch_id mới.
- `team/gate` answer_conflict open (seq 38) + task blocked fail-closed.
- `resolveGate` → **`team/gate resolved`** (seq 42) → **`axio.task.side_effect.replanned`** được emit thật (seq 43, newSha=8013cf70d7) → redispatch mở dispatch mới (seq 46) → settled (seq 50).
- P1 reviewer REJECT (seq 59-61): đĩa ≠ newPlannedSha — **fail-closed đúng hợp đồng**, không lách.

## Lỗ hổng chuỗi hợp đồng lộ ra (R4c — việc kế tiếp)
1. `resolveGate` chỉ thêm description resolution vào `task.spec.description`, **không cập nhật `spec.writes.content`** → planned sha256 (replanned newSha) không khớp nội dung worker NIM thực hiện → reviewer REJECT đúng hợp đồng (đĩa ≠ planned).
2. Fix đúng thiết kế: resolution hợp nhất phải kèm `spec.writes` mới (nội dung hợp nhất) khi operator/resolver cung cấp — hoặc emit replanned với newPlannedSha = sha theo nội dung NIM ghi (nhưng điều đó vô hiệu hóa P1 — Gemini cấm). Đường đúng: goal-planner/resolver phải cung cấp `spec.writes` mới theo resolution; replanned chỉ đóng dấu khi `spec.writes.content` đã được cập nhật qua admission (parts mới), không phải engine tự đoán.
3. Khi đó: NIM ghi đĩa theo planned mới → đĩa khớp newPlannedSha → reviewer APPROVED → merge → cleanup → worktree = 1.

## Trạng thái đĩa cuối
- worktree A (0dd... — nhiệm vụ A): `timeout_ms = 5000, retries = 3` — nguyên vẹn
- worktree B (566... — nhiệm vụ B): `timeout_ms = 10000, backoff = true` — nguyên vẹn (nội dung NIM merge nằm ở đây sau redispatch)
- main `config.ts`: seed 3000 — chưa merge (P1 chặn đúng)

## Việc còn lại cho Neon quyết
- R4c: cập nhật spec.writes qua admission khi resolve (resolver phải cấp nội dung hợp nhất) — không tự sinh nội dung ở engine.
- Sau đó live T1 lại → khép kín → R5.
