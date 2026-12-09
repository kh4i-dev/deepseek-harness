# Hoàn thiện orchestrator chu kỳ 2 — GĐ2 opt-in patch + orphan sweep + follow-up đã giải — 10/12/2026

Tiếp `p0b-p4.md` — các mục reviewer chỉ còn lại, trong phạm vi phiên sở hữu.

## Follow-up "resume gửi ≤6 request lên primary chết" — ĐÃ GIẢI + verified e2e `[DONE]`

**Root cause (instrumentation, không đoán):** `packages/bundle/headless/src/index.ts` setup — `agent.model.select(configured)` **mỗi lần resume** ghi đè selection failover durable bằng agent-default-model (glm). Kết hợp `applyConfiguredRoute` (agent-loop) cùng hành vi. Session log t3h chứng minh: `model/selection` glm xuất hiện lại ở seq 39 ngay đầu turn 2.

**Fix:** helper dùng chung `applyConfiguredModelSelection(agent, configured)` trong `@deepseek-ai/dsh-agent` (model-selection.ts) — đọc recorded route **từ committed events** (`session.snapshotEvents()` — không phụ thuộc projection fold lazy); recorded route khác config → giữ recorded (failover/UI sống qua resume); cùng route + explicit effort → áp effort; session chưa recorded → không append (options fallback tự phục vụ — giữ session.seq ổn định). Cả 2 callsites (agent-loop `applyConfiguredRoute`, headless setup) gọi helper này — một hợp đồng duy nhất.

**E2E live (t3m, GLM 503 vĩnh viễn qua proxy):**
- Run A: glm 503 ×6 → nemotron 200 → "READY" (failover cứu turn).
- **Run B resume: request ĐẦU TIÊN = nemotron (proxy n78), 0 request glm** → "DRAGO" đúng mạch ngữ cảnh.
- Trước fix: resume glm ×6 rồi mới tự chữa (t3h/t3i/t3j/t3k đều tái hiện).

**Tests:** 817/818 PASS (45 files: core/agent, agent-loop, headless, failover, testkit) + build 8 gates PASS. Headless spec "keeps the recorded selection across resume" (2 case) thay spec cũ encode hành vi ghi đè; approval-override seq-stability giữ pass.

## GĐ2 opt-in patch ngoài jev-hub-bridge `[DONE + verified e2e]`

`scripts/patches/team-orchestrator.patch.yml` — mount `@deepseek-ai/dsh-tool-agent-team` + `@deepseek-ai/dsh-agent-team` (defaultEnabled: true, durabilityMode: sync, maxTasks: 64) lên mọi profile base-backed qua `--patch`, không đụng jev.

**Verify runtime:** composed config có 2 rows + override `durabilityMode: sync / maxTasks: 64` (base 256); 0 did-not-activate; task thật qua GLM: model liệt kê đúng 4 team tools (`team_task_create`, `team_task_get`, `team_task_list`, `team_task_update`) — dispatch ledger + decision gate giờ có consumer chạy được ngoài jev.

## Orphan worktree sweep (T5 audit finding) `[DONE + tested]`

`packages/subagent/subagent/src/worktree.ts`:
- `createActivationWorktree` ghi manifest `axio-worktree.json` {root, path, branch, startCommit} vào staging dir khi tạo.
- `sweepOrphanWorktrees(signal)` export mới: scan `tmpdir()/axio-worker-*`, đọc manifest, chạy cùng one-shot cleanup như disposal: worktree biến mất → dọn staging; untouched → remove worktree + branch; **modified → giữ để operator xem**; không manifest → không đụng.
- `SubagentRuntime [Service.init]` gọi sweep một lần (sync nhỏ, signal cleanup qua effect, warn khi có cleaned, best-effort không chặn boot).

**Tests:** subagent suite **878 passed / 1 skipped**; test mới "the boot sweep settles untouched orphans and keeps modified ones" (2 orphans: untouched bị dọn + branch xóa; dirty giữ nguyên file + branch).

## Trạng thái lộ trình

| Mục | Trạng thái |
|---|---|
| P0a commit baseline | Chờ lệnh commit của Neon (không tự commit) |
| P0b headless profile | DONE (chu kỳ 1) |
| P1 hash contract + reviewer fail-closed | Thuộc jev-hub-bridge — chặn quyền sở hữu |
| P2 worktree isolation trong dispatcher | Thuộc jev-hub-bridge — chặn quyền sở hữu |
| P3 GĐ2 vào orchestrator path | Patch opt-in DONE (đường headless/base); đường jev thuộc jev-hub-bridge |
| P4 failover + durable selection | DONE + e2e verified (2 chu kỳ) |
| P5 T1–T5 integration gate | Một phần: regression tests failover/retry-selection/resume-sticky đã vào suite; gate CI đầy đủ chờ P1/P2 |

---

## Bổ sung chu kỳ 3 (10/12/2026)

### Proposals P1/P2 đã viết (chờ Neon quyết)
- `proposals/p1-reviewer-fail-closed.md` — root lỗ hổng ở `extensions/jev-hub-bridge/src/reviewer.js` (`deterministic-diff-v1`, dòng 16, blockers 20-26) không đọc `task.sideEffects[].reconciledFrom` (dữ liệu đã có ở `engine.js:974-981`); vá sketch + test RED→GREEN trong `extensions/jev-hub-bridge/tests/reviewer-fail-closed.spec.js`.
- `proposals/p2-worktree-isolation.md` — bằng chứng runtime instance orch2 (workspaceMode worktree + workdir stress-repo): task Swarm sửa config.ts **không tạo `axio.task.workspace.allocated` nào**, `git worktree list` chỉ main, file sửa nằm ở Default workspace UI. Vị trí: `engine.js:919-931` (`ensureTaskWorkspace` chỉ chạy nhánh workspaceMode==='worktree'), nghi nghị `src/index.js` không truyền `workspaceMode` vào Engine (rg = 0 kết quả); infra `saas/worktree-isolation.js` + `WorkspaceAllocator` đã có sẵn — chỉ thiếu kích hoạt + truyền mode. Patch sketch 5 bước gồm instrument 1 dòng chốt mode runtime.

### P5 bổ sung — durability spec `[DONE + tested]`
- `packages/team/agent-team/tests/durability.spec.ts` — **2/2 PASS** với JSONL persistence thật: (1) `sync` — `createTask` return ⇒ event `team/task` đã trên đĩa; (2) `async` — teardown `drainFlushes` ⇒ event trên đĩa. Gap durability (T5 audit) không còn thiếu test trong phạm vi sở hữu.
- Chẩn đoán bổ sung: `llmRetry` projection sau run = `{}` — retry budget llm-retry là **in-proc per process** (mỗi resume có budget mới — nhất quán với quan sát ≤6 request/turn).
