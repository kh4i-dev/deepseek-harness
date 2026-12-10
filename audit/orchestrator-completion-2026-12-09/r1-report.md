# R1 Report — Baseline Commit + Worktree-Retained + .gitignore (đã commit)

## 1. Vòng & Phạm vi
`R1` | Files sửa: `.gitignore`, `scripts/start-axioren.mjs`, `scripts/patches/team-orchestrator.patch.yml` (mới), `extensions/jev-hub-bridge/src/{engine.js, routes.js}` | Seam: bridge engine lifecycle (`finishTask`/`releaseTaskWorkspace`/GC) + HTTP route `POST /worktrees/gc` | **agent-loop diff = 0** (R1 không đụng agent-loop; các thay đổi agent-loop trong baseline là P4 đã duyệt — commit riêng `872065c`).

## 2. Bằng chứng thực thi thật
**6 commits baseline** (`git log --oneline`):
```
66f9afb docs(audit): orchestrator completion evidence — stress tests T1-T5, P0b/P1/P2/P4, worktree e2e
db1fe8 chore(scripts): team-orchestrator opt-in patch, launcher port verify, worktree gitignore
aabe4e fix(bridge): P1 reviewer fail-closed + P2 worktree isolation wiring + R1 retained/GC
638722 fix(agent-team): compile-safe GĐ2 state machine + durability spec
e30d08 feat(subagent): worktree isolation lifecycle + boot-time orphan sweep
5ed3ff feat(base): mount llm-failover + GLM/Nemotron/MiniMax failover routes, declare plugin dep
872065 feat(llm): failover retry-in-turn + durable recorded model selection
```
**Worktree-retained e2e** (`tests/workspace-isolation.spec.js` case R1): worker crash → event `axio.task.workspace.retained` + dir/branch còn trên đĩa + `workspace.status === 'retained'`; `POST /worktrees/gc` → remove + branch delete + porcelain sạch. **Worktree thật e2e** (goal 6irukf): `workspace.allocated` branch `axio-wt-<task>`, repo gốc không đè, reviewer REJECT fail-closed.

## 3. Negative Test (fail-closed)
Task worker **crash giữa chừng** → hệ thống **không âm thầm xóa worktree**: giữ + nhãn `retained` để operator debug; chỉ `POST /worktrees/gc` dọn. Negative ngược: `git worktree list --porcelain` sau GC không còn worktree task. (PASS — case R1 trong `workspace-isolation.spec.js`.)

## 4. Regression
- Bridge tests: **5/5 PASS** (P1 3 + worktree-mode 1 + retained/GC 1).
- Suites riêng lẻ: core/agent + agent-loop + failover + headless + testkit **817/818**; agent-team **82/82**; subagent **878/879** (1 skip pre-existing).
- `git diff --check` = **0**.
- **Known-issue:** chạy GỘP agent-team + subagent 1 lệnh → 363 fail do resource exhaustion khi máy tải cao; riêng lẻ từng suite PASS đầy đủ; timeout 30s đã nới cho specs git/persistence thật. Runner tuning thuộc R5.

## 5. Blocker / Bước kế tiếp
- **Gemini consult**: extension browse ĐÃ connected (relay mới pid 2588, `brave-this-computer-2`), nhưng MCP pool của agent session này stale — cần Neon restart phiên OpenCode (hoặc toggle MCP browse từ opencode console) để pool thấy relay mới; prompt đã sẵn `gemini-prompt-r2.md`. Sau đó gửi R1 report xin VERDICT + START R2.
- Dirty còn lại ~1.700 file thuộc các phiên khác (snapshots/apps/docs) — Neon quyết commit hàng loạt hay để phiên sở hữu.
- Sẵn sàng **R2 — Dispatch Ledger vào Swarm path** ngay khi Reviewer START_ROUND.
