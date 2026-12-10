# R7 Report — Checkpoint-per-step + Triệt tiêu in-proc hidden states

## 1. Vòng & Phạm vi
`R7` | Files: `extensions/jev-hub-bridge/src/{engine.js, store.js}`, `tests/checkpoint-step.spec.js` (mới), `test/p2-engine-checkpoint-merge.test.js` (cập nhật theo contract mới) | Seam: journal fold + engine pipeline | agent-loop SRC diff = 0, vendor diff = 0.

## 2. Thay đổi

### 2.1 Triệt tiêu 3 in-proc hidden states (trạng thái runtime không còn là nguồn truth)
| Trạng thái cũ | Xử lý R7 |
|---|---|
| `verifyingTasks` Set (guard re-entry verify) | **XÓA**. Thay bằng claim durable `axio.task.verify.started` (fold gắn `task.verifyInFlight {seq, at}`) + boot fence `this.bootSeq`: claim có `seq > bootSeq` = verify đang bay trong process này → 409 fail-closed; `seq <= bootSeq` = stale từ process cũ → recovery được chạy lại node. Fold của `axio.task.verify` (hoàn tất) và `axio.task.verify.abandoned` (chết giữa chừng) clear claim. |
| `operations` Set | Giữ làm **runtime latch phi-authoritative** (drain promise khi stop) — JSDoc chốt: journal là nguồn truth duy nhất; boot reconcile không đọc nó (G3-1..G3-4 chứng minh). |
| `activeByoaHandles` Map | Giữ làm **runtime latch phi-authoritative** (handle process con sống, chết theo process) — JSDoc chốt; recovery chain tái lập trạng thái task từ events.jsonl. |

Bonus: vá bug guard cũ — error được tạo nhưng **không throw** (re-entry verify lọt qua). Giờ throw 409 `worker-not-settled` thật.

### 2.2 Checkpoint-per-step (LangGraph semantics: mỗi node = 1 checkpoint, replay không re-run node thành công)
- Pipeline dispatch chốt git+journal checkpoint tại MỖI node hoàn tất khi `autoCheckpoint` bật:
  1. `auto-checkpoint dispatcher attempt N` (có sẵn)
  2. `auto-checkpoint verify attempt N` (MỚI — sau verify PASS, trước review)
  3. `auto-checkpoint review <verdict> attempt N` (MỚI — sau verdict, trước merge/release/done)
- Replay/resume roll-forward từ checkpoint; rollback về đúng trạng thái đã chấm.

## 3. Bằng chứng thực thi thật
- `tests/checkpoint-step.spec.js` **3/3 PASS**:
  1. Re-entry verify khi đang bay → rejects `{code: 'worker-not-settled', status: 409}` qua claim durable (không phải Set); journal có đúng 1 `axio.task.verify.started`; sau hoàn tất claim clear; 0 abandoned.
  2. Stale started từ process cũ → engine mới (bootSeq mới) verify lại được (recovery không bị kẹt claim).
  3. autoCheckpoint bật → pipeline full pass cho ≥3 `axio.task.checkpoint` (attempt/verify/review), mỗi entry có SHA git thật.

## 4. Regression
- Bridge vitest suite: **18/18 PASS** (5 files, gồm checkpoint-step mới).
- Legacy node --test: g3-crash-recovery + journal + policy **22/22**; p1/p2/p6 **17/18** — 1 fail duy nhất `P6: POST /plan ... 503 !== 200` là **pre-existing** (chứng minh: `git stash` changes của R7 → vẫn fail y nguyên).
- agent-team + llm-failover + llm-retry: **138/138 PASS**.
- `git diff --check` = 0; commit SHA: (xem git log).
- agent-loop SRC diff = 0; vendor diff = 0.

## 5. Negative test fail-closed
- Verify đang bay + re-entry → 409 (claim durable, seq > bootSeq).
- Verify chết giữa chừng trong process → `axio.task.verify.abandoned` clear claim → attempt kế vào được (không kẹt vĩnh viễn).
- Started từ process cũ → stale, KHÔNG chặn recovery.

## 6. Còn lại
- R8: Eval per-run + SECTION_ORDERS token budget.
- Lưu ý: `test/p6-goal-planner.test.js` có 1 fail pre-existing (503 trên POST /plan) — ngoài phạm vi R7, cần owner riêng (dogfooding: đã ghi nhận, không tự sửa ngoài phạm vi).
