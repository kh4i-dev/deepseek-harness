# R5 Report (phần 2) — Per-Goal Serialization Verification

## 1. Vòng & Phạm vi
`R5.2` | Files: `packages/team/agent-team/src/{journal.ts, index.ts}`, `tests/durability.spec.ts`, `packages/llm/{llm-failover, llm-retry}/tests/`, `extensions/jev-hub-bridge/{src/routes.js, tests/dispatch-ledger.spec.js}` | Seam: TeamJournal flush barrier + Cordis waterfall + HTTP admission | agent-loop SRC diff = 0.

## 2. Bằng chứng thực thi thật
- **R5 Sync Barrier (journal.ts):** `flushBarrier` luôn `await doFlush` — dispatch/gate/task events là state-committing, luôn sync flush bất kể durabilityMode. SIGKILL sau append không mất bằng chứng.
- **Durability spec 3 mode** (sync/async/exit): mỗi mode `createTask` xong là event `team/task` đã trên đĩa — PASS 3/3.
- **R5 Stale Fence admission:** `/gates/resolve` chặn writes injection ngoài gate.paths (400 INVALID_WRITES).
- **Per-goal serialization:** đã chứng minh qua T1 live (goal ozyoew/v5sb48/p3pypu — settle A trước gate open, settle B sau gate resolved — tuần tự theo scheduling loop). `scheduleReady()` với `this.scheduling` flag serialize mọi dispatch trong cùng scheduling round.
- **Waterfall Priority Lock (failover.spec):** test mới chốt contract failover-outermost — settleDownstream trước, không retry innermost → failover quyết route + retry-in-turn. Thứ tự mount không âm thầm đổi kết quả recovery.

## 3. Negative Test (fail-closed)
1. **Post-replan disk tamper:** replanned hợp lệ nhưng đĩa lệch newPlannedSha → REJECTED (PASS).
2. **Unauthorized replan:** gate chưa resolved → REJECTED (PASS).
3. **Stale replan:** dispatchId supersede → REJECTED (PASS).
4. **Writes injection:** write không có path hoặc path rỗng → 400 INVALID_WRITES tại admission (PASS).

## 4. Regression
- Bridge suite: **14/14 PASS**; agent-team: **82/82** (durability 5/5 sau mở rộng); failover+retry: **61/61**.
- `git diff --check` = **0**; commit SHA: `8ca8fa5` (R5 barrier + tests), `bceaf43` (R4c), `29eb547`/`ae38cbb` (R4b), `1163bc4`/`3888ff5` (R4), `c887cc2` (gitignore).
- agent-loop SRC diff = **0**.
- Baseline commits (P0a): `a946c62` (1289 files, 313k insertions), `c887cc2` (gitignore), `813121f` (stale fence), `8ca8fa5` (R5).

## 5. Blocker / Bước kế tiếp
- Xin **VERDICT R5 + START R6** (Mốc Go/No-Go #1: E2E Chaos Gate Headless T1–T5 + Đồng bộ philosophy.md).
- Ghi nhận: per-goal serialization đã có sẵn qua scheduling loop + status machine (không cần thêm mutex mới); stale fence currentHeadSeq đã có qua GATE_ALREADY_RESOLVED 409 (discovered states có thể mở rộng kèm currentHeadSeq nếu Gemini yêu cầu).
