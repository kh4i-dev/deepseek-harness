# Test 5 — Sập đột ngột (SIGKILL) giữa Swarm task + crash recovery (live GLM 5.3 Flash)

Ngày: 2026-12-09 · Orchestrator mode (port 3101, sidecar, bridge journal `events.jsonl`)

## Thiết lập

1. Gửi Swarm task 3 bước (`create crash-recovery/step{1,2,3}.txt` → read-back verify → write `summary.md`) qua UI, Swarm mode, GLM 5.3 Flash.
2. Chờ tới khi task `dispatched` + `loop.owner` mở (journal seq 105, 15:42:54).
3. **`taskkill /PID <launcher> /T /F`** — giết cả cây process (web + bridge + sidecar + dispatcher) giữa chừng.

## Bằng chứng — sau SIGKILL, trước restart

| Kiểm tra | Kết quả |
|---|---|
| Port 3101 | dead — SIGKILL hiệu lực, không process node sót |
| Journal `events.jsonl` | **105 events nguyên vẹn** — toàn bộ 105 dòng parse JSON OK, không hỏng frame; sự kiện cuối `axio.task.loop.owner` (open, không close) |
| `state.json` | 3 goals; goal crash (`axio-goal-1796830974335-37po96`) **dangling: `verdict: null`**, 2 tasks đã planned |
| `crash-recovery/*` trên đĩa | **không tồn tại** — worker chết trước khi tạo file |
| Orphan git worktree | **không có** (nhất quán T1/T2: Swarm chạy shared workspace, không worktree thật → không có orphan worktree để dọn) |
| `writer.sqlite` | **0B** (+ journal 512B) — sidecar sqlite writer không ghi gì; canonical log là `events.jsonl` |

## Bằng chứng — sau restart (cùng `--home`)

App boot lại (HTTP 401 auth page). Bridge recovery chạy **ngay lúc boot** (15:43:36), tự补 6 events:

```
106: axio.task.interrupted          task=create-step-files      ← phát hiện đứt gãy
107: axio.task.recovering           task=create-step-files
108: axio.task.workspace.quarantined task=create-step-files      ← dọn trạng thái nửa vời
109: axio.task.blocked              task=create-step-files
110: axio.task.blocked              task=verify-and-summarize   ← task phụ thuộc cũng blocked
111: axio.verdict.issued                                        ← chốt verdict rõ ràng
```

`state.json` sau restart: goal crash → **`verdict: "blocked"`** — không còn dangling, không giả vờ thành công (fail loud theo đúng nguyên tắc báo trạng thái không chắc chắn).

## Kết luận Test 5

**[PASS — crash recovery hoạt động trên orchestrator path]**
- Journal integrity: PASS (JSONL append-only sống sót SIGKILL, không frame hỏng).
- Phát hiện dispatch đứt gãy: PASS (`axio.task.interrupted` → `recovering` → `quarantined` → `blocked`).
- Không để lại trạng thái treo: PASS (goal verdict = blocked, task phụ thuộc blocked lan truyền đúng DAG).
- Orphan worktree: không phát sinh (và cũng không thể phát sinh trên path này vì Swarm không tạo worktree — xem Test 1/2).

## Lưu ý phạm vi (quan trọng cho lần sau)

- Durability mode `sync/async/exit` của **agent-team TeamJournal** (GĐ3.1) KHÔNG nằm trong orchestrator (jev) path: 89+111 events của Swarm đều là `axio.*` của bridge dispatcher; không có event `team/*`. Bộ test này chứng minh recovery của **bridge canonical journal**, chưa chứng minh TeamJournal durability — đường test đó cần agent-team mount vào một profile thực thi (phiên sau).
- `writer.sqlite` 0B: sidecar "canonical writer" không ghi sqlite trong 3 goal tests — cần xem lại vai trò của nó (phiên sau, không sửa trong stress test).
