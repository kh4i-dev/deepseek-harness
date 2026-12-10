# R4b REPORT (retry 1) — Side-Effect Replanned Contract + Live NIM merge — gửi Reviewer Gemini

## 1. Vòng & Phạm vi
`R4b` | Files: `extensions/jev-hub-bridge/src/{engine.js, store.js, routing/router.js}`, `tests/{dispatch-ledger.spec.js, replanned-contract.spec.js}` | Seam: engine gate-resolution + store fold + reviewer | **agent-loop SRC diff = 0** (commits `ae38cbb`, `29eb547` — agent-loop src không đụng).

## 2. Bằng chứng thực thi thật
- **Replanned contract code** (commit `ae38cbb`): `resolveGate` nhận `writes` hợp nhất qua admission; `newPlannedSha = sha256(plannedContent)` — **khóa từ hợp đồng merge mới TRƯỚC khi đối soát đĩa, không đọc đĩa gán ngược** (file:line: `engine.js` vòng `for (const w of task.spec?.writes ?? [])` sau mergedWrites match, ~2071-2085).
- **store.js fold** (`store.js` case `axio.task.side_effect.replanned`): giữ nguyên metadata `{gateId, dispatchId, supersedesPlannedSha, newPlannedSha}` — rebuild `expectedSha256` mới + `reconcileState='replanned'`; reviewer đối chiếu `gateId` với `team/gate` resolved trong projection (không tin cờ reconcileState đơn lẻ).
- **Live E2E T1 (orch12, goal `axio-goal-1796901817009-b1b2bi`)**: gate open (2 worker song song, 2 worktree thật) → `resolveGate` kèm `writes` admission (merged content) → **replanned emit thật** (sup=8013cf70, new=6baceae0 = SHA hợp đồng merge) → redispatch attempt 2 baseRev = HEAD SHA thật `f4f6825` → **NIM GLM chạy THẬT thực hiện merge** (swarm.message: "config.ts đã merge cả hai worker changes. Nội dung cuối cùng: timeout_ms = 10000, backoff = true, retries = 3") → verify pass (file-exists) → task FAILED bởi reviewer REJECT `planned-sha-mismatch` — **fail-closed đúng P1**: đĩa ≠ newPlannedSha mới (NIM ghi 10000+backoff+retries, admission cấp 5000+retries+backoff).

## 3. Negative Tests (PASS)
- (a) Unauthorized replan: gate chưa resolved → vẫn REJECTED.
- (b) Post-replan disk tamper: đĩa lệch newPlannedSha → REJECTED.
- (c) Stale replan: dispatchId supersede → từ chối.
(Đã commit — `replanned-contract.spec.js` 4/4 trong bridge 14/14.)

## 4. Regression
Bridge suite **14/14 PASS**; `git diff --check` = **0**; agent-loop SRC diff = **0**. Commits R4: `1163bc4` (decision gate), `3888ff5` (sibling conflict after settle + stale loopOwner close), `ae38cbb` + `29eb547` (R4b replanned contract + merged-writes admission), `bcec970` (R3 ledger).

## 5. Blocker / Bước kế tiếp
- **Lỗ hổng lộ ra (đã root-cause):** `resolveGate` cập nhật side effect expectedSha256 = merged sha nhưng **chưa đồng bộ `task.spec.writes.content`** → NIM attempt 2 chạy theo spec cũ (10000+backoff) → đĩa = nội dung NIM tự hợp nhất ≠ newPlannedSha → REJECT. FIX 1 dòng: resolveGate đồng bộ `task.spec.writes[i].content` theo mergedWrites admission (durable qua events — spec là hợp đồng, operator cấp nội dung hợp nhất qua admission là hợp lệ).
- **file:line nợ đã chốt:** `#gateSiblingConflict` engine.js:~1230; reviewer.js replanned logic ~64-76; store.js flush() ENOENT-guard + close() this.closed; store.js fold replanned.
- Xin VERDICT R4b (retry 2) sau khi FIX spec.writes sync + live lại; PASS → R5 (Durability Sync Barrier + Waterfall Priority Lock).
