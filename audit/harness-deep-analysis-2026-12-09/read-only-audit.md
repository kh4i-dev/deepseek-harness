# READ-ONLY AUDIT — 5 điểm kiểm tra kiến trúc & lỗi ngầm

Ngày: 2026-12-09 · Chế độ: chỉ đọc, không sửa code · Mọi bằng chứng kèm `file:line`

---

## Mục 1: Waterfall Listener Ordering (`agent/request-error`)

**[RISK] | Thứ tự mount trong `patch.yml` ĐẢO ĐƯỢC hành vi, không có test kiểm chứng composition**

**Bằng chứng:**
- `packages/bundle/base/cordis.patch.yml:99-103`: `llm-retry` mount **trước** `llm-failover` (dòng 99 vs 102).
- Vendor waterfall (`vendor/cordis/src/events.ts:250-265`): **listener đầu tiên trong mảng = outermost**. `ctx.on` default `push` ⇒ thứ tự khai báo trong patch.yml = thứ tự đăng ký = thứ tự waterfall.
- `llm-retry/src/index.ts:191-230` — `recover()`:
  - `policy.mode === 'normal'` + retryable + budget còn: **return `{kind:'retry'}` KHÔNG gọi `next()`** → `llm-failover` (innermost) không chạy.
  - Budget cạn (`previousRetry >= maxRetries`, dòng 221): **`return next()`** → `llm-failover` (innermost) chạy → có thể failover.
  - Non-retryable code (dòng 213-214): **`return next()`** → `llm-failover` chạy.
- `llm-failover/src/index.ts:120-137` — `recover()`:
  - **`settleDownstream(next)` gọi TRƯỚC** (dòng 124) — luôn chờ downstream quyết định.
  - `downstream.decision?.kind === 'retry'` → defer (dòng 130).
  - Nếu downstream decline → check codes + route → `model.select()` + return `undefined` (KHÔNG trả `{kind:'retry'}` — step fail, selection hiệu lực step kế tiếp).

**Kịch bản có thể gãy:**
1. **Đảo patch.yml** (`llm-failover` trước `llm-retry`): `llm-failover` thành outermost → gọi `next()` đầu → `llm-retry` (innermost) chạy. Nếu `llm-retry` trả `{kind:'retry'}` (budget còn), `llm-failover` defer — OK. Nếu `llm-retry` cạn budget → `return next()` → undefined → `llm-failover` quyết định — OK. **Hành vi KHÔNG đảo** vì cả 2 plugin đều defer khi không quyết định. Nhưng **không có test nào mount cả 2** → không có regression protection.
2. **Không có test composition**: `rg -rln "llm-retry.*llm-failover" packages --glob "*.spec.ts"` → **0 kết quả**. Không ai kiểm chứng rằng khi retry cạn budget, failover nhận quyền.

**Đánh giá: RISK** — logic đúng bằng đọc code, nhưng thiếu test composition = regression vulnerability.

---

## Mục 2: Durability Mode (`async`/`exit`) vs State-Committing Events

**[FAIL] | `exit` mode: mọi event (`team/dispatch`, `team/gate`, worktree create) KHÔNG được flush — mất khi SIGKILL**

**Bằng chứng:**
- `packages/team/agent-team/src/journal.ts:102-103`: `flushBarrier()` — `if (this.durabilityMode === 'exit') return` — **bỏ qua flush hoàn toàn**.
- `journal.ts:71,81,91`: `appendAndFlush`/`appendDispatchAndFlush`/`appendGateAndFlush` đều gọi `flushBarrier` → ở mode `exit`, **event đã append vào session log in-memory nhưng KHÔNG được flush vào SQLite/JSONL**.
- `packages/team/agent-team/src/index.ts`: `drainFlushes()` chỉ được gọi ở `ctx.effect` teardown — **SIGKILL bỏ qua teardown**.
- Worktree: `packages/subagent/subagent/src/worktree.ts:98` — `git worktree remove` qua `git()` shell call. Worktree là **trạng thái trên ổ cứng** (durable), không phụ thuộc flush. `manager.ts:558-567`: cleanup trong `finishDisposal` — SIGKILL bỏ qua disposal.
- **Không có orphan worktree sweep at boot** (`rg "startup.*clean|boot.*clean|scan.*worktree" subagent/src` → 0 kết quả).

**Kịch bản SIGKILL:**
1. Session log: event `team/dispatch` đã append in-memory → SQLite WriteBuffer (200ms/256 batch) → SIGKILL trước buffer flush → event mất.
2. Git worktree: đã tạo trên ổ cứng → SIGKILL không xóa → **orphan worktree** vẫn tồn tại, branch `axio-worker-*` vẫn chiếm repo.
3. Restart: session log khôi phục mà không có dispatch record → dispatcher không biết worktree tồn tại → không dọn.

**Đánh giá: FAIL** — mode `exit` cho phép mất event + orphan worktree. Mode `async` giảm rủi ro (tracked nhưng không block) nhưng SIGKILL vẫn mất.

---

## Mục 3: 3 In-Proc States chặn `Checkpoint-per-step`

**[RISK] | 6 biến in-proc, crash giữa step = mất state, resume phải replay toàn bộ log**

**Bằng chứng (`packages/core/agent-loop/src/agent.ts`):**

| Biến | Line | Dữ liệu | Mất khi crash? |
|---|---|---|---|
| `requestHeaderLogged` | **124** | boolean — header đầu tiên là `initial` hay `resume` | **CÓ** — resume instance infer từ `session.requestHeader()`, nhưng nếu session trống (crash trước request đầu) → infer sai |
| `requestSurfaceGeneration` | **126** | number — `startsSeries` decision cho request/context event | **CÓ** — khởi tạo từ `session.surface.contentGeneration` lúc construct, không update sau compaction mid-turn |
| `assistantStreamRevision` | **129** | number — monotone per attached lifecycle | **CÓ** — revision reset về 0; client có thể nhận revision jump |
| `assistantAttemptCounter` | **130** | number — attemptId = `sessionId:counter` | **CÓ** — attemptId collision nếu resume cùng sessionId |
| `frozenMessages` | **132** | WeakSet\<Message\> — freeze-once tracking | **KHÔNG** — messages đã frozen trước crash vẫn frozen (object identity từ log replay) |
| `markAgentLoopRequest` WeakSet | **call-config.ts:12** | WeakSet\<GenerateOptions\> — loop request marker | **CÓ** — new instance tạo new request objects, marker phải re-apply |

**Kịch bản có thể gãy:**
1. Crash giữa step → restart → `requestHeaderLogged = false` → `session.requestHeader()` trả header cũ → infer `resume` → OK.
2. Crash giữa step với compaction đã chạy → `requestSurfaceGeneration` khởi tạo từ `session.surface.contentGeneration` (đã tăng) → `startsSeries` đúng → OK.
3. Crash giữa stream → `assistantStreamRevision = 0` → client thấy revision jump từ N về 0 → **stream UI glitch** (nếu client còn attached từ phiên cũ).

**Đánh giá: RISK** — không crash-data-loss, nhưng resume UX (stream revision + attempt counter) chưa được test.

---

## Mục 4: Token ngân sách & xung đột `SECTION_ORDERS`

**[RISK] | System prompt ~1042 tokens cho text-turn cơ bản; Swarm thêm `team:policy` ~350 tokens; interaction ~28 tokens. Tổng khi bật đủ: ~1420 tokens. Không có xung đột lệnh trực tiếp phát hiện được.**

**Bằng chứng:**
- `snapshots/session/text-turn/system-prompt.expected.md`: 600 words / 3647 chars / ~1042 tokens (ước tính chars/3.5).
- `packages/team/tool-agent-team/src/index.ts:28-34` — `TEAM_POLICY`: 14 dòng, ~350 tokens (đo bằng wc -w style).
- `packages/core/system-prompt/src/index.ts:525` — `harness:interaction`: 2 câu, ~28 tokens.
- **Tổng khi bật đủ (Direct + interaction + team:policy): ~1420 tokens** — trong ngân sách contextWindow 131072, chiếm ~1%.
- **Xung đột lệnh**: `harness:interaction` nói "Reply in the language the user writes in" — `TEAM_POLICY` không nói gì về ngôn ngữ → không mâu thuẫn. `harness:interaction` nói "ask one short clarifying question" — `TEAM_POLICY` nói "Shared-task workflow is list, get, claim, perform, complete" — không mâu thuẫn, nhưng không có chỉ thị rõ ràng khi **cả hai** cần clarify cùng lúc (team gate + interaction clarify).

**Đánh giá: RISK** — không xung đột hiện tại, nhưng system prompt sẽ phình khi thêm section. Không có cơ chế đo tổng token + cảnh báo.

---

## Mục 5: Sai lệch tài liệu & độ phủ test thật

**[RISK] | Số liệu 892 và 1769 là 2 test suite KHÁC NHAU, không phải sai số. Nhưng độ phủ thật: 0 real-model call, 7 real-git-command test.**

**Bằng chứng:**
- **892/892**: `npx vitest run packages/team packages/llm/llm-failover packages/llm/llm-retry packages/bundle/base packages/core/system-prompt packages/core/agent-loop` — 6 packages.
- **1769/1769**: `npx vitest run packages/team packages/llm/llm-failover packages/llm/llm-retry packages/bundle/base packages/core/system-prompt packages/core/agent-loop packages/subagent/subagent` — 7 packages (thêm subagent).
- **philosophy.md** ghi "892/892" vì viết trước khi thêm subagent tests. **Không phải sai số — là test scope khác nhau.** Nhưng tài liệu không ghi rõ scope.

**Phân loại 1677 tests** (audit bằng JSON reporter):
| Loại | Số lượng | Bằng chứng |
|---|---|---|
| Unit/pure (MockAdapter, fixture, testkit) | ~1514 | `MockAdapter`, `mountAgentLoopTestDependencies`, fixtures |
| Replay/snapshot (llm-replay, recorded sessions) | ~34 | `llm-replay`, recorded JSONL |
| E2E qua giao diện thật (browser click) | 0 trong suite — riêng biệt qua ToolOrbit | `audit/ui-p6/` |
| Real git worktree (git commands thật) | 7 | `worktree-isolation.spec.ts` |
| **Real model call (API thật, không mock)** | **0 trong unit suite** | Chỉ có `request-cache.e2e.ts` gated `DEEPSEEK_API_KEY` (skip khi không có key) |
| **Kill -9 / SIGKILL test** | **0** | Không có test nào simulate crash |
| **Concurrent Swarm workers test** | **0** | Không có test nào chạy 2+ workers song song trên cùng task |

**Đánh giá: RISK** — các con số xanh là thật nhưng chỉ chứng minh regression safety. Chưa chứng minh: concurrent workers, crash recovery, real model failover, worktree conflict resolution.

---

## Tổng hợp

| Mục | Đánh giá | Hành động cần |
|---|---|---|
| 1. Waterfall ordering | **RISK** — logic đúng, thiếu test composition | Viết test mount cả 2 plugin, verify composition |
| 2. Durability async/exit | **FAIL** — SIGKILL mất event + orphan worktree | Thêm orphan worktree sweep at boot + khuyến nghị sync cho critical events |
| 3. In-proc states | **RISK** — không mất data nhưng stream UX glitch | Test resume mid-stream |
| 4. Token budget | **RISK** — prompt sẽ phình, không có đo | Thêm token metering cho system-prompt sections |
| 5. Test coverage | **RISK** — 0 real-model, 0 concurrent, 0 crash test | Viết stress tests theo bộ prompt B ở trên |
