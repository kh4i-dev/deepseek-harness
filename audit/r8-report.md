# R8 Report — Eval per-run + SECTION_ORDERS Token Budget

## 1. Vòng & Phạm vi
`R8` | Files: `extensions/jev-hub-bridge/src/{prompt-sections.js (mới), axio-dispatcher.js, engine.js, store.js}`, `tests/run-eval-budget.spec.js` (mới) | Seam: dispatcher prompt (nguyên tắc 3.3) + journal fold | agent-loop SRC diff = 0, vendor diff = 0.

## 2. Thay đổi

### 2.1 SECTION_ORDERS token budget (prompt-sections.js — mới)
- **Nguyên tắc 3.3 áp vào dispatcher**: system prompt executor tool-loop trước đây là monolithic — giờ là các section có tên + order cố định (`DISPATCHER_SECTION_ORDERS`: ROLE -100 → WRITE_CONTRACT -50 → SWARM_POLICY 0 → OUTPUT_CONTRACT 50), ghép bằng `joinSections` (order ổn định, bất biến với thứ tự mảng).
- **Token budget fail-loud**: `checkPromptTokenBudget` đo ước lượng token (chars/4, `PROMPT_CHARS_PER_TOKEN`) của system prompt mỗi run; vượt budget ⇒ run chết sớm `stoppedBy='prompt-budget'` TRƯỚC khi gọi model (không đốt token) → engine setTask blocked durable với reason budget.
- Config: `promptTokenBudget` (constructor, mặc định 32768, validate positive integer) + env `AXIO_PROMPT_TOKEN_BUDGET` qua `buildDispatcherExecutor`. Không hardcode tunables — deployment đổi được.

### 2.2 Eval per-run (`axio.run.eval`)
- Khi goal verdict LẦN ĐẦU chốt (trong `finishTask`, sau `axio.verdict.issued`), engine phát ĐÚNG 1 event `axio.run.eval` tổng hợp: `{version, verdict, tasks: {total, byStatus}, repairs, attempts, dispatches: {total, settled}, gates, tokensUsed, tokensKnown}` — số liệu đếm từ journal (team/dispatch, team/gate) + task state.
- Store fold `axio.run.eval` → `goal.eval` durable; replay/rebuild tái lập đúng mà không đếm lại event.

## 3. Bằng chứng thực thi thật (`tests/run-eval-budget.spec.js` 3/3 PASS)
1. Section order ổn định (ROLE → WRITE_CONTRACT → [SWARM_POLICY] → OUTPUT_CONTRACT); JOIN bất biến với thứ tự mảng; swarm null ⇒ không section swarm; estimate = ceil(chars/4).
2. **Negative fail-closed**: 200 write contract lines (~10k tokens ước lượng) > budget 1000 ⇒ task blocked durable `prompt-budget`, model gọi 0 lần; `checkPromptTokenBudget` trả ok:false kèm sections vượt.
3. Eval per-run: task A terminal khi B còn active ⇒ CHƯA có eval (negative); cả 2 terminal ⇒ đúng 1 `axio.run.eval` với `tasks.total=2`, verdict khớp goal, `goal.eval` fold đúng projection.

## 4. Regression
- Bridge vitest suite: **21/21 PASS** (6 files).
- agent-team + llm-failover + llm-retry: **138/138 PASS**.
- Legacy node --test liên quan: p5 reviewer engine PASS; `dispatcher-executor.test.js` 7/9 (E1, E3) và `p6-goal-planner.test.js` (P6 /plan 503) là **pre-existing** — chứng minh bằng `git stash` + `git checkout 334220033f` (trước R7/R8): vẫn fail y nguyên. Ngoài phạm vi R8, đã ghi nhận cho owner riêng.
- `git diff --check` = 0; commit SHA: (xem git log); agent-loop SRC diff = 0.

## 5. Negative test fail-closed
- Prompt vượt budget → blocked trước model call (0 model call).
- Goal chưa chốt (còn task active) → KHÔNG phát eval.

## 6. Còn lại
- R9: Architect/Editor Mode (zero loop surgery) · R10: Real-Repo Swarm Soak · R11: README pair + v1.0.0-rc1.
- Pre-existing legacy fails (E1/E3 dispatcher-executor, P6 /plan 503) cần owner riêng — nguyên nhân nằm trước R7.
