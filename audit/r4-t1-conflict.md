# R4 Live E2E — T1 Swarm Conflict (retry 2, 10/12/2026)

Orchestrator orch9 (`workspaceMode: worktree`, workdir `stress-repo` git repo, NIM GLM)
Goal: `axio-goal-1796868305643-99ozad` — 2 parts Worker A (`timeout=5000 + retries:3`), Worker B (`timeout=10000 + backoff:true`), cùng path `config.ts`
Journal: `orch-home9/bridge-home/events.jsonl` — 96 events

## 1. Hai worker SONG SONG — mỗi cái một worktree thật

```
seq 9:  workspace.allocated (Worker A worktree)
seq 11: team/dispatch open  disp-...-r4b-worker-a-1
seq 16: workspace.allocated (Worker B worktree)
seq 18: team/dispatch open  disp-...-r4b-worker-b-1
git worktree list = 3 (main + 2 task worktrees)
```

## 2. Cả hai settle + conflict phát hiện SAU settle (2 diff nguyên vẹn)

```
seq 25/34: team/dispatch settled B-1 / A-1  (mỗi dispatch settle đúng 1 lần)
seq 48/56: repair mở B-3 / A-3 (repair discipline — dispatch_id mới)
seq 71:    workspace.retained (A)
seq 75:    team/gate open  paths=["config.ts"]  ← Decision Gate answer_conflict
seq 76:    task blocked fail-closed
```

**2 diff nguyên vẹn trên đĩa trước resolve:**
- worktree A `config.ts`: `timeout_ms = 5000` + `retries = 3`
- worktree B `config.ts`: `timeout_ms = 10000` + `backoff = true`
- main `config.ts`: vẫn seed `timeout_ms = 3000` — 0 lost update

## 3. Resolution + redispatch (loopOwner đã vá)

```
seq 78: team/gate resolved  resolution="Merge both worker changes... timeout_ms = 5000 ... retries = 3 ... backoff = true"
seq 79: task running (redispatch — loopOwner cũ đã đóng, KHÔNG bị chặn nữa)
seq 80: team/dispatch open attempt 4 baseRev=84b44deb (HEAD SHA thật)
seq 84: team/dispatch settled (dispatcher NIM chạy thật — swarm.message: "TEAM GATE RESOLUTION hoàn tất... merge cả hai worker changes")
seq 90: reconciled ambiguous (planned sha ≠ disk — NIM ghi nội dung merge khác planned spec)
seq 96: task FAILED — reviewer REJECT (planned-sha-mismatch) — fail-closed đúng P1
```

## 4. Kết quả trung thực + lỗ hổng lộ ra

- **Gate + 2 worktree + resolution + redispatch: hoạt động** (loopOwner fix hiệu lực — redispatch không còn bị chặn).
- **Redispatch NIM thực hiện merge** (swarm.message seq 84: "config.ts đã merge cả hai worker changes") — nhưng **P1 reviewer REJECT** vì planned sha256 (spec.writes gốc) ≠ đĩa — **đúng fail-closed P1**, nhưng nó chặn luôn merge hợp lệ theo resolution: planned sha trong spec được ghi TRƯỚC resolution, không tính đến nội dung merge theo gate.
- **Lỗ hổng cần vá R4b:** planned sha256 của side effect phải được cập nhật khi gate resolution thay đổi hợp đồng write (emit `axio.task.side_effect.replanned` với sha mới theo resolution), nếu không mọi merge theo gate sẽ bị reviewer REJECT oan.

## 5. Trạng thái đĩa cuối
- `git worktree list` = 3 (2 worktree retained — đúng R1: task failed giữ bằng chứng)
- main `config.ts` = seed 3000 (chưa merge — bị P1 chặn)
- Repair budget 1/1 đã dùng → task failed (không retry vô hạn)
