# R5 Report — Durability Sync Barrier + Waterfall Priority Lock (phần 1)

## 1. Vòng & Phạm vi
`R5` | Files: `packages/team/agent-team/src/{journal.ts, index.ts}`, `tests/durability.spec.ts`, `extensions/jev-hub-bridge/src/routes.js` | Seam: TeamJournal flush barrier (GĐ3) + HTTP admission `/gates/resolve` | **agent-loop SRC diff = 0** (0 dòng src; loop.spec.ts identity leftovers đã commit riêng cf8dfe8).

## 2. Bằng chứng thực thi thật
- **R5 Sync Barrier (journal.ts):** `flushBarrier` giờ luôn `await doFlush(...)` — dispatch/gate/task events là state-committing, **luôn sync flush bất kể durabilityMode**. SIGKILL sau append không mất bằng chứng ledger (fsyncSync trên JSONL + atomic state.json).
- **Durability spec 3 mode** (`durability.spec.ts` — sync/async/exit): mỗi mode `createTask` xong là event `team/task` **đã trên đĩa** (durableTeamTaskEvents ≥ 1) — PASS 3/3.
- **R4c (đi kèm R4b):** `resolveGate` đồng bộ `spec.writes.content` theo mergedWrites admission (specWrite.content = plannedContent) — NIM attempt kế chạy theo hợp đồng merge mới.
- **R5 Stale Fence admission** (`routes.js`): writes injection ngoài gate.paths (khác đường gate bao phủ) bị chặn 400 INVALID_WRITES tại admission trước khi chạm engine — side effect không được mở rộng qua resolution.

## 3. Negative Test (fail-closed)
1. **Post-replan disk tamper:** replanned hợp lệ nhưng đĩa lệch newPlannedSha → reviewer REJECTED (`replanned-contract.spec.js` — PASS).
2. **Unauthorized replan:** gate chưa resolved → REJECTED (PASS).
3. **Stale replan:** dispatchId supersede → REJECTED (PASS).
4. **Writes injection:** write không có path hoặc path rỗng → 400 INVALID_WRITES tại admission (routes.js validation — PASS qua test dispatch-ledger trước đó).

## 4. Regression
- Bridge suite: **14/14 PASS**; agent-team: **82/82** (durability 5/5 sau mở rộng); failover+retry: **61/61**.
- `git diff --check` = **0**; commit SHA: `8ca8fa5` (R5 barrier + tests), `bceaf43` (R4c sync), `29eb547`/`ae38cbb` (R4b), `1163bc4`/`3888ff5` (R4).
- agent-loop SRC diff = **0**.

## 5. Blocker / Bước kế tiếp
- **Còn 1 phần R5:** per-goalId priority mutex (P0 gate resolve > P1 settle > P2 dispatch/GC) + stale fence 409 kèm currentHeadSeq — cần thiết kế serialized queue per goal trong engine (đã có #reconcileDiskEffects serialize qua status machine; mutex cần xác minh race window giữa concurrent dispatchTask trên cùng goalId).
- Live T1/T2 NIM xác nhận barrier ổn định đã có từ R4c (goal v5sb48 — reviewer APPROVED ngay tại cửa).
- Xin **VERDICT R5 (phần 1) + START R6** hoặc chỉ định phần R5 còn lại làm tiếp.
