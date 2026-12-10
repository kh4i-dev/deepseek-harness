# Nghiên cứu implementation-level: orchestrator / multi-agent harness (2025–2026)

Ngày: 2026-12-09 · Phạm vi: tham chiếu refactor orchestrator của Axioren
Nguồn chính thống đã đọc (webfetch): Orca orchestration docs + repo stablyai/orca; Claude Code agent-teams + workflows + sub-agents + worktrees; OpenAI Agents SDK handoffs; LangGraph persistence + checkpointers. Đối chiếu code: `packages/subagent/subagent/src`, `packages/subagent/subagent-dsh-sdk/src`, `packages/team/agent-team/src` + `tool-agent-team/src`, `packages/core/agent-loop/src` (chỉ mục đích), `extensions/jev-hub-bridge` (chỉ README, không sửa).

---

## Phần 1 — Cơ chế implementation của từng nguồn

### 1.1 Orca orchestration (stablyai/orca) — coordinator/worker qua CLI runtime

Nguồn: https://www.onorca.dev/docs/cli/orchestration · https://github.com/stablyai/orca

**Data model (5 thực thể):**
- `Run` — namespace bền vững + home inbox. Run **không** schedule hay đặt worker (tách quyền lập kế hoạch khỏi quyền thực thi).
- `Task` — work item có spec, dependencies, status: `pending → ready → dispatched → completed|failed`, thêm `blocked`.
- `Dispatch` — **một lần thử** của task trên một terminal; giữ **lifecycle authority** cho `worker_done`. Đây là điểm phân biệt quan trọng nhất: task (đơn vị công việc) ≠ dispatch (lần thực thi).
- `Message` — inbox mail có type: `status`, `dispatch`, `worker_done`, `escalation`, `question`, `heartbeat`.
- `Decision gate` — câu hỏi do coordinator sở hữu, chặn một task cho tới khi được resolve.

**Event flow (vòng lặp có giám sát):**
1. `run-create --objective` → `task-create --spec` → `worker-start --task <id> --worktree current|new-child --agent <id> [--model --effort]`.
2. Coordinator **kết thúc lượt** — không polling. Orca đánh thức coordinator khi worker báo cáo / hỏi / dừng. Mail đọc qua `check --run <runId>`: FIFO, trả về 1 Delivery, đánh dấu handled; `--ack <deliveryId>` cho runtime cũ; `--peek/--all` không tiêu thụ.
3. Worker hoàn thành: `send --type worker_done --task-id --dispatch-id --outcome succeeded|failed`. `worker_done` **bắt buộc** có cả `taskId` + `dispatchId` → retry cũ không thể chốt nhầm dispatch khác. `failed` = không hoàn thành được (mất quyền repo), KHÔNG phải kết quả xấu (kết quả xấu vẫn `succeeded`, liệt kê vấn đề trong body).
4. Worker hợp đồng (preamble được tiêm lúc dispatch): gửi `worker_done` **đúng một lần** kể cả khi fail; câu hỏi dùng `ask` thay vì TUI prompt; xong lượt thì kết thúc — được đánh thức bằng mail trả lời.
5. `ask` ghi câu hỏi, trả `pending: true` ngay; `--wait` chặn; `--resume <message_id>` khôi phục.

**Decision gate:** `gate-create --task --question --options '[…]'` → `gate-resolve --id --resolution`. Resolution **đầu tiên được giữ**; lặp lại cùng giá trị thành công; giá trị khác → `answer_conflict`. Đây là state machine nhỏ kiểu CAS trên quyết định.

**State machine kết thúc worker (Settled / Ended / Destroyed):**
- *Settled* = dispatch attempt (và task) có kết quả. Worker thoát mà không báo cáo → Orca fail Dispatch (task về `ready`, hoặc `failed` nếu circuit breaker bật) + mail coordinator.
- *Ended* = session ngủ, không bị hủy; record vẫn giữ; `send --to dispatch:<id>` có thể tái dụng agent mở / mở lại session / bắt đầu task kế tiếp.
- *Destroyed* = **yêu cầu bằng chứng** process đã chết: `worker-stop` chỉ settle khi xác nhận stop/exit, nếu không exit 1 `stop_unknown`; `worker-release` dọn sau hoàn thành với `release_pending`/`release_unknown`; `worker-abandon` fence assignment **mà không kill** process. Im lặng/timeout không phải bằng chứng thoát.
- `stopReason: exited` (process chết) vs `lost` (mất kết nối, agent vẫn có thể chạy) — bắt buộc `worker-show` trước khi gửi mail/retry.

**Khác:** nested worker depth (mặc định 4, dừng worker thì dừng helper); federated worker `--on <machine>` chọn host theo `projectId`/`setupState: ready`/`repoId`, các lệnh sau route theo dispatch id; escalation quyền: worker kẹt permission prompt → escalation đặt tên prompt, chỉ người cho phép, coordinator có thể `deny --reason` (worker đi đường khác), tùy chọn coordinator `approve` (người vẫn thấy, câu trả lời đầu thắng); heartbeat: JSON lines ra stderr mỗi 15s trong khi `--wait`; `task-update --note` báo tiến độ ≤500 ký tự **không đánh thức** ai.

**Điểm mạnh:** tách Task/Dispatch với authority rõ; hợp đồng worker là preamble có kiểm chứng; coordinator wake-based (không polling); mail bền với ack; gate first-resolution-wins; kỷ luật "proof-of-exit" trước khi coi worker đã chết.
**Điểm yếu:** state orchestration runtime-global (`reset` đụng mọi coordinator); gắn chặt terminal/pane; receipt dạng text; đang experimental.

**Axioren mượn được:** tách dispatch khỏi task; hợp đồng result mang `taskId+dispatchId`; gate semantics; state machine Settled/Ended/Destroyed với bằng chứng thoát; note-tiến-độ-không-wake.

### 1.2 Claude Code Agent Teams — lead + teammates + shared task list + mailbox

Nguồn: https://code.claude.com/docs/en/agent-teams

**Kiến trúc (4 thành phần):** Team lead (session chính) · Teammates (mỗi cái là một Claude Code session đầy đủ) · Task list chia sẻ · Mailbox.

**Data structures (trên đĩa):**
- Mailbox mỗi agent: `~/.claude/teams/{team-name}/inboxes/{agent-name}.json`. Đọc thì **validate từng entry**: entry sai format bị báo lỗi và xóa khỏi file, entry hợp lệ vẫn được phát. "Đã gửi" = **ghi file thành công** (ghi fail → người gửi nhận lỗi, không có gì được gửi). Đây là định nghĩa delivery có bằng chứng.
- Team config: `~/.claude/teams/{team-name}/config.json` — state runtime (session id, tmux pane id), tự sinh, **xóa khi lead thoát chuẩn**. `members[]` có name + agent type (`team-lead` cho lead). Teammate đọc để khám phá lẫn nhau.
- Task list: `~/.claude/tasks/{team-name}/` — **ở lại đĩa** sau session, dọn theo `cleanupPeriodDays`.

**Task model:** `pending / in_progress / completed` + `blocked` do phụ thuộc; hoàn thành dependency → **tự động unblock** các task phụ thuộc. Claim dùng **file locking** chống race khi nhiều teammate claim cùng lúc. Lead gán hoặc teammate **tự claim** task unassigned + unblocked.

**Protocol messages:** `SendMessage` (peer-to-peer theo tên), plan-approval request, shutdown request (teammate có thể approve/từ chối kèm lý do). Idle notification: teammate xong → tự báo lead kèm câu trả lời cuối; API error → báo kèm text lỗi. Message từ lead đánh thức teammate đang chờ retry.

**Spawn & model:** gọi Agent tool với `name` khi bật teams → teammate (không hỏi xác nhận). Thứ tự model: prompt đặt tên → definition `model` → `CLAUDE_CODE_SUBAGENT_MODEL` → model lead. Subagent definition tái dùng làm teammate (tools/model/body…).

**Display modes:** in-process (một terminal, agent panel; text thường đi cho teammate đang xem, lệnh built-in đi cho lead) vs split panes (tmux/iTerm2, `teammateMode: auto|tmux|iterm2`).

**Permission:** prompt của teammate nổi lên ở lead; in-process teammate chạy dưới allow/deny trực tiếp của lead; không đặt permission mode per-teammate lúc spawn; teammate plan-mode gửi plan-approval cho lead, tự duyệt nếu mode chưa đổi. Classifier ở auto mode coi "approval relayed từ agent khác" là **input không tin cậy**, và xem xét nội dung `SendMessage` trước khi phát.

**Quality gates bằng hooks:** `TeammateIdle` (exit 2 = gửi feedback + giữ teammate chạy), `TaskCreated`, `TaskCompleted` (exit 2 = chặn + feedback).

**Limitations (tự khai):** không resume in-process teammate; task status có thể trễ; shutdown chậm; một team/session; **không nested team**; lead cố định; không per-teammate permission lúc spawn.

**Điểm mạnh:** peer messaging + self-claim DAG; định nghĩa delivery = write-success; hooks làm quality gate; sample pattern "debate đối kháng" chống anchoring; auto-unblock.
**Điểm yếu:** file JSON + file lock (thô hơn CAS); chi phí context tuyến tính; status lag; experimental, tắt mặc định.

**Axioren mượn được:** delivery semantics "ghi thành công mới là đã gửi"; hooks trên biên lifecycle team; kiểm duyệt nội dung message giữa agents trước khi phát (untrusted input).

### 1.3 Claude Code Workflows — orchestration-as-code

Nguồn: https://code.claude.com/docs/en/workflows

**Cơ chế cốt lõi:** workflow = script JavaScript (block `meta` + body) mà **Claude viết**; runtime chạy background, tách khỏi hội thoại. Khác biệt kiến trúc quyết định: **plan nằm trong code, không nằm trong model context** — biến script giữ kết quả trung gian, context của Claude chỉ nhận kết quả cuối.

**API script:** `agent(prompt, {schema?, label?, stallMs?})` — 1 subagent, có thể yêu cầu JSON schema (validate cục bộ, phát hiện schema tự mâu thuẫn trước khi chạy, 5 lần thử rồi fail); `pipeline(list, fn)` — 1 agent/item; `parallel(tasks)`; `phase()`; `log()`; global `args`. `agent()` resolve `null` khi bị stop/lỗi không phục hồi.

**Determinism để replay được:** `Date.now()`, `Math.random()`, `new Date()` (0 đối số) **bị ném lỗi** trong script → relaunch lặp lại đúng chuỗi `agent()`; timestamp phải truyền qua `args`.

**Resume = replay theo thứ tự start:** agent *completed* trả kết quả đã lưu; agent *failed* chạy lại **cùng mọi agent sau nó** (kể cả completed) — chấp nhận lãng phí để giữ đơn giản; script sửa → agent đầu tiên có prompt khác chạy lại và mọi agent sau; đang chạy lúc stop → chạy lại.

**Stall watchdog:** agent im output quá lâu → tự restart từ cùng prompt (không mang transcript cũ; file đã sửa vẫn giữ; token đã đốt vẫn tính), tối đa 5 lần, lần 6 fail với lỗi phân loại (`stalled on all 6 attempts` / `lost its reply` / `abandoned`). `stallMs` per-agent hoặc biến môi trường toàn cục.

**Caps chặt:** ≤16 agent đồng thời (ít hơn theo CPU), ≤4096 items / `parallel()`–`pipeline()` (vượt → **lỗi rõ**, không drop âm thầm), ≤1000 `agent()`/run, cấm `import()`, cấm script đụng filesystem/shell trực tiếp (agent mới làm việc; script chỉ điều phối), không có input giữa run. Warning "Large workflow" khi >25 agent hoặc >1.5M token chiếu.

**Cache fan-out:** các agent cùng prefix (model/effort/type/tools/schema/cwd) bị **giữ lại tối đa 5s** chờ agent đầu trả response để dùng chung prompt cache.

**Điểm mạnh:** orchestration có thể đọc/diff/lưu lại (`/workflows` → `s`); context isolation triệt để; replay có ngữ nghĩa rõ; structured output; caps fail-loud.
**Điểm yếu:** failure giữa fan-out chạy lại đuôi đã xong; DSL JS đơn nhánh; không input giữa run; một session.

**Axioren mượn được:** khái niệm "orchestrator plan là artifact có thể lưu/diff/replay" (bridge Axioren đã có hướng này qua goal + replay); stall watchdog + bounded restart; caps fail-loud; determinism ép buộc (cấm random/time trong planner).

### 1.4 OpenAI Agents SDK — Handoffs

Nguồn: https://openai.github.io/openai-agents-python/handoffs/

**Cơ chế:** handoff là **một tool cho LLM** (`transfer_to_<agent_name>`). `Agent.handoffs` nhận `Agent` trực tiếp hoặc `Handoff` từ `handoff()`. Chuyển giao = chuyển **quyền control + toàn bộ lịch sử hội thoại** cho agent đích (trừ khi filter).

**Tùy biến `handoff()`:**
- `on_handoff` — callback chạy ngay khi handoff được gọi (fetch dữ liệu trước, log…), nhận context và (tùy chọn) input đã parse.
- `input_type` — **schema cho đối số của tool-call handoff** (Pydantic); SDK expose schema cho model, validate JSON cục bộ, truyền vào `on_handoff`. Dùng cho **metadata do model sinh lúc handoff** (`reason`, `priority`, `summary`) — không phải state ứng dụng (đó là `RunContextWrapper.context`), không phải chọn đích (mỗi đích một handoff riêng).
- `input_filter` — **seam chọn lọc lịch sử** agent đích nhìn thấy: nhận `HandoffInputData` (`input_history`, `pre_handoff_items`, `new_items`, `input_items` tùy chọn thay thế model input, `run_context`), trả lại dữ liệu mới. Pattern sẵn có: `handoff_filters.remove_all_tools`. Lưu ý bảo mật: filter phải xử lý cả nội dung tool đã copy vào message/nested-summary.
- `is_enabled` — bool hoặc hàm; đánh giá **trước** khi model gọi, nên KHÔNG dùng làm authorization cho giá trị đối số (check trong `on_handoff` rồi raise).
- `nest_handoff_history` (opt-in beta) — nén lịch sử thành các summary segment `<CONVERSATION HISTORY>`, giữ item lossless tại vị trí gốc; `handoff_history_mapper` custom.

**Guardrails:** input guardrails mặc định chỉ áp agent đầu; `run_handoff_input_guardrails=True` để check input từng agent đích trước model call đầu; output guardrails chỉ agent cuối. `RECOMMENDED_PROMPT_PREFIX` dạy model cách dùng handoff.

**Điểm mạnh:** primitive nhỏ (tool call) nhưng tách bạch ba thứ hay bị trộn: chuyển control / metadata có type / tạo hình lịch sử; validate cục bộ trước side effect; `is_enabled` gate rõ.
**Điểm yếu:** trong một run duy nhất (không orchestration bền); bảo mật filter phức tạp khi nén lịch sử.

**Axioren mượn được:** (a) tool-call ủy quyền có **metadata schema nhỏ do model sinh**, ghi bền vào log; (b) **input filter seam** giữa cha và con khi fork seed; (c) mô tả "khi nào nên ủy quyền" gắn vào từng provider/agent.

### 1.5 LangGraph Persistence & Checkpointing

Nguồn: https://langchain-ai.github.io/langgraph/concepts/persistence/ (redirect → docs.langchain.com/oss/python/langgraph/persistence) + https://docs.langchain.com/oss/python/langgraph/checkpointers

**Hai lớp:** Checkpointer (state graph theo **thread**, short-term) + Store (KV do app định nghĩa, cross-thread, long-term).

**Checkpoint per super-step + writes per node (phần quan trọng nhất):**
- Checkpoint = snapshot state tại **biên super-step** (một "tick": mọi node được schedule chạy, có thể song song). Chuỗi `START→A→B` tạo 4 checkpoint (input, sau A, sau B, + checkpoint rỗng đầu).
- **Ngoài ra, mỗi node kết thúc trong super-step được ghi vào bảng `checkpoint_writes`** dưới dạng task entry (`(task_id, channel, value)`). Nếu node khác cùng super-step fail → **pending writes** của node thành công đã bền: resume **không chạy lại node thành công**. Full snapshot chỉ commit khi super-step xong.
- `StateSnapshot`: `values`, `next` (node kế; rỗng = xong), `config` (thread_id/checkpoint_ns/checkpoint_id), `metadata` (source `input|loop|update`, writes, step), `created_at`, `parent_config`, `tasks`.
- `checkpoint_ns`: `""` = graph gốc; `"node:uuid"` = subgraph; lồng nhau nối `|`.

**Chọn cách tiếp thread:** input mới (áp reducer, chạy từ entry) · `invoke(None)` (load checkpoint mới nhất, retry phần dở) · `Command(resume=…)` (trả lời interrupt; node bị gián đoạn **chạy lại từ đầu của nó**) · replay từ `snapshot.config` (time travel — node sau checkpoint chạy lại, node trước bỏ qua). `update_state` tạo checkpoint mới (không sửa cũ), qua reducers.

**Durability modes:** `exit` (chỉ ghi khi run kết thúc — nhanh nhất, crash giữa chừng mất vết) / `async` (ghi song song bước kế) / `sync` (ghi trước bước kế). Warning: crash trước checkpoint đầu tiên thì thread "chưa từng tồn tại" — muốn phân biệt phải **ghi admission ngoài checkpointer**.

**Interface checkpointer (`BaseCheckpointSaver`):** `put` / `put_writes` / `get_tuple` (phải đúng **cả hai đường**: latest và by-id — delta channel phụ thuộc by-id) / `list` / `delete_thread`; serializer (`JsonPlusSerializer`, có `EncryptedSerializer`); extended: `delete_for_runs`, `copy_thread`, `prune`, `get_delta_channel_history`. Schema gợi ý: `checkpoints` PK `(thread_id, ns, checkpoint_id ULID)`; `writes` PK `(..., task_id, task_path, idx, channel)`. `DeltaChannel` (beta): blob chỉ chứa sentinel, state dựng lại bằng replay ancestor writes → blob O(1)/step thay vì O(N). Kèm **conformance test suite** bắt buộc chạy trong CI.

**Điểm mạnh:** ngữ nghĩa durability chính xác; pending-writes chịu lỗi giữa super-step; time-travel/fork/replay; delta scaling; conformance suite.
**Điểm yếu:** storage tăng dần; delta channel còn beta; sync mode đắt.

**Axioren mượn được:** ghi per-unit bền **trước** khi commit bước; "resume không chạy lại node đã thành công"; durability mode làm config; admission ngoài checkpointer để phân biệt "chưa nhận" với "nhận nhưng mất".

### 1.6 Claude Code Subagent isolation qua worktree

Nguồn: https://code.claude.com/docs/en/sub-agents (frontmatter `isolation`) · https://code.claude.com/docs/en/worktrees (enforcement chi tiết)

**Cơ chế tạo:** frontmatter `isolation: worktree` → subagent chạy trong git worktree tạm, branch từ **default branch** (mặc định `worktree.baseRef: fresh`; `head` = từ HEAD cha). `.worktreeinclude` (cú pháp .gitignore) copy file gitignored (vd `.env`) vào worktree mới. Worktree sạch (không đổi file, không commit mới) → **xóa ngay khi subagent xong**; có work → giữ cho periodic sweep sau `cleanupPeriodDays`. Tạo xong lấy **`git worktree lock`** để dọn dẹp song song không xóa nhầm trong lần chạy đầu; sweep giải phóng lock của session đã chết (không đụng lock do người tạo).

**Enforcement (điểm đáng học nhất) — chặn ở tầng tool-call, không phải "tin lời hứa":**
1. **File edits:** chặn `Edit/Write/NotebookEdit` trỏ vào main checkout.
2. **Command cwd:** chặn Bash/PowerShell/Monitor có working directory resolve vào main checkout **hoặc không chứng minh được nằm ngoài**.
3. **Git redirects:** chặn lệnh đưa git về main checkout qua `git -C`, `--git-dir`, biến `GIT_DIR`/`GIT_WORK_TREE`, hoặc `cd` vào main trước khi chạy git.
4. **Command shape:** chặn lệnh mà **từ chính văn bản lệnh** không chứng minh được git chạy trong worktree (tên lệnh tính runtime, cú pháp không parse được, expansion `${!name}`…). Check này **không tắt được**.
- Phạm vi áp dụng: session isolated + **mọi subagent nó spawn** + subagent có `isolation: worktree` riêng. PowerShell chỉ có check (2). Từ chối = tool error đặt tên worktree + hướng khắc phục.
- Giới hạn tự khai: check **không theo dõi file mà shell ghi** (cp/redirect vẫn qua permissions/sandbox); với VCS khác → hook `WorktreeCreate`/`WorktreeRemove` thay logic git.
- Subagent worktree vẫn **đọc instruction file từ hội thoại chính**, không từ worktree; không load `CLAUDE.md` ở root worktree mặc định.

**Điểm mạnh:** enforcement kiểm chứng được (mỗi check từ chối được một case xấu); proof-based teardown; lock+sweep xử lý concurrency.
**Điểm yếu:** git-only; check shell-write không đầy đủ (phân tầng với sandbox); PowerShell yếu hơn.

**Axioren mượn được:** phân tầng kiểm chứng (path / cwd / git-redirect / shape) thay vì quy ước; lock lúc tạo + sweep có chọn lọc; capability `isolation` làm hợp đồng từ chối sớm thay vì chạy-roi-đó-nói-sau.

---

## Phần 2 — Đối chiếu với Axioren

### 2.1 Hiện trạng các seam liên quan (đã đọc code)

**`packages/subagent/subagent/src` — registry subagent in-process (service seam).**
- `types.ts`: `SubagentProvider { name, capabilities: SubagentCapabilities{agentOptions, agentPreset, outputSchema, depthLimit}, inheritsParentContext, agentRouteDefaults?, start?(), prepareContinuable?() }`. `SubagentActivationSpec` có `delivery: 'parent' | 'caller'`, `signal`, `outputSchema`, `maxDepth`. `SubagentResult { output, structured?, diagnostic?, stopReason }` — stopReason **merge-extensible** qua `SubagentStopReasonMap` (completed/aborted/error/max-tokens/refusal). `SubagentRunId` = một residency epoch (start/end pair).
- `manager.ts` (1132+ dòng): `SubagentManager` sở hữu `resident: Map<SessionId, Activation>`, `rootPools: WeakMap<Agent, ActivationPool>` (capacity chia sẻ theo **cây**), `ChildLock` per child, `materializations` tracked cho drain + rollback đủ đường (failed start dispose handle + release slot), reservation tên sibling (`SiblingNameReservations` + `catalogNames`), dàn dựng ancestry từ projection bền (`resolveCreationAncestry` đi chuỗi `parentSession` + catalog, phát hiện cycle), cold resume qua `ctx.agents.resume`, `sendMessage` trong cây (`deliverToMember`, steer/followup), `interrupt` với authority `user | ancestor` (kiểm tra exact live ancestor + membership), `selectModel` qua maintenance restoration + xác nhận durability (`recordSelection` đọc lại log bền), `drain`/`waitForTreeWork`/`drainDescendants`. Publish `subagent/start` sau residency + listeners (bước rollback-protected cuối).
- `lifecycle.ts`: emitter có containment per-listener; `epochStopReason(ConsumedWork)` suy ra stop reason từ **log của chính child** (teardown thành công không nói gì về việc model có lỗi hay không — đúng tinh thần "child's log is authoritative").
- `depth.ts`: `delegationDepthOf` — depth header **monotone** (resume không được coi là top-level).
- `out-of-process.ts`: `NO_START_CAPABILITIES` — backend ngoài process không thể thỏa start-time capability → service từ chối **trước** `start` (never accepted-then-ignored).

**`packages/subagent/subagent-dsh-sdk/src` — child process SDK.**
- `run.ts`: fresh process/runtime mỗi run, stdio JSON-RPC qua `dsh-sdk-client`; **publish sau handshake** `initialize`; subscription `session.event` + `AssistantOutputFold`; `settleRunResult` theo hợp đồng never-reject (child failure → stopReason, không reject); cancel = settle cục bộ + teardown bậc thang (`shutdown` request có bound → EOF grace 6s → dispose grace 3s → force); env: `scrubbedParentEnv()` + env explicit (không kế thừa ambient); **không có wire-level prompt cancel** — dispose tự settle. Diagnostics chỉ "fixed safe facts" (stage/category), nguyên nhân giữ trên Error cause.

**`packages/team/agent-team/src` — Agent Teams (task board bền trong log của Lead).**
- `types.ts`: `TeamId` = root session id (team **implicit** theo root); `TeamTaskSnapshot { id, revision, subject, description, status: pending|in_progress|completed|deleted, ownerId/ownerName, blockedBy[], writeScopes[] }`; CAS qua `expectedRevision`; session events `team/mode`, `team/member` (historical), `team/task`, `team/message/queued|delivered` (historical — send mới dùng **inbox của target Agent**).
- `task-board.ts`: `TeamTaskBoard` — `create` (limit, id cấp số, validate deps) + `update` với 8 action (`claim/release/edit/set_dependencies/complete/reopen/reassign/delete`); authorize owner-lead; claim yêu cầu `pending` + `taskReady` (deps xong); delete bị chặn khi còn dependent. Error codes ổn định (`TEAM_TASK_STALE_REVISION`…).
- `task-graph.ts`: validator toàn cục — missing/duplicate/self-cycle/cycle (DFS visiting/visited).
- `journal.ts`: `TeamJournal.transact` — **hàng đợi tuần tự per Lead** (read-check-append), `appendAndFlush` append event `team/task` + **barrier flush** (`TEAM_TASK_PERSISTENCE_UNCONFIRMED` khi không xác nhận bền — yêu cầu đọc lại trước khi retry).
- `tool-agent-team/src`: tool task-board + `TEAM_POLICY` — "chia ghi theo scope rời nhau, writeScopes là advisory không phải lock; workflow: list → get → claim (đúng revision) → làm → complete; **thay đổi task không đánh thức wait_agent** — cần ai hành động thì `send_message`".

**`packages/core/agent-loop/src` (chỉ mục đích đối chiếu):** `agent-loop` là loop driver — plugin tạo `ReactLoopAgent` scoped, publish qua agent/session registry, sở hữu teardown có thứ tự (`FactoryOwnership`: accepting/teardown signal/live agents/startup tasks) + inbox projection. Orchestrator **không đụng** loop; mọi điều phối đi qua seam agent/subagent.

**`extensions/jev-hub-bridge` (chỉ README) — Mode 2 Native Orchestrator hiện tại.**
- Admission: `POST /goal` (text, goalId, `parts[]` với name/complexity/spec/`dependsOn` hoặc `autoPlan`), validate schema/duplicate/cycle **trước** event/worker (422); goalId trùng → 409 không rerun.
- Scheduling: task chỉ dispatch khi **mọi prerequisite `done` + verdict `verified`**; `AXIO_MAX_WORKERS` (mặc định 2); workspace `worktree` (per-task worktree + checkpoint/rollback/diff/merge/PR) vs `shared` (DSH task chung workspace chạy tuần tự).
- Routing: `dsh-agent-loop` (single-file) / `axio-dispatcher` (loop in-proc NIM + swarm board `swarm_post/swarm_read` trên event journal `axio.swarm.message`) / BYOA adapters (claude-code, codex, opencode, gemini-cli).
- Journal: `events.jsonl` canonical + `state.json` checkpoint dựng lại lúc boot; append fsync trước checkpoint; gap/JSON hỏng/sequence xung đột → chặn recovery có cấu trúc, **không discard event để PASS**; writer SQLite lock độc quyền; quarantine khi attempt lạ / worker sống không thuộc executor mới.
- Recovery: restart tại `verifying` **chạy lại verification từ baseline** không lặp write; retry có biên; reviewer `deterministic-diff-v1` (+ LLM layer fail-closed); inventory toàn workspace trước/sau; CLI capability `restricted` (ACL containment) + grant một-lần (sha256, expiry, tiêu thụ bền); loop-owner fencing (`axio.task.loop.owner` open/close) — nhưng **2 loop implementations** còn tồn tại (ARCH-01: `ToolDispatcher.runLoop` vs `AgentLoop`).

### 2.2 Bảng gap: pattern từ nguồn vs Axioren hiện tại

| # | Pattern (nguồn) | Axioren hiện tại | Gap & đánh giá |
|---|---|---|---|
| 1 | Tách Task / **Dispatch** (lần thử) + completion authority theo dispatch active (Orca) | `SubagentRunId` = residency epoch; team task có owner nhưng **không có attempt identity**; không khái niệm retry-of | **Thiếu**. Result settle không gắn attempt nào; retry không có địa chỉ |
| 2 | `worker_done` đúng một lần, mang `taskId+dispatchId` (Orca) | `SubagentResult` có stopReason nhưng **không gắn task**; delivery parent/caller | **Thiếu**. Không thể phát hiện stale result chốt nhầm task |
| 3 | Decision gate first-resolution-wins + `answer_conflict` (Orca) | Chỉ `send_message` + trạng thái task; câu hỏi không chặn task, không có resolution duy nhất | **Thiếu hoàn toàn** |
| 4 | Mailbox bền FIFO với delivery-id ack / peek / group address (Orca; CC mailbox write-success) | Inbox agent trong process (`nextTurn/nextStep`) + user message bền; team mailbox **historical**; không delivery-id | Một phần. Wake-based đã có; **ack + persist per-delivery thì chưa** |
| 5 | Tiến độ không đánh thức (`task-update --note`, heartbeat) (Orca) | `wait_agent` chặn; mọi message đều wake | **Thiếu** kênh progress-one-way |
| 6 | Self-claim + **file lock** chống race (CC) | `TeamTaskBoard.claim` + **CAS revision** + `taskReady` | **Đã có, mạnh hơn** (CAS + hàng đợi per Lead thay lock file) |
| 7 | Auto-unblock phụ thuộc (CC) | `ready` tính từ `blockedBy` trong `task-view.ts` | **Đã có** ở tầng view; không notify chủ động (chấp nhận được) |
| 8 | Hooks làm quality gate trên biên team (`TeammateIdle/TaskCreated/TaskCompleted`) (CC) | Lifecycle events `subagent/start|end` có containment nhưng **không có hook chặn/feedback** (exit-code semantics) | **Thiếu** surface hook kiểu veto |
| 9 | Orchestration-as-code: plan là artifact lưu/diff/replay + determinism ép buộc (CC workflows) | Bridge: goal admission + replay snapshot read-only; core: không có plan artifact | **Một phần** ở bridge; core orchestrator chưa có |
| 10 | Structured output schema với retries (CC workflows) | `SubagentStartRequest.outputSchema` + `attachStructuredRuntime` | **Đã có** (số lần retry không cấu hình được — minor) |
| 11 | Stall watchdog + bounded restarts phân loại (CC) | SDK run: cancel + teardown ladder; **không phát hiện stall** | **Thiếu** |
| 12 | Handoff **input filter** chọn lọc lịch sử (OpenAI) | `ContinuableCreateSpec.seed` = prefix **nguyên vẹn** (lossless, "a transformed prefix would diverge") — chỉ fresh/fork nhị phân | **Thiếu** seam filter (lưu ý: phải giữ invariant lossless — filter ở tầng *trình bày*, không phá log) |
| 13 | Handoff metadata có type do model sinh (`reason`, `priority`) (OpenAI) | Prompt text của tool-subagent; không có schema metadata | **Thiếu** (nhỏ, dễ thêm) |
| 14 | Checkpoint per node + pending writes: node thành công không re-run khi sibling fail (LangGraph) | Per-child event-sourced log; team `appendAndFlush` per-task; bridge: restart-at-verifying dùng baseline (tương tự tinh thần) | **Một phần**. Core team journal chưa có "per-unit write trước commit bước" cho chạy song song |
| 15 | Durability mode `exit/async/sync` làm config (LangGraph) | Flush **sync chặn** ở mọi đường (team journal, recordSelection) | **Thiếu** config mức durability |
| 16 | Worktree isolation **có enforcement 4 tầng** (path/cwd/git-redirect/shape) + lock + sweep (CC) | Bridge `AXIO_WORKSPACE_MODE=worktree`: tạo worktree + checkpoint, nhưng **không có tool-call-layer enforcement**; subagent core chỉ resolve `cwd` | **Thiếu enforcement** — điểm gap lớn nhất về an toàn parallel-edit |
| 17 | Permission escalation loop coordinator ↔ worker (Orca deny-with-reason) | Bridge: grant một-lần + permission dock; DSH approval system riêng; chưa có vòng ask/answer qua coordinator | **Một phần** ở bridge |
| 18 | Nested depth cap (Orca 4; CC depth) | `delegationDepthOf` monotone + `maxDepth` per request | **Đã có** |
| 19 | Hợp đồng "child's log is authoritative" cho stop reason (Orca worker telemetry) | `epochStopReason(ConsumedWork)` + `sdkChildOutcome(turn/end reason)` | **Đã có, cùng nguyên tắc** |
| 20 | Chỉ cho phép một loop owner / writer (Orca writer lock; bridge fencing) | Bridge `axio.task.loop.owner` + SQLite exclusive writer | **Đã có ở bridge**; core subagent có ChildLock + drain |

### 2.3 Nhận xét tổng hợp

- Axioren **mạnh hơn** các mẫu tham chiếu ở: CAS task revision (so file-lock CC), durability barrier tường minh (`TEAM_TASK_PERSISTENCE_UNCONFIRMED`, `PERSISTENCE_UNCONFIRMED`), stop reason suy từ log child, rollback đủ đường khi materialize, capability advertisement (từ chối sớm, never accepted-then-ignored).
- Ba khoảng trống lớn theo thứ tự rủi ro: **(a)** không có identity "lần thử" gắn kết quả → retry/escalation không an toàn; **(b)** worktree mode không có enforcement ở tầng tool-call → parallel edits dựa vào quy ước + writeScopes advisory; **(c)** không có decision gate → câu hỏi chặn hiện tại lẫn vào mailbox chung, không có resolution bất biến.

---

## Phần 3 — Kết luận: 5 đề xuất cho orchestrator

Mỗi đề xuất: cơ chế mượn, seam gắn trong repo, mức ưu tiên (Cao/Trung), trade-off ngắn.

### Đề xuất 1 — Dispatch ledger: tách "lần thử" khỏi "công việc", gắn id vào kết quả (mượn Orca) — **Cao**
- **Cơ chế:** thêm lớp `Dispatch` = một attempt của một team task trên một activation; `worker_done`-style result bắt buộc mang `taskId + dispatchId`; settle chỉ có giá trị khi dispatch còn active; task fail → về `ready` (hoặc `failed` theo circuit breaker) kèm mail coordinator; hỗ trợ `retry-of` tái dụng workspace attempt trước.
- **Seam:**
  - `packages/subagent/subagent/src/types.ts` — `SubagentActivationSpec`/`SubagentRunInfo` thêm `dispatchId?` (Branded), `SubagentResult` thêm `taskId?/dispatchId?`.
  - `packages/team/agent-team/src/types.ts` — `TeamDispatchSnapshot` (mới) + action `settle_attempt` trong `UpdateTeamTaskRequest`.
  - `packages/team/agent-team/src/task-board.ts` — tạo/settle dispatch trong transaction `TeamJournal`, check dispatch active trước khi nhận kết quả.
- **Trade-off:** thêm 1 lớp state + event (`team/dispatch`) — đổi lấy khả năng retry/escalation an toàn và audit "ai chốt dispatch nào". Không đổi contract hiện có (fields optional).

### Đề xuất 2 — Decision gate + `ask()` chặn task (mượn Orca) — **Cao**
- **Cơ chế:** gate = câu hỏi do Lead sở hữu, gắn `blockedBy`-style vào task; `gate_resolve` giữ resolution **đầu tiên**, lặp cùng giá trị OK, khác giá trị → `answer_conflict`; worker hỏi qua `ask` (không TUI prompt), được đánh thức bằng câu trả lời như mail.
- **Seam:**
  - `packages/team/agent-team/src/types.ts` — `TeamGateSnapshot { gateId, taskId, question, options, resolution?, status }` + events `team/gate` / `team/gate/resolved`.
  - `packages/team/agent-team/src/task-board.ts` — actions `gate_create` / `gate_resolve` (first-resolution-wins trong transaction journal); `task-view.ts` expose `gate` trên `TeamTaskView`.
  - `packages/team/tool-agent-team/src/index.ts` — tool `ask_lead` / `resolve_gate` cho model.
- **Trade-off:** thêm 1 loại record bền + 2 action — đổi lấy câu hỏi chặn có bất biến, thay vì message tự do không có trạng thái.

### Đề xuất 3 — Worktree isolation **có enforcement** cho subagent (mượn Claude Code worktrees) — **Cao**
- **Cơ chế:** capability `isolation: 'worktree'` trong start request; manager tạo worktree (branch mặc định, copy file gitignored khai báo), áp **4 tầng check** khi child thực thi: (1) chặn edit trỏ ra ngoài worktree, (2) chặn cwd resolve ra ngoài hoặc không chứng minh được, (3) chặn git redirect về main checkout (`-C`, `--git-dir`, env), (4) chặn lệnh mà văn bản không chứng minh git nằm trong worktree; worktree sạch → xóa ngay, có work → giữ cho sweep; lock lúc tạo chống dọn đè.
- **Seam:**
  - `packages/subagent/subagent/src/types.ts` — `SubagentStartRequest.isolation?` + `SubagentCapabilities.worktreeIsolation`.
  - `packages/subagent/subagent/src/manager.ts` — `resolveDirectory` → tạo worktree + đăng ký resource cho `Activation` (rollback qua materialize đã có).
  - `packages/subagent/subagent/src/out-of-process.ts` — backend ngoài process advertise `false` (mở rộng `NO_START_CAPABILITIES`).
  - Tham chiếu enforcement layers: `extensions/jev-hub-bridge` CLI capability (restricted ACL) — tier cao hơn chứa tier này.
- **Trade-off:** check tầng (4) có thể từ chối nhầm lệnh shell động — kèm tool error hướng dẫn viết lại (như Claude Code); bù lại parallel edits an toàn thật, không dựa vào `writeScopes` advisory.

### Đề xuất 4 — Handoff có kiểm soát: metadata schema + input filter cho seed (mượn OpenAI Agents SDK) — **Trung**
- **Cơ chế:** (a) tool ủy quyền nhận **metadata nhỏ do model sinh** (reason/summary, schema tường minh) ghi bền cùng `subagent/descriptor`; (b) **input filter seam** cho fork: provider khai báo bộ filter deterministic (vd bỏ tool-call items) áp lên **bản trình bày seed** — giữ invariant "seed là prefix lossless" ở log (filter chỉ tác động thứ child nhìn thấy, không biến đổi log như `ContinuableCreateSpec` hiện yêu cầu); (c) `handoffDescription` per provider mô tả "khi nào nên ủy quyền" (bên cạnh `agentRouteDefaults` đã có).
- **Seam:**
  - `packages/subagent/subagent/src/types.ts` — `SubagentStartRequest.handoffMeta?` (schema) + `SubagentProvider.handoffDescription?`.
  - `packages/subagent/subagent/src/child-agent.ts` — áp filter khi dựng seed cho fork (điểm kế bên `captureDelegatedPolicyOverrides` / `snapshotSubagentDescriptor`).
  - `packages/subagent/tool-subagent/src/index.ts` — tool schema nhận metadata.
- **Trade-off:** filter phải được chứng minh không phá lossless invariant (kiểm tra bằng test so sánh replay); metadata thêm vài trăm token — đổi lấy truy vết được lý do ủy quyền trong log.

### Đề xuất 5 — Pending writes + durability mode cho bước song song (mượn LangGraph) — **Trung**
- **Cơ chế:** với một "super-step" orchestration (tập task claim/complete đồng thời), ghi **per-unit write bền ngay khi đơn vị xong** trước khi commit bước; resume sau sibling-failure chỉ chạy lại phần dở; cấu hình durability `sync | async | exit` qua Config (mặc định giữ sync như hiện nay); nhớ nguyên tắc LangGraph: crash trước checkpoint đầu = thread chưa từng tồn tại → **ghi admission ngoài checkpoint** (bridge `events.jsonl` admission đã đúng nguyên tắc này — giữ làm chuẩn).
- **Seam:**
  - `packages/team/agent-team/src/journal.ts` — tách `appendAndFlush` thành `appendUnit` (per-task, bền ngay) + `commitStep` (điểm commit bước, có thể async theo mode).
  - `packages/team/agent-team/src/types.ts` — `Config.durabilityMode?` (`'sync' | 'async' | 'exit'`, default `'sync'`).
  - `packages/team/agent-team/src/task-view.ts` — expose trạng thái pending/committed cho projection.
  - Tham chiếu chuẩn admission đã đúng: `extensions/jev-hub-bridge/README.md` (events.jsonl fsync-trước-checkpoint, restart-at-verifying).
- **Trade-off:** async/exit tăng throughput nhưng nới cửa sổ mất vết — giữ `sync` mặc định, chỉ bật async cho board có tải claim cao; per-unit write tăng số event — bù bằng retention/compaction của projection hiện có.

### Thứ tự khuyến nghị thực hiện
1 → 2 (cùng lớp team task model, xây trên transaction journal sẵn có) → 3 (độc lập, lợi an toàn lớn nhất cho parallel work) → 4 → 5 (tối ưu vận hành, làm sau khi 1–2 ổn). Đề xuất 1 là điều kiện tiên quyết cho escalation/retry; đề xuất 3 có thể tiến hành song song vì nằm ở tầng subagent riêng.
