# R4c Live E2E — T1 Closed-Loop Merged-Writes Sync (10/12/2026)

Orchestrator orch14 (`workspaceMode: worktree`, workdir `stress-repo` git repo, NIM GLM)
Goal: `axio-goal-1796932466546-v5sb48` — 2 parts Worker A/B cùng path `config.ts`
Journal: `orch-home14/bridge-home/events.jsonl` — 62 events

## Chuỗi closed-loop (R4c) — THÀNH CÔNG HOÀN TOÀN

```
seq 11/18: team/dispatch open (Worker A-1, Worker B-1) — 2 worktree thật
seq 25/37: team/dispatch settled (đúng cửa duy nhất)
seq 38:    team/gate open  paths=["config.ts"] (answer_conflict)
seq 41:    axio.verdict.issued verdict=blocked (fail-closed chờ resolution)
seq 42:    team/gate resolved  (POST /gates/resolve kèm mergedWrites)
seq 43:    axio.task.side_effect.replanned  newSha=6baceae074
seq 46:    team/dispatch open (attempt 2 — redispatch)
seq 50:    team/dispatch settled
seq 60:    axio.task.review  verdict=approved  ← P1 gỡ blocker nhờ replanned
seq 61:    axio.task.done
seq 62:    axio.verdict.issued verdict=verified
```

## config.ts cuối (worktree B — redispatch NIM): THÀNH CÔNG byte-exact

```
timeout_ms = 5000
retries = 3
backoff = true
```
- Đủ cả 2 trường + 1 giá trị timeout thống nhất (theo resolution)
- Hợp lệ cú pháp
- 0 lost update: mỗi worker diff giữ trong worktree riêng
- P1 reviewer: blockers=[] — APPROVED nhờ replanned gỡ planned-sha-mismatch đúng 3 chốt

## Git worktree
- Khi chạy: 2 task worktrees thật (worktree list = 3)
- Sau cleanup: chưa release (launcher AXIO_RETAIN_WORKTREE mặc định giữ) — cấu hình, không phải bug; dọn bằng POST /worktrees/gc

## Kết luận R4c — THÀNH CÔNG
Đã đóng lỗ hổng cuối của R4b: resolveGate đồng bộ `task.spec.writes[i].content` theo mergedWrites admission (durable qua replanned event payload `mergedContent` + store.js fold cập nhật spec.writes content khi replay). Live E2E: reviewer APPROVED, verdict verified.
