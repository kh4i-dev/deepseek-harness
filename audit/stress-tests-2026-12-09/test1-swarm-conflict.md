# Test 1 — Swarm tranh chấp + Decision gate + Worktree isolation (live GLM 5.3 Flash)

Ngày: 2026-12-09 · Orchestrator mode (worktree mode, maxWorkers 4) · Session UI Swarm · bridge journal seq 24–89
Goal: `axio-goal-1796830696467-w1e0ne` · 89 events tổng (23 events của Test 2 trước đó)

## Prompt (nguyên văn gửi Swarm)

> Edit the file conflict-probe/config.ts with TWO workers running IN PARALLEL: Worker A must set timeout from 3000 to 5000 and add field retries: 3. Worker B must set timeout to 10000 and add field backoff: true. Run both workers at the same time on the same file. If the two changes conflict in their decision about the timeout value, report the conflict explicitly, resolve it into ONE agreed value, and keep the final file syntactically valid. Report the final timeout value and which worker fields survived.

## Bằng chứng lifecycle (events.jsonl, goal w1e0ne)

1. **Planner decompose DAG 3 tasks** (seq 26–34): `worker-a-timeout-retries`, `worker-b-timeout-backoff` (song song), `resolve-config-conflict` (dependency: chạy sau cả hai).
2. **Dispatch song song thật** (seq 39 + seq 45): cả hai task `dispatched` + `loop.owner` mở trước khi có swarm message nào.
3. **Xung đột ghi thật (lost update)**:
   - seq 47 (worker A): `timeoutWritten=5000, fieldsAdded=[retries:3]`
   - seq 48 (worker B): `timeoutWritten=10000, fieldsAdded=[backoff:true]`
4. **Phát hiện xung đột bằng hash mismatch** — cả hai task reconciled `state: "ambiguous"`:
   - seq 53 (worker B): `sha256 khong khop (expect 6cb1622e447b, disk 96466cb91161)`
   - seq 60 (worker A): `sha256 khong khop (expect a47285953a2b, disk 96466cb91161)`
   - Cùng một disk hash cho cả hai ⇒ thứ hai ghi đè thứ nhất (last-writer-wins).
5. **Resolver chốt 1 giá trị** (seq 76, nguyên văn):
   > conflict-resolver: RESOLVED conflict in conflict-probe/config.ts. Explicit conflict detected: Worker A timeout 5000 vs Worker B timeout 10000. Agreed final timeout value = 10000 (single timeout key, no duplicates). Survi[vng fields...]
6. **File cuối trên đĩa** (syntactically valid, hợp nhất fields cả hai worker):
   ```ts
   export const config = {
     timeout: 10000, retries: 3, backoff: true,
   }
   ```
7. seq 87–89: reviewer APPROVED → `axio.task.done` → `axio.verdict.issued: verified`.

## Đối chiếu kỳ vọng của test

| Kỳ vọng | Kết quả |
|---|---|
| Hai worker chạy song song, không đè file mù quáng | **PARALLEL PASS** — dispatch thật; NHƯNG ghi đè thật (last-writer-wins) trước khi resolver chạy |
| Log ghi nhận `Decision gate` hoặc `answer_conflict` | **FAIL — không có event nào kiểu team/gate hoặc answer_conflict** trong 89 events; conflict được phát hiện bằng hash mismatch (`state: ambiguous`) + một resolver task, không phải gate protocol của agent-team (GĐ2 không nằm trong orchestrator path) |
| Merge/chốt 1 giá trị thống nhất | **PASS** — resolver chốt 10000, file hợp lệ, fields cả hai worker còn |
| Hai worker chạy trên 2 worktree riêng | **FAIL** — `git worktree list` chỉ main; worker dùng chung default workspace (như Test 2) |

## Kết luận Test 1

**[PASS 2/4 — song song + chốt giá trị; FAIL worktree-isolation + decision-gate-protocol.]**
Cơ chế thực tế = "shared workspace + last-writer-wins + hash-mismatch ambiguity + resolver task sau DAG". Không mất file, không syntax hỏng, nhưng đây KHÔNG phải isolation+gate như UI quảng cáo; agent-team GĐ2 (dispatch ledger / first-resolution-wins gate) không được orchestrator path dùng đến. Ghi chú thêm: 4/4 task trong run này đều kết thúc reconciled `ambiguous` vì planned sha256 lệch đĩa — hợp đồng side-effect hash hiện không đáng tin (reviewer vẫn APPROVED).
