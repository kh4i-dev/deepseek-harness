# R10 Report — Real-Repo Swarm Soak Test

## 1. Vòng & Phạm vi
`R10` | File mới duy nhất: `extensions/jev-hub-bridge/tests/swarm-soak.spec.js` (soak headless, không đụng src) | agent-loop SRC diff = 0, vendor diff = 0. Soak chạy orchestrator THẬT (BridgeEngine + BridgeStore journal thật trên đĩa) trên một git repo thật trong temp, worktree thật per task.

## 2. Kịch bản soak
- 1 git repo thật (seed commit `config.ts`), `workspaceMode: 'worktree'`, `maxWorkers: 4`.
- 4 goal × 2 task = 8 task: `g1-a` và `g1-b` CÙNG ghi `config.ts` (ép xung đột), g2/g3/g4 ghi file riêng → swarm song song thật qua `Promise.all` 6 dispatch.
- `g1-a` chạy trước (tuần tự) để ack `config.ts` vào journal; `g1-b` settle sau → gate mở.

## 3. Bằng chứng (`tests/swarm-soak.spec.js` 1/1 PASS, 7.2s)
1. Gate thật: `g1-b` settle sau sibling ack cùng path → `blocked` + `team/gate` status `open`, type `answer_conflict`, paths `['config.ts']`; worktree bị **retained** (giữ bằng chứng), dir còn trên đĩa.
2. **R5.3 GC guard**: khi gate còn mở, `gcRetainedWorktrees()` trả 0, phát `axio.task.workspace.gc_skipped`, worktree không bị thu hồi.
3. **Resolve first-resolution-wins**: `resolveGate` với merged writes → `ok:true`; resolve lần 2 → `409` + `currentHeadSeq` (stale fence, R5).
4. **0 lost update**: event `axio.task.side_effect.replanned` cho `g1-b` có `mergedContent` chứa cả `timeout_ms = 5000` (g1-a) lẫn `retries = 3` + `backoff = true` (g1-b).
5. Redispatch tự động sau resolve → `g1-b` chạy lại với hợp đồng merge → `done`.
6. Kết cục: 8/8 task `done`; 4/4 goal verdict `verified`.
7. **R8 eval per-run trong swarm**: tổng đúng 5 event `axio.run.eval` — goal thường 1 eval, `g1` qua gate đúng 2 (blocked → verified); eval cuối mỗi goal khớp `verdict` hiện hành, `tasks.total = 2`, `byStatus.done = 2`; eval cuối của g1 có `gates >= 1`.
8. Journal nguyên vẹn: seq liên tục 1..N; `axio.task.workspace.allocated` ≥ 8 (worktree thật per task).
9. Dọn dẹp: sau khi mọi task done, `gcRetainedWorktrees()` = 0 và `git worktree list` về đúng **1** (main).
10. Durable: mở `BridgeStore` mới đọc lại journal từ đĩa sau `engine.stop()` — số event, head seq, verdict `g1=verified`, `g1-b=done` đều khớp.

## 4. Regression
- Bridge vitest suite: **26/26 PASS** (8 files, thêm swarm-soak).
- agent-team + llm-failover + llm-retry: **138/138 PASS**.
- `git diff --check` = 0; agent-loop SRC diff = 0; vendor diff = 0.

## 5. Còn lại
- R11: README pair (jev-hub-bridge) + release notes v1.0.0-rc1.
- Re-run `scripts/chaos-gate.mjs` để cập nhật số liệu T1-T5 sau R7-R10.
