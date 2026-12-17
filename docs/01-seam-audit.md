# 01 — Seam Audit: DeepSeek Harness (fork Axioren) × Hindsight Verified Inner Loop

Tài liệu nghiên cứu Pha 1 (read-only). Mọi khẳng định về hook/event/payload đều trích dẫn `file_path:line_number` từ mã nguồn cục bộ hoặc bundle adapter đã cài; không suy đoán API. Ngày audit: 17/12/2026, nhánh `rust`, working tree sạch. Citation từ subagent điều tra đã được spot-check trực tiếp tại các điểm trọng yếu.

## 0. Tham số đã resolve từ môi trường

| Tham số | Giá trị | Bằng chứng |
|---|---|---|
| Harness mục tiêu (fork) | DeepSeek Harness "Axioren" — fork nguồn duy nhất trên máy | `E:\Workspace\Projects\Axioren`, remote `fork` = kh4i-dev/deepseek-harness; bản clone OpenCode tại `E:\Workspace\References\opencode\opencode` là upstream `sst/opencode` (không phải fork) |
| Hindsight Core | daemon `http://127.0.0.1:9077`, bank `coding-agent::Axioren`, harness `opencode2` | `hindsight_diagnose`; config `C:\Users\My PC\.hindsight\coding-agent.json` (`serverMode: daemon`, `apiPort: 9077`) |
| Adapter chính chủ | `@vectorize-io/hindsight-coding-agents@0.9.1` tại `C:\Users\My PC\.hindsight\coding-agents` | `package.json` (repository `vectorize-io/hindsight`, directory `hindsight-integrations/coding-agents`); `.install-origin.json` (staged từ npm cache 2026-12-10) |
| Nạp vào OpenCode | plugin path trực tiếp trong `plugins[]` | `C:\Users\My PC\.config\opencode\opencode.json:28` |
| Bank sandbox (Pha 3) | `coding-agent::sandbox-test` — tách khỏi bank thật | yêu cầu nhiệm vụ; cơ chế tách xem §4.4 (`bankId`/`mapPathToBank`/`banks.<id>`) |
| Runtime adapter | TypeScript/Node (ESM) theo convention repo | [AGENTS.md](../AGENTS.md) root (ESM everywhere); repo dùng Node ^24 |

**Giả định đã ghi chú:** nếu mục tiêu thật là OpenCode (không phải fork DSH), thì nửa adapter/xung đột (§4) giữ nguyên 100%, còn nửa seam repo (§2, §3, §5) cần audit lại trên `E:\Workspace\References\opencode\opencode`. Bằng chứng môi trường (fork duy nhất + Phase 3 tạo nhánh + vocab "lint/typecheck/test" của repo) nghiêng về DSH/Axioren.

## 1. Bản đồ pipeline — luồng User Prompt → Session Stop

Turn flow chính thức ([architecture.md](architecture.md) dòng 89–110): `turn/start` → claim input → `agent/pre-step` (waterfall; accept/rewrite/reject) → `step/start` → `agent/request` → `prepareCall` → commit `system/message` → derive history → `llm/stream` → `assistant/message` → `tool/call` → `tools/pre-execute` → guards → `tools/execute` → tool body → `tools/post-execute` → `tool/result` → `step/end` → (lặp step) → `agent/turn-stopping` (serial) → `turn/end`.

Bảng seam theo từng giai đoạn (chi tiết + citation từng mục):

| Giai đoạn | Seam native | Khả năng of plugin |
|---|---|---|
| User Prompt | `agent/pre-step` (waterfall, payload có `messages`/`turn`/`step`/`signal`/`modelSelection`) | reject / rewrite messages / thêm context — không cần sửa core (§3.1) |
| Context Assembly | `ctx.systemPrompt.section()`; inbox `prepend/splice`; `agent.inject()` | thêm section prompt sống qua compact; chèn user/message durable (§3.1, §3.3) |
| LLM Call | `agent/request` (deprecated), `agent/request-error`, `llm/stream` | observe; recovery/retry qua `agent/request-error` (§3.1) |
| Tool Dispatch | `tools/pre-execute` (waterfall) + `ToolGuard` + `ctx.approval` | **block** (deny/cancel/ask); không sửa được arguments (§2) |
| Tool Result | `tools/post-execute` (waterfall) → `finalizeContent` → `tools/result` (emit) | **block + replace output + thêm context trước khi model đọc** (§2.5) |
| Compaction | `compaction/start|summary|end|prune` (durable, log-only); `SessionStartSource: 'compact'` | observe native; quy tắc cốt lõi sống qua compact qua system-sections + runtime-context re-projection (§3.3) |
| Session Stop | `agent/turn-stopping` (serial, `steer()`), `turn/end`, `agent/disposed`, `session/disposed`, `session/flush` | chạy work cuối phiên; force another step (§3.4) |

## 2. Điểm chặn Tool (PreToolUse / PostToolUse / Permission)

### 2.1 Khai báo & emit — `packages/core/tools`

Bốn event pipeline khai báo bằng declaration merging vào Cordis `Events` tại `packages/core/tools/src/events.ts:6-65`:

- `tools/pre-execute` — `events.ts:18`, mode **waterfall**: `(exec: ToolExecution, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>`. JSDoc `events.ts:9-13`: "Allow, deny, cancel, or ask before dispatch. `next()` delegates to allow... missing approval support turns `ask` into denial". Emit tại `packages/core/tools/src/pipeline.ts:270-273`.
- `tools/execute` — `events.ts:29`, waterfall around-dispatch (timeout/retry/metrics); wrapper chỉ được đổi `exec.signal`, call identity bất biến (`events.ts:20-24`). Emit `pipeline.ts:379-382`.
- `tools/post-execute` — `events.ts:41`, waterfall: `(exec, result: Readonly<ToolExecutionResult>, next) => PostToolDecision`. JSDoc `events.ts:31-32`: "Accept, replace, enrich, or block a normalized dispatch result... thrown tools still reach this waterfall as errors". Emit `pipeline.ts:577-580`.
- `tools/result` — `events.ts:49`, mode **emit** (không phải waterfall): observe kết quả đã freeze, lossless JSON, listener failure được containment (`events.ts:42-48`). Dispatch `pipeline.ts:497-499`.
- `tools/change` — `events.ts:63`, emit, thông báo registry thay đổi.

Thứ tự thực thi toàn pipeline ([tool-execution-pipeline.md](tool-execution-pipeline.md) dòng 6, tài liệu sinh tự động): `tools/pre-execute` chạy đầu tiên → monotonic guards → `tools/execute` → body → `projectContent` → `tools/post-execute` → normalize → `finalizeContent` → `tools/result`. "the three waterfalls may transform a call" (dòng 6).

### 2.2 Khả năng BLOCK — `PreToolDecision`

`packages/core/tools/src/contracts.ts:390-394` (đã đọc trực tiếp):

```ts
export type PreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string; info?: ToolErrorInfo }
  | { kind: 'cancel' }
  | { kind: 'ask'; reason?: string; displayReason?: {...} }
```

- `deny` materialize reason + structured error identity (`ToolErrorInfo {name, code, reason?}` — `contracts.ts:285-290`) thành isError result — model đọc được lý do block.
- `contracts.ts:387-388` ghi rõ: **"Input rewriting is excluded because arguments are already logged and presented"** — plugin KHÔNG sửa được arguments tool call ở pre-execute (chỉ deny/ask/cancel). Đây là điểm mù có chủ đích (§6.1).
- Waterfall semantics: gọi `next()` để delegate; return decision để short-circuit (repo convention: [AGENTS.md](../AGENTS.md) root — "Waterfall listeners MUST call `next()`").

### 2.3 Monotonic guards (không thể bị listener order vô hiệu)

- `ToolGuard = (execution: Readonly<ToolExecution>) => string | ToolGuardDenial | undefined` — `contracts.ts:426`; `ToolGuardDenial {reason, info?}` — `contracts.ts:429-433`.
- JSDoc `contracts.ts:421-422`: "Because guards have no allow result, listener ordering cannot turn a denial back into permission."
- Đăng ký: `ctx.tools.guard()` — `packages/core/tools/src/index.ts:533-535` (trả disposer qua `ctx.effect`). Evaluation sau pre-execute + approval: `pipeline.ts:284` (`decision.kind === 'allow' ? this.tools.checkGuards(exec) : decision`); `checkGuards` chạy global + inherited layers — `index.ts:542-549`. Denial materialize `pipeline.ts:285-295`.

### 2.4 Permission/approval seam (`ask`)

- Routing: `gate.kind === 'ask'` → `serviceAsk` qua `ctx.get('approval')` — `pipeline.ts:274-276`; không có service/agent ⇒ deny `APPROVAL_UNAVAILABLE` (`pipeline.ts:526-538`).
- `ApprovalService` — `packages/interaction/user-approval/src/index.ts:168` (key `approval` dòng 178); `approval.request({agent, toolName, callId, reason?, displayReason?, signal})` — `pipeline.ts:539-546`.
- Outcome mapping `pipeline.ts:547-561`: `allowed-once` → allow; `rejected/cancelled/unavailable` → deny với `ApprovalError`.
- Answerer chain là waterfall `approval/request` — `packages/interaction/user-approval/src/types.ts:87-91`; audit events `approval/asked`/`approval/decided` — `types.ts:44-58` (append tại `index.ts:253-260`).

### 2.5 Khả năng MUTATE/INJECT vào tool output trước khi model đọc — `PostToolDecision`

`contracts.ts:401-404` (đã đọc trực tiếp):

```ts
export type PostToolDecision =
  | { kind: 'accept'; content?: ContentBlock[]; value?: never; additionalContexts?: UserMessage[] }
  | { kind: 'accept'; value: JsonValue; content?: never; additionalContexts?: UserMessage[] }
  | { kind: 'block'; feedback: ContentBlock[]; info?: ToolErrorInfo; additionalContexts?: UserMessage[] }
```

- **Replace kết quả**: `accept.value` (revalidated + re-rendered — `pipeline.ts:598-606`) hoặc `accept.content` (presentation-only — `pipeline.ts:608-612`); không được replace cả hai — `pipeline.ts:591-593` throw TypeError.
- **Block + feedback**: `block.feedback` trở thành error result có `info` structured — model đọc được corrective feedback.
- **Inject context**: `additionalContexts?: UserMessage[]` trên cả accept lẫn block → FIFO của batch, được splice vào inbox `next-step` SAU các `tool/result` đã record, thành `user/message` durable: `packages/core/tools/src/batch.ts:256-268` (commit), `packages/core/agent-loop/src/agent.ts:579-581` (đã đọc trực tiếp):

```ts
for (const context of result.additionalContexts) {
  this.inbox.splice('next-step', this.inbox.nextStep.length, 0, [context])
}
```

- Declaration `additionalContexts`: `contracts.ts:362` (success) + `:374` (failure); `ToolBatchResult` — `packages/core/tools/src/registry.ts:91-94`. Nguồn thứ hai: `deferContext()` của tool body — `pipeline.ts:217-219`, merge `pipeline.ts:387-395`.
- Thứ tự quyết định: `tools/post-execute` chạy TRƯỚC `finalizeContent` + `tools/result` ([tool-execution-pipeline.md](tool-execution-pipeline.md) dòng 22-27) ⇒ mutation của plugin xảy ra trước khi `tool/result` durable event được append và trước khi model đọc kết quả.

### 2.6 Cơ chế đăng ký listener + disposer

- `ctx.on(name, listener, options?)` trả `() => boolean` disposer — `vendor/cordis/src/events.ts:96`. Event map là declaration merging (`declare module '@deepseek-ai/cordis' { interface Events {...} }` — `events.ts:6-7`).
- Listeners được scope-filter theo agent (`Scoped<ToolsService>` — `events.ts:14,36,44`).
- Example production listener trên `tools/pre-execute`: `packages/experimental/auto-review/src/index.ts:745`.
- Convention repo: "Registrations are effects" — [AGENTS.md](../AGENTS.md) root; registry `register()` trả disposer — `packages/core/tools/src/index.ts:166-175`.

### 2.7 Hook bridge ngoài-repo (Claude Code `hooks.json` chạy trong DSH)

`packages/experimental/hooks-claude-code` chạy hooks.json kiểu Claude Code bằng cách program vào chính các extension-point native trên:

| Hook point | Extension-point native | Citation wiring |
|---|---|---|
| `SessionStart` | `agent/created` (awaited init, detached) | `src/index.ts:212` |
| `UserPromptSubmit` | `agent/pre-step` waterfall (reject/context) | `src/index.ts:228` |
| `PreToolUse` | `tools/pre-execute` waterfall (deny/ask) | `src/index.ts:247` |
| `PostToolUse` | `tools/post-execute` waterfall (block+feedback/context) | `src/index.ts:256` |
| `Stop` | `agent/turn-stopping` serial + `agent.steer()` force next step | `src/index.ts:284`, `:289` |
| `SubagentStart/Stop` | `subagent/start`, `subagent/end` | README dòng 89 |

- Mapping bảng: [hooks-claude-code README](../packages/experimental/hooks-claude-code/README.md) dòng 58-66 (capability table), dòng 89 (hook point mapping), dòng 158 (blocking text: `Error: blocked by PreToolUse hook`, `blocked by PostToolUse hook`, `continue: blocked by Stop hook`; `HookError` với `HOOK_DENIED`/`HOOK_BLOCKED` trên `tool/result`).
- Log-only session events `hook/invoked` (`{turn, point, dialect, matcher?, handlerId}`) + `hook/result` (`{turn, point, handlerId, decision, exitCode?, stderrSummary?, durationMs}`) — `packages/experimental/hook-protocol/src/types.ts:19-25`, `:31-39`; emit helpers `packages/experimental/hook-protocol/src/events.ts:75-82`, `:92-103`.
- Vocabulary dùng chung (exit code, stdout JSON, `decision: approve|allow|block|deny|ask`, `additionalContext`, `continue:false`) — `packages/experimental/hook-protocol/src/types.ts:89-137`. `updatedInput` được parse nhưng KHÔNG honor (`types.ts:131-136`).
- Limitations đáng kể (README dòng 175-183): 23/30 event của CC không hỗ trợ — gồm **`PreCompact`, `PostCompact`, `SessionEnd`, `Notification`, `FileChanged`, `PostToolUseFailure`, `PostToolBatch`**; `transcript_path` luôn `''` (session log zstd không đọc được từ hook script — dòng 93, 182); `updatedToolOutput`/`updatedMCPToolOutput` không hỗ trợ (dòng 179); `Stop` blocking không có consecutive-block cap — "force-continues every step unless it self-limits" (dòng 181).
- Bridge chỉ nhận command-hook `{type:'command', command, timeoutSec?}` — `hook-protocol/src/types.ts:56-61`; `http/mcp_tool/prompt/agent` handlers bị skip (README dòng 183).

**Kết luận §2:** PreToolUse-equivalent = `tools/pre-execute` + `ToolGuard` + `approval/request`; PostToolUse-equivalent = `tools/post-execute` (block/replace/additionalContexts trước khi model đọc). Plugin native đủ quyền; bridge CC là compatibility layer có giới hạn (§6).

## 3. Vòng đời ngữ cảnh (Context Assembly & Compaction)

### 3.1 Điểm tiêm context vào request

- **`agent/pre-step`** — waterfall đầu tiên của mỗi step: khai báo `packages/core/agent/src/runtime-types.ts:358-360` với payload `{agent, messages: UserMessage[], turn, step, signal, modelSelection}` (JSDoc `:350-357`); decision `PreStepDecision` = `{kind:'reject'} | {kind:'enter', messages, startsRequestSeries?: true}` — `runtime-types.ts:148-155`. Emit trong `preStep()`: default handler tự project runtime-context rồi `enter` — `packages/core/agent-loop/src/agent.ts:297-305`. `reject` → turn kết thúc `blocked`; enter rỗng ở step đầu đóng turn không tốn model call (`agent.ts:335-344`). Rewrite `messages` = inject/thay nội dung prompt vào step — **seam chính cho recall Hindsight**.
- **`agent/request`** (deprecated — `runtime-types.ts:372`): waterfall trên `LlmCallConfig` (`:383`), emit `agent.ts:615-618`; loop enforce bất biến provider/model/effort (`agent.ts:620-621`) và "this waterfall cannot mutate messages" (`runtime-types.ts:370-371`) ⇒ KHÔNG phải điểm tiêm content.
- **`agent/request-error`** — waterfall recovery trả `{kind:'retry'}` (`runtime-types.ts:384-399`); compaction-basic dùng cho context-overflow recovery (§3.3).
- **Inbox**: `prepend/replace/remove/splice` — `runtime-types.ts:105-135`; splice "durably record the normalized result" (`:122-129`) ⇒ mọi inbox mutation là durable `user/message`.
- **`agent.inject(message)`**: queue model-facing context cho pre-step kế tiếp **không wake driver** — khai báo trên interface `Agent` (`runtime-types.ts:272-280`: "Queue model-facing context for the next pre-step without waking the driver"), implement `inject = send(input, 'next-step', false)` — `agent.ts:184-186`; đối chiếu `steer() = send(..., true)` — `:180-182` (cơ chế force-step của `agent/turn-stopping`). Landing như synthetic `user/message` với `source` phân biệt — `packages/core/session/src/types.ts:323-330`. Caller thật: `packages/core/tool-registry-ptc/src/index.ts:149-152` (source `ptc-mode`).
- **`MessageSourceMap`** merge-extensible — base kinds `user/model/tool/system-prompt` (`packages/llm/llm/src/message.ts:135-140`); mỗi producer đăng ký source riêng: `runtime-context` (`packages/core/agent-loop/src/runtime-context.ts:14`), `compact-checkpoint` (`packages/compaction/compaction/src/index.ts:27`), `skill-catalog` (`packages/skill/tool-skill/src/index.ts:49`), `goal` (`packages/goal/goal/src/domain.ts:57`)... ⇒ recall injection nên dùng source kind riêng để attribution đúng quy tắc "model-visible ⟺ logged".
- **Skill catalog** là ví dụ production: `<available_skills>` inject thành durable user message qua listener `agent/pre-step` — `packages/skill/tool-skill/src/index.ts:222`; user-explicit `/<name>` cũng qua `agent/pre-step` (`:190`, regex `:431`); tool `skill` load full content — `:93`, `:174`; `renderSkillContent` — `packages/skill/skill/src/index.ts:173`.
- **System prompt sections**: `ctx.systemPrompt.section(section)` trả disposer, nearest-scope-wins rồi latest-registration — `packages/core/system-prompt/src/index.ts:546-572` (label effect `:571`); anh em: `context()` (`:598` — dynamic runtime context), `tools()` (`:630`), `variable()` (`:646`); presentation waterfall `system-prompt/assemble` (`:41`). Admission vào `system/message`: `PromptAssembly.systemUpdates(retry)` so sánh sections capture với committed state — `index.ts:181-187`; loop commit chúng như `system/message` events trước mỗi attempt — `agent.ts:441-444`.

### 3.2 Quy tắc "model-visible ⟺ logged" (ràng buộc cho recall injection)

[architecture.md](architecture.md) dòng 136: "**Model-visible means logged.** Every model request must be reconstructable from the log. New model-visible inputs require session events." ⇒ context Hindsight recall BẮT BUỘC đi qua seam có logging (`agent/pre-step` enter-rewrite / `additionalContexts` / inbox `user/message` / system sections), không được tiêm "chui". Model history derive từ log qua `deriveMessages()` — [architecture.md](architecture.md) dòng 132.

### 3.3 Compaction — trigger, event, cái gì sống sót

- **Trigger**: `CompactionTrigger = 'pressure' | 'context-overflow'` — `packages/compaction/compaction/src/index.ts:32`; service `ctx.compaction` (abstract engine: `compactIfNeeded`/`compactNow`/`compactRegion` — `index.ts:136-193`). Backend `compaction-basic` chạy pressure trigger ngay tại step boundary trong listener `agent/pre-step` — `packages/compaction/compaction-basic/src/index.ts:191-194, 217`; overflow recovery qua listener `agent/request-error` với `CONTEXT_WINDOW_EXCEEDED_CODE` → `compactIfNeeded(agent, 'context-overflow')` → `{kind:'retry'}` (`:240-284`). Ngưỡng: `thresholdRatio` default 0.8, verbatim tail `retainRatio` default 0.16 — `compaction-basic/src/config.ts:19-23`; lệnh `/compact` → `compactNow` — `packages/compaction/command-compact/src/index.ts:68`.
- **Event (log-only, declaration-merged vào SessionEventMap)**: `compaction/start` (giữ lock) — `packages/compaction/compaction/src/types.ts:24`; `compaction/summary` (summary content trong `data.summary`, `shadowedRange`, provider/model, `rawOutput`/`llmStreamCall`) — `types.ts:34-67`; `compaction/end` (nhả lock, `error?`) — `:72`; `compaction/prune` (shadow price) — `:82-88`.
- **Surface**: summary KHÔNG phải surface event — JSDoc `types.ts:26-32`: "the actual surface replacement is performed by the immediately following `user/message` event that shadows the compacted range. That adjacency is contractual"; replacement mang `source: compact-checkpoint` (`compaction/src/index.ts:27`) + `surfaceOp: {op:'replace', startSeq, endSeq}` (`packages/compaction/compaction/README.md:142`).
- **System head rebuild sau compaction**: fold `systemSections` đặt cờ `needsRebuild` khi thấy `compaction/summary` — `packages/core/system-prompt/src/projection.ts:41-43`; rebuild path thay các system additions không-rỗng bằng system message rỗng rồi replace head bằng instructions capture với `source.reset: true` — `system-prompt/src/index.ts:854-866`; `packages/llm/llm/src/message.ts:58-59` ("Original admission supersedes all previously admitted sources"); `source.reset` xoá `needsRebuild` — `projection.ts:62`; gate `if (retry && !state.needsRebuild) return []` — `index.ts:843-845` ⇒ rebuild chỉ chạy ở attempt đầu sau một logged compaction summary — khớp [architecture.md](architecture.md) dòng 98 + 122.
- **Cái gì sống sót**: tail gần giữ nguyên văn theo `retainRatio` (`config.ts:23`; README:36 "recent history is untouched and the conversation continues from the summary"); initial system node nằm ngoài range compact (`compaction/src/index.ts:170`); cạnh range phải tool-pairing balanced để assistant tool calls remain paired (`index.ts:172-174`); nội dung bị shadow **vẫn còn trong raw log**, replay deterministic (`compaction/compaction/README.md:12, 97`).
- **Compaction = session start mới**: `SessionStartSource = 'startup' | 'resume' | 'clear' | 'compact'` — `packages/core/agent/src/runtime-types.ts:161`; adapter chính chủ exploit đúng cơ chế này để re-inject memory sau compact (§4.3).
- **Retained runtime context**: `RuntimeContextProjection` theo dõi snapshot runtime-context (source `runtime-context`) còn hiệu lực — `packages/core/agent-loop/src/runtime-context.ts:36-39`; intro snapshot kế tiếp ghi rõ "It replaces earlier versions of this context, including any retained in conversation summaries" (`:82`); khi compaction replace node chứa snapshot đang retained, projection tự xoá trạng thái retained (`:61-64`); reconcile trong step() — `agent.ts:446-451`. ⇒ **Quy tắc cốt lõi muốn sống qua compact phải nằm ở system-prompt sections** (được re-admit khi rebuild head) **hoặc runtime-context** (re-project mỗi attempt), không phải message tiêm tạm (bị shadow).
- **Image offload** (cơ chế riêng, không phải summary): event `image/offload` + waterfall `compaction/summary-error` — `packages/compaction/compaction-image-offload/README.md:38, 54`; waterfall khai báo `compaction/src/index.ts:106`.

### 3.4 Session Stop & hook cho end-of-session work

- **`agent/turn-stopping`** — serial, không `next()` (`runtime-types.ts:425-427`); JSDoc `:410-420`: "a listener that objects steers (`agent.steer(...)`) and the machine re-reads its inbox: fresh steering runs another step, none closes the turn. Data decides, so listener order cannot change the outcome"; tool result mang `concludesTurn` là control ngược chiều bằng data. Emit chỉ khi inbox `next-step` rỗng — `agent.ts:377-381`.
- **`turn/end`**: `TurnEndReason` = `completed`/`aborted`/`blocked`/`error`/`max-tokens` (+ marker `interrupted`/`forked`) — `packages/core/session/src/types.ts:221-253`; loop append trong `finally` — luôn commit một reason — `agent.ts:408-409`.
- **Close lifecycle** ("closing events commit before removal"): `handle.close()` drain events đã route vào handle, listener live-event phải còn mount qua driver shutdown, rồi mới detach agent/session — `packages/core/agent-loop/src/index.ts:525-536`; `agent/disposed` emit sau driver quiescence nhưng trước session detach — `runtime-types.ts:302-309`; removal khỏi store phát `session/disposed` — `packages/core/session/src/index.ts:64-71`.
- **4 điểm đã verify cho end-of-session work**: (1) feed `session/event` — `session/src/index.ts:85`; (2) `agent/disposed` — `runtime-types.ts:309`; (3) `session/disposed` — `session/src/index.ts:71`; (4) `session/flush` — "Awaited parallel durability checkpoint: every listener runs and the caller awaits all of them, with no waterfall veto" — `session/src/index.ts:86-93`.
- **Durability tại turn boundary**: loop không await flush tại turn boundary; `dsh-session-checkpoint-policy` owns per-request durability checkpoint; consumer đọc storage sau `whenIdle()` phải tự flush — `session/src/types.ts:311-316`.
- **Goal continuation** (ví dụ re-inject tự động có kỷ luật): `ctx.goals` — `packages/goal/goal/src/index.ts:56-59, 236`; round driver tạo user message source `goal` + `agent.followup(message)` — `packages/goal/goal-round-driver/src/index.ts:190-194, 208`; round fold từ chính `user/message` source `goal` — `goal/src/index.ts:145-146`. ⇒ Pattern cho re-inject recall định kỳ: source kind riêng + `followup`/`inject`, không bẩn system prompt.

## 4. Xung đột với `hindsight-coding-agents` chính chủ

### 4.1 Adapter là gì, cài ở đâu

`@vectorize-io/hindsight-coding-agents@0.9.1` — "Reflect-only Hindsight long-term memory for coding agents (harness-pluggable)", hỗ trợ ~16 harness (bin `claude-hook.js`, `codex-hook.js`, `opencode`/`opencode2`, export `./dsh`...). Cài tại `C:\Users\My PC\.hindsight\coding-agents` (staged từ npm cache qua npx — `.install-origin.json`), nạp vào **OpenCode** qua `opencode.json:28`. **Trên DSH fork này: CHƯA mount** — `git grep -i hindsight` trong repo = 0 hit.

### 4.2 Build DSH (`dist/dsh.js`) — auto-retain ở những sự kiện nào

`dsh.js` là Cordis function plugin (`var dsh_default = { name, inject, apply }`; exports `createDshHooks`, `dshSessionEvents`, `readPastSession`...). `apply(ctx)` đăng ký (trích từ bundle):

```js
ctx.on("agent/session-start", hooks.sessionStart);
ctx.on("agent/pre-step", hooks.preStep, { prepend: true });
ctx.on("agent/turn-stopping", hooks.turnStopping);
ctx.on("agent/disposed", hooks.disposed);
ctx.inject(["tools"], (toolCtx) => { registerTools(toolCtx, process.cwd()); });
ctx.inject(["sessionPersistence"], (scoped) => { sessionStore = scoped.sessionPersistence; ... });
```

Hành vi auto (từ `createDshHooks` trong bundle):

- **`preStep`**: sau khi `await next()` nhận decision `enter` ⇒ gọi `workspace.core.onPrompt(sessionId, prompt)` (**write-back transcript mỗi prompt**) rồi `core.getInjection(sessionId)` ⇒ nếu có injection khác lần trước, trả `{kind:"enter", messages:[...decision.messages, injectionMessage(injection)]}` — **inject memory vào step message**.
- **`turnStopping`**: `await workspace.core.onSessionIdle(sessionId)` — **RETAIN transcript mỗi lần turn dừng**.
- **`sessionStart`**: `ensureSeeded(workspace)` — NHƯNG event `agent/session-start` **không tồn tại trong fork này** (grep toàn repo = 0; fork khai báo `agent/created` — `packages/core/agent/src/runtime-types.ts:300`, emit `packages/core/agent/src/index.ts:575`). Hook này inert trên Axioren; seeding vẫn xảy qua `ensureSeeded` trong `preStep`. → Version-drift: adapter build cho upstream có event này.
- **Tools**: `registerTools` đăng ký bộ `hindsight_*` (phiên hiện tại thấy 8 tool: `hindsight_capture_initiative`, `hindsight_diagnose`, `hindsight_ingest_document`, `hindsight_list_pages`, `hindsight_read_page`, `hindsight_reflect`, `hindsight_search_pages`, `hindsight_sync_status`; bundle còn chứa các chuỗi `hindsight_*` khác thuộc API path).
- **Mount gap**: `package.json` khai `dsh.bundle.patch: ./cordis.patch.yml` + `exports "./cordis.patch.yml"` nhưng **bản cài thiếu file này** (`Test-Path` = False) ⇒ nếu mount vào DSH phải tự viết patch row thủ công (§5.3).

### 4.3 Build OpenCode (`dist/opencode2.js`) — đang chạy trên máy, retain gì

- `"chat.message"` hook: `core.onPrompt(sessionID, textOf(output.parts))` + prepend injection part vào message (comment trong bundle: bỏ `experimental.chat.system.transform` vì "made the system prompt change between turns and broke the provider's prefix cache (#5914)").
- `"experimental.chat.messages.transform"`: **write-back giữa phiên** — `core.onTranscript(sid, readOpencodeMessages(msgs), false)`, gated `core.writeBackEnabled`; comment: "upserts every N user turns... `session.idle` below closes that gap; this stays as the mid-session cadence path".
- `event` hook: `session.idle` → `core.onSessionIdle(sid)` — comment: "The Stop-equivalent these hosts otherwise lack... the only moment the completed exchange is readable. Without it a session's last turn — usually its conclusion — was never retained at all"; `session.compacted` → `core.onCompacted(sid)` — "a compaction counts as a new session start (#6527), so the next prompt delivers memory again".

⇒ **Xung đột thực tế trên máy này**: mọi phiên OpenCode trong `E:\Workspace\Projects\Axioren` (có trong `optInPaths`) đang auto-retain transcript CHƯA kiểm chứng vào bank `coding-agent::Axioren` theo nhịp "mỗi N user turns + mỗi lần idle". Đây đúng là nguồn "log nhiễu chưa kiểm chứng" mà nhiệm vụ cảnh báo.

### 4.4 Cần tắt/ghi đè hook nào (các lever có citation)

Config adapter — `C:\Users\My PC\.hindsight\coding-agent.json` (hiện: `optInOnly: true`, `optInPaths` gồm Axioren, `gitIngest: "message"`, `autoInject: "reflect"`, `retainExtractionMode: "concise"`, `retainTags: project:{gitProject}`, `apiPort: 9077`). Reference table đầy đủ trong `skill\hindsight-coding-agent-setup\SKILL.md` dòng 146-184 + 196-201:

| Lever | Effect | Citation (SKILL.md setup) |
|---|---|---|
| `retainSessions: false` | TẮT session write-back — "honored by every harness: hook harnesses write the transcript on Stop" | dòng 196; ví dụ per-bank dòng 465 |
| `bankId: "coding-agent::sandbox-test"` | Static bank explicit (unset ⇒ per-repo dynamic) | dòng 152 |
| `bankIdTemplate` (default `coding-agent::{gitProject}`) | Đổi format bank dynamic | dòng 154 |
| `mapPathToBank` | absolute path → bank, longest prefix wins, "overrides everything" | dòng 155 |
| `banks.<id>` section | per-bank override (vd `{gitIngest, retainSessions, bank}`) | dòng 464-465, 485-486 |
| `optInOnly` / `optInPaths` | memory chỉ chạy trong dự án opt-in | dòng 156-157 |
| `disabled: true` | hard off-switch (inert) | dòng 169 |
| `writeTools: false` | không đăng ký 2 tool write (capture_initiative, ingest_document) | dòng 180 |
| `autoInject: "none"` | không inject gì ở first prompt | dòng 175 |

**Khuyến cáo cho sandbox (chi tiết ở Pha 2):** (a) KHÔNG mount `dsh.js` chính chủ vào profile sandbox — tự viết plugin verified-only; (b) thực nghiệm với OpenCode song song phải trỏ bank thực nghiệm qua `mapPathToBank`/`bankId` + tắt `retainSessions` cho bank thật, hoặc tạm loại Axioren khỏi `optInPaths` khi chạy thực nghiệm; (c) `HINDSIGHT_CONFIG` cho phép trỏ file config khác (SKILL.md dòng 77-79) — isolate cấu hình thực nghiệm khỏi cấu hình thật.

### 4.5 Hooks.json của adapter và đường qua bridge DSH

`hooks/hooks.json` (bản cài, dialect `dcode`): `SessionStart` → `dist/dcode-sessionstart-hook.js`, `UserPromptSubmit` → `dist/dcode-hook.js`, `Stop` → `dist/dcode-stop-hook.js` (timeout 30/30/60s). Adapter cũng ship `claude-hook.js`/`claude-sessionstart-hook.js`/`claude-stop-hook.js` (bin trong `package.json`). Ba hook point này **đều nằm trong tập bridge DSH hỗ trợ** (§2.7) ⇒ về nguyên tắc có thể chạy hooks chính chủ trong DSH qua `hooks-claude-code`. NHƯNG: (i) Stop-hook không cap ⇒ nguy cơ force-continue vô hạn (README dòng 181); (ii) `transcript_path=''` ⇒ hook script không đọc được session log (README dòng 93); (iii) bridge là "compatibility adapter, not a power tool" (README dòng 105) — verified-retain gate cần full API thì phải dùng plugin native.

## 5. Cơ chế nạp MCP & Skill

### 5.1 MCP (`packages/mcp`)

- Service `ctx.mcpManager`; Config = `servers: z.dict(ServerEntrySchema).volatile()` — `packages/mcp/mcp-manager/src/index.ts:86`.
- Entry schema — `packages/mcp/mcp-manager/src/entry.ts:62-77`: `transport: 'stdio' | 'streamable-http'` (required), `command`, `args`, `env`, `cwd`, `url`, `headers`, `enabled` (default true), `startupTimeoutMs` (30_000), `toolLoading: 'eager' | 'on-demand'` (default eager). Client schema tương ứng — `packages/mcp/mcp-client/src/config.ts:53`, `:72`.
- Tool exposed dưới tên `mcp__<serverName>__<rawName>`, đăng ký qua `ctx.tools.register` — `packages/mcp/mcp-client/src/tools.ts:283`, `packages/mcp/mcp-client/src/status.ts:70`.
- Event duy nhất: `mcp-manager/status(name, status)` — `packages/mcp/mcp-manager/src/types.ts:49`, emit `index.ts:569`. (Không có event `mcp/*` khác.)
- Thêm server runtime: `ctx.mcpManager.register(name, entry)` (disposer thu hồi theo lifetime plugin) — `index.ts:185`; hoặc Cordis row `@deepseek-ai/dsh-mcp-manager/server` — `packages/mcp/mcp-manager/src/server-row.ts:6-13` (ví dụ YAML), `:61`.
- **Áp dụng cho Hindsight**: adapter ship `dist/mcp-server.js` (khai trong `plugin.json` → `mcpServers.hindsight`, env `HINDSIGHT_MCP_HARNESS=dcode`) ⇒ mount vào DSH được bằng row stdio `{command: node, args: [<path>\mcp-server.js]}`. Tuy nhiên đường native tốt hơn cho sandbox: `dsh.js` tự đăng ký `hindsight_*` tools qua `ctx.tools.register` không cần MCP layer (§4.2).

### 5.2 Skill (`packages/skill`)

- Service `ctx.skills` — `packages/skill/skill/src/index.ts:286` (Context augmentation), `:377` (`super(ctx, 'skills')`).
- Discovery roots — `packages/skill/skill-filesystem/src/index.ts:256`, `:263`: project `<root>/.dsh/skills` + `<root>/.agents/skills` (project root tìm bằng `.git`), user `~/.dsh/skills` + `~/.agents/skills` (`$DSH_HOME`/`$DSH_AGENTS_HOME` override — JSDoc dòng 54-57), bundled `DSH_BUNDLED_SKILL_DIR` (`:175-177`). Entry = thư mục có `SKILL.md` hoặc file `.md` phẳng — `discoverRoot` `:738-748`. **Không quét `.claude/skills`** trong codebase này.
- Injection: catalog `<available_skills>` qua `agent/pre-step` (durable user message) — `packages/skill/tool-skill/src/index.ts:222`; tool `skill` load full content — `:93`, `:174`; `renderSkillContent` — `packages/skill/skill/src/index.ts:173`.
- **Reflector Skill**: đặt `SKILL.md` vào `.agents/skills/` (project) hoặc `~/.agents/skills/` (user) là được nhận; user gọi `/name` hoặc model gọi tool `skill`.

### 5.3 Plugin ngoài-repo & composition

- Profile = thư mục `$DSH_HOME/profiles/<name>` chứa `package.json` (dependencies + `dsh.profile.bundles`) + `cordis.patch.yml` — `packages/boot/app-boot/src/profile.ts:5`, `:40`.
- `dsh plugin install` = chạy `pnpm` trong profile dir — `packages/boot/plugin-manager/src/operations.ts:386`; spec forms (registry/path/tarball/git) — `install-spec.ts:16-20`. Package phải declare `dsh.bundle` và được thêm vào `dsh.profile.bundles` — `operations.ts:106`, `:125`; không có bundle ⇒ install bị undo, code `not-bundle` (`plugin-manager/README.md:70`).
- Layer order: bundle patches → profile `cordis.patch.yml` → home patch → `--patch` overlays — `packages/boot/app-boot/src/profile-context.ts:76`; merge qua `applyPatches` — `vendor/include/src/patch.ts:105`; `PatchOptions {id?, insert?, name?, config?}` — `patch.ts:5-16`; insert semantics `:140-151`; replace-by-id `:154-170`.
- Row plugin tối thiểu (ví dụ thật): `packages/boot/hmr/tests/profile.spec.ts:137` (`- insert:` + id/name/disabled); row MCP đầy đủ `server-row.ts:7-12`.
- Function plugin form (named exports `name`/`inject`/`Config`/`apply`, không default export — [packages/AGENTS.md](../packages/AGENTS.md)): `packages/mcp/mcp-manager/src/server-row.ts:32`, `:53`, `:61`; example khác `packages/skill/skill-filesystem/src/index.ts:45-46`, `:134`.

### 5.4 Hai seam phụ trợ hữu ích

- **`ctx.commands`** — human command dispatch "without sending the command to the model" (`CommandDefinition.handler` JSDoc) — `packages/interaction/commands/src/index.ts:113`, `:277`, `:76-77`. → Ứng viên cho lệnh "/reflect now" của Reflector.
- **`ctx.sessionTelemetry`** — mirror 1-1 session events + 2 ops signals; LISTEN `session/created`, `session/disposed`, `session/event`, `session/flush`, `agent/error` — `packages/session/session-telemetry/src/coordinator.ts:93-116`; waterfall redaction `session-telemetry/record` — `index.ts:44`; sink contract `emit/flush/shutdown` — `index.ts:98-135`; deep-copy `structuredClone` + containment per-event — `coordinator.ts:184-192`. → **Nguồn lý tưởng cho Ephemeral Trace**: live event stream in-memory, sink non-blocking, có sẵn tầng redaction.

## 6. Điểm mù kiến trúc (patch core có bắt buộc không?)

1. **Không sửa được tool input ở pre-execute** — `PreToolDecision` loại bỏ input rewriting có chủ đích (`contracts.ts:387-388`); bridge CC cũng chỉ log+warn `updatedInput` (`hook-protocol/src/types.ts:131-136`; README dòng 178). ⇒ Circuit Breaker chỉ có thể **deny + steer**, không thể tự sửa arguments. Không cần patch core — đây là hành vi thiết kế.
2. **`transcript_path` luôn rỗng với hook script ngoài** — persistence seam không expose artifact path, session log zstd không đọc được từ tiến trình con (`hooks-claude-code/README.md` dòng 93, 182). ⇒ Reflector/trace KHÔNG nên xây bằng CC-style hook script; phải là plugin native trong process (đọc qua `sessionPersistence`/`session/event`/telemetry — adapter chính chủ làm đúng cách này, §4.2).
3. **Compaction: bridge mù nhưng native đủ quan sát** — 23/30 event CC không hỗ trợ gồm `PreCompact`/`PostCompact`/`SessionEnd` (README dòng 175), NHƯNG DSH phát session events durable `compaction/start|summary|end|prune` (§3.3) + `session/flush` awaited checkpoint (§3.4) ⇒ plugin native observe và phản ứng sau compaction đầy đủ (kèm `SessionStartSource: 'compact'` — `runtime-types.ts:161`). Không cần patch core.
4. **`agent/session-start` adapter subscribe không tồn tại trong fork** (§4.2) — version drift giữa adapter 0.9.1 và fork; nếu mount adapter phải chấp nhận seeding hook inert (preStep vẫn seed).
5. **Stop hook không có cap** (README dòng 181) — Reflector dạng Stop-hook qua bridge sẽ force-continue vô hạn nếu không tự limit đúng; native `agent/turn-stopping` listener + state riêng kiểm soát được ("Data decides" — `runtime-types.ts:415`).
6. **Mọi thứ model-visible phải logging** ([architecture.md](architecture.md) dòng 136) — recall injection phải đi qua `agent/pre-step`/`additionalContexts`/inbox (đều durable). Ephemeral JSONL trace của sandbox KHÔNG model-visible nên không vi phạm — nhưng không được phép âm thầm bơm nội dung từ trace vào request.
7. **Waterfall bắt buộc `next()`** — listener quên `next()` short-circuit chain ([AGENTS.md](../AGENTS.md) root; [cordis-primer](cordis-primer.md)) — rủi ro khi viết plugin mới; adapter chính chủ xử đúng (`await next()` trước khi quyết định — §4.2).
8. **Không phát hiện điểm mù nào BUỘC phải patch core** cho 4 mảnh của Pha 2: trace (telemetry/`session/event`), circuit breaker (`tools/pre-execute` deny + guard), verification gate (`tools/post-execute` block/replace/context), retain gate (plugin state + `agent/turn-stopping`/`agent/disposed`/`session/flush` + Hindsight API HTTP trực tiếp tới `:9077`). Chi tiết thiết kế — Pha 2.

## 7. Kết luận Pha 1

- **Đủ seam native, không cần đụng core**: cả 5 hạng mục audit tìm thấy extension-point tương ứng với quyền block/transform/inject đầy đủ tại `tools/pre-execute`, `tools/post-execute`, `agent/pre-step`, `agent/turn-stopping`, `agent/disposed`, `compaction/*`, `session/event`/telemetry. Guardrails "không đụng core nếu Plugin/Hook đã đủ" THỎA mãn.
- **Xung đột chính chủ xác nhận có thật**: adapter tự động retain transcript chưa kiểm chứng (mỗi prompt + mỗi turn-stop trên DSH; mỗi N turns + idle trên OpenCode) vào bank `coding-agent::Axioren` — sandbox phải dùng bank riêng + không mount adapter chính chủ (lever có citation §4.4).
- **Citation discipline**: mọi khẳng định trong tài liệu này trỏ `file:line` đã đọc trực tiếp phiên này (repo `rust` @ 17/12/2026; bundle adapter 0.9.1 tại `~\.hindsight\coding-agents`). Các citation từ subagent điều tra đã được spot-check trực tiếp tại các điểm trọng yếu (`events.ts`, `contracts.ts:355-434`, `agent.ts:180-191/570-594`, `runtime-types.ts:100-209/350-434`, `compaction/src/types.ts:14-88`, `system-prompt/src/index.ts:545-574`, `hooks-claude-code/src/index.ts`).
