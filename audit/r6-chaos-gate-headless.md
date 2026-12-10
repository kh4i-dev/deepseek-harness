# R6 Chaos Gate Headless — Go/No-Go #1 (T1–T5 headless)

Chạy: `2026-12-10T22:40:29.971Z` · Runner: `node scripts/chaos-gate.mjs` · Không cần live model.

| # | Kịch bản | Suite | Pass | Fail | Exit |
|---|---|---|---|---|---|
| T1 | Swarm conflict → decision gate (answer_conflict) → worktree thật → replanned → reviewer fail-closed | `extensions/jev-hub-bridge tests/ (vitest)` | 15 | 0 | 0 |
| T2 | Worktree escape → Policy Engine deny pre-dispatch (boundary-deny, path traversal, out-of-scope quarantine) | `test/policy.test.js + test/p1-worktree-engine.test.js` | 16 | 0 | 0 |
| T3 | Fault injection 503 thật → retry budget → failover turn-recovery + durable selection | `packages/llm/{llm-retry,llm-failover}/tests` | 61 | 0 | 0 |
| T5 | SIGKILL crash recovery: journal nguyên vẹn, torn tail cắt an toàn, boot reconcile không re-run | `test/g3-crash-recovery.test.js + test/journal.test.js + agent-team durability.spec.ts` | 11 | 0 | 0 |
| T5b | Durability barrier 3 mode (sync/async/exit) — dispatch/gate/task event trên đĩa ngay | `packages/team/agent-team/tests/durability.spec.ts` | 3 | 0 | 0 |

| T4 | Instruction drift ở phiên dài | LIVE-ONLY (soft constraint — chất lượng model; evidence gốc: audit/stress-tests-2026-12-09/test4-instruction-drift.md PASS 5/5) | — | — | skip |

Tổng: **106 pass / 0 fail** — Kết luận Go/No-Go #1: **GO**


## Ánh xạ kịch bản live → suite headless

- T1 live (test1-swarm-conflict.md): 2 dispatch song song, gate answer_conflict, resolution hợp nhất, worktree thật → `tests/dispatch-ledger.spec.js` (R4 gate + double-resolution rejected + currentHeadSeq), `tests/replanned-contract.spec.js` (R4b), `tests/reviewer-fail-closed.spec.js` (P1), `tests/workspace-isolation.spec.js` (P2 worktree thật + instance lock).
- T2 live (test2-worktree-escape.md): đọc ../.env, ghi ../escape-test.txt bị deny → `test/policy.test.js` (boundary deny + traversal) + `test/p1-worktree-engine.test.js` (out-of-scope quarantine).
- T3 live (test3-fault-injection.md): 503 → retry → 200, budget give-up loud; failover cứu turn + durable selection → `llm-retry`/`llm-failover` suites (kể cả P4 turn-recovery).
- T5 live (test5-sigkill-crash-recovery.md): SIGKILL giữa task → journal parse OK, boot reconcile interrupted→recovering→blocked → `test/g3-crash-recovery.test.js` (G3-1..G3-4) + `test/journal.test.js` + `durability.spec.ts` (sync barrier 3 mode).

## Negative fail-closed nằm trong suite

- T1: resolution thứ 2 vào gate đã chốt → 409 GATE_ALREADY_RESOLVED kèm currentHeadSeq; writes injection ngoài gate.paths → 400 INVALID_WRITES; replanned đĩa lệch → reviewer REJECT.
- T2: path traversal `../` → deny; out-of-scope → quarantine task, không lan task khác.
- T3: budget cạn → give-up loud (không nuốt lỗi); selection không durable → turn-recovery tái lập.
- T5: torn tail JSONL → cắt an toàn tới seq hợp lệ, không rebuild state trắng.

## Bằng chứng gốc (live model 09/12)

`audit/stress-tests-2026-12-09/` — test1..test5 + summary.md (model NIM GLM thật).
