# P2 e2e chốt — worktree isolation THẬT qua bridge HTTP (10/12/2026)

## Cách kích hoạt (không cần UI — bridge HTTP)

`POST http://127.0.0.1:<bridgePort>/goal` + `Authorization: Bearer <bridge-auth.json token>`:
```json
{
  "text": "Edit config.ts: change the timeout value from 3000 to 7000...",
  "cwd": "C:\\...\\stress-repo",
  "workspaceMode": "worktree",
  "parts": [{ "name": "p2-worktree-proof-2", "executor": "axio-dispatcher",
              "spec": { "description": "...", "dispatcher": "axio-dispatcher",
                        "writes": [{ "path": "config.ts", "content": "timeout_ms = 7000\nretries = 1\n" }] } }]
}
```
Hai điều kiện để route/dispatch chạy: part khai `spec.dispatcher: 'axio-dispatcher'` (không khai → `route.decided: "khong rule khop"` → blocked, goal #1) và `cwd` là **git repo** (setProject: non-git → nextMode shared — đúng cơ chế, giải thích vì sao task qua UI Default workspace [non-git] luôn shared).

## Bằng chứng e2e (goal `axio-goal-1796842754649-6irukf`)

1. **`axio.task.workspace.allocated`** (seq 12): dir = `stress-repo\worktrees\axio-...-c7052202`, **branch = `axio-wt-axio-...-c7052202`** (theo task).
2. **`git worktree list`** — worktree THẬT đăng ký:
   ```
   stress-repo                                              c0bad9c [main]
   stress-repo/worktrees/axio-...-c7052202  6786092 [axio-wt-axio-...-c7052202]
   ```
3. **Repo gốc KHÔNG bị đè**: `config.ts` main vẫn `timeout_ms = 3000` — write đi vào worktree (tách bạch vật lý đúng kỳ vọng T1/T2 trước đây không có).
4. **P1 fail-closed chạy thật trên cùng task**: verdict = **`rejected`** (seq 45) — dispatcher loop ghi nội dung khác planned sha256 → `ackWritesFromDisk` đánh dấu `reconcileState: 'ambiguous'` → reviewer blocker `planned-sha-mismatch` → REJECT. Trước vá P1: task này sẽ APPROVED sai.

## Kết luận P2

**[DONE — worktree isolation thật hoạt động end-to-end qua bridge HTTP]** với 2 điều kiện cấu hình: `cwd` git repo + `spec.dispatcher` khai báo. Đường UI (Default workspace non-git) vẫn shared — đúng thiết kế; để UI có worktree thật thì UI workspace phải là git repo (sản phẩm cần ghi chú hướng dẫn/hoặc auto-init — quyết định Neon).

## Còn mở (cho Neon)

- Task verdict `rejected` với worktree giữ lại — quy trình xử lý worktree retained (merge thủ công/huỷ) cần một lệnh vận hành trong UI (hiện chỉ có journal events).
- Root `worktrees/` nằm trong repo (`.gitignore` chưa loại) — nên thêm `.axio-worktrees/` + `worktrees/` vào gitignore mẫu nếu dùng chế độ này thường xuyên.
