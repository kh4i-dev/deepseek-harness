# K1 — Bản đồ vòng đời step trong agent-loop core (subagent explore, 2026-12-09)

> Nguồn: subagent explore đọc nguyên vẹn 10 file + đối chiếu phụ trợ. Đường dẫn ngắn:
> `agent.ts` = `packages/core/agent-loop/src/agent.ts`, `index.ts` = `packages/core/agent-loop/src/index.ts`.

## 1. VÒNG ĐỜI STEP

**Máy pha** (`agent.ts:51-59`): `idle {lastTurn}` | `maintenance {abort, lastTurn, wakeRequested}` | `running {abort, turn, step, wakeRequested}`. State nằm trong instance `ReactLoopAgent.phase` (`agent.ts:113`), commit qua `setPhase` phát `agent/status` khi flip idle⇄running (`agent.ts:158-165`; `runtime-types.ts:136`). Chỉ có 2 trạng thái quan sát được — disposal không phải status thứ ba (`runtime-types.ts:129-135`).

**Sở hữu state:** loop sở hữu phase + claim; Session log sở hữu mọi fact durable; projections (`modelSelection`, `inbox`) là state tái dựng từ log, reader được factory inject vào constructor (`agent.ts:139, 147-148`; `index.ts:568-571`).

Vòng đầy đủ (turn N, step S):

| Giai đoạn | Event phát ra | Điều kiện vào/ra | Bằng chứng |
|---|---|---|---|
| **Wake** | `agent/status` running (live) | idle + có waking input; latch `wakeRequested` nếu đang maintenance/aborted (trừ disposed) | `agent.ts:231-253`; latch `agent.ts:237-240` |
| **Kick** | — | `while (await this.turn())`; catch nuốt lỗi đã report; finally → idle + replay latch | `agent.ts:270-283` |
| **Turn open** | durable `turn/start {turn}` | phase.running; signal chưa abort | `agent.ts:314-327` |
| **Pre-step** | waterfall `agent/pre-step` (live, `agent.ts:297-307`) | claim inbox → `model.current()` (throw nếu undefined, `agent.ts:290-293`) → `ToolStep.capture` (`agent.ts:294`) → `systemPrompt.assemble` kèm `modelSelection`+`toolStep` (`agent.ts:295`) → waterfall quyết định reject/enter | `agent.ts:285-311` |
| **Reject** | `turn/end {reason: blocked}` | listener trả `{kind:'reject'}`; claimed messages được `returnClaims()` tại catch/finally | `agent.ts:335-338, 399` |
| **Enter + admit** | durable `step/start {turn,step}` → `system/message` (rebuild) → `user/message` (batch + runtime-context, mỗi context 1 lần) → `request/header` → `request/context` | chỉ attempt đầu tiên admit user messages; retry chỉ ghi systemUpdates mà compaction yêu cầu | `agent.ts:347, 441-459`; header `agent.ts:656-672`; context `agent.ts:690-704` |
| **Stream** | live `agent/assistant-stream` frame start/chunk/end | `preparedCall.stream(request) ?? ctx.llm.stream(request)`; mỗi chunk `live.push` | `agent.ts:461-478`; `assistant-stream.ts:50-72` |
| **Settle** | durable `assistant/message` (kèm usage + stream) hoặc `assistant/attempt` (lỗi/abort) | finish `error/aborted` → waterfall `agent/request-error` trước khi throw/retry | `agent.ts:480-545, 547-564` |
| **Tool-call** | durable `tool/call` / `tool/result` (mỗi call) | message có tool-call block; `maxParallelToolCalls` đọc từ config | `agent.ts:567-578`; `batch.ts:243-266` |
| **Step end** | durable `step/end {turn,step}` | luôn chạy trong `finally` (kể cả lỗi) | `agent.ts:372-375` |
| **Turn stop check** | serial `agent/turn-stopping` (live) | chỉ khi `turnEnds != null && inbox.nextStep` rỗng; listener steer → loop re-read inbox, chạy thêm step | `agent.ts:377-382`; `runtime-types.ts:401-418` |
| **Turn close** | durable `turn/end {turn, reason}` | reason ∈ `completed/aborted/blocked/error/max-tokens` live; `interrupted/forked` chỉ do resume/fork ghi | `agent.ts:407-413`; union `session/src/types.ts:221-250` |
| **Next turn** | — | `inbox.hasPending` → AbortController mới, `step=0`, return true (turn mới; next-step của turn trước được claim tại preStep đầu turn) | `agent.ts:414-419`; `inbox.ts:201-207` |

Chi tiết vòng attempt trong `step()` (`agent.ts:422-591`): `while(true)` với cờ `firstAttempt` (`agent.ts:429-430`); mỗi attempt gọi `prepareRequest` (`agent.ts:431`) → `refreshContext` + re-project runtime context (`agent.ts:432-436`) → build request → stream → settle. Retry (`agent/request-error` trả `{kind:'retry'}`) quay lại đầu vòng, **không admit lại** user messages, selection/toolStep/prompt giữ nguyên từ preStep. `max-tokens` sticky cho outcome turn (`agent.ts:354-359`); tool-call không có → `completed` (`agent.ts:568`); `result.concluded` (tool `concludeTurn()`) → `completed` nhưng additionalContexts vẫn splice vào next-step và turn chỉ đóng khi inbox rỗng (`agent.ts:575-578, 377-381`; `runtime-types.ts:409-411`).

## 2. FREEZE RULE

**Điểm freeze:** toàn bộ trong `buildRequest`, chạy **sau khi admitted** các message, ngay trước dispatch (`agent.ts:460`, 637-725):

1. `deepFreeze(header)` — header canonical shallow-frozen cục bộ; Session.append đã log snapshot detached (`agent.ts:707-708`; test `request-freeze.spec.ts:210-212` chứng minh `session.requestHeader().tools !== requests[0].tools`).
2. Mỗi message từ `session.deriveMessages()`: nếu chưa có trong `frozenMessages` (WeakSet, `agent.ts:132`) → `deepFreeze(message)` + add; rồi `Object.freeze(boundaryMessages)` (`agent.ts:709-715`). Freeze **một lần theo identity** — identity được tái sử dụng giữa các attempt/request (`request-freeze.spec.ts:114-115`); identity bị replace (compaction) được freeze lại như identity mới (`request-freeze.spec.ts:126-132`); loop instance mới freeze lại từ đầu (`request-freeze.spec.ts:133-143` — WeakSet không retain). Freeze traversal thất bại được retry ở turn sau (`request-freeze.spec.ts:146-170`).
3. `markAgentLoopRequest(Object.freeze({...header.config, messages, toolHistory, tools, sessionId, signal}))` (`agent.ts:716-723`; marker WeakSet process-local `call-config.ts:12, 83-86`).

**Ngoại lệ sống sót:** `request.signal` cố ý không freeze — quan sát cancel sau dispatch (`agent.ts:722`; `request-freeze.spec.ts:215-240`).

**Được phép đổi giữa các attempt/step:**
- **Trong step (retry):** KHÔNG gì đổi — selection, toolStep declarations, prompt assembly, batch user messages đều capture ở preStep và giữ nguyên. Bằng chứng test: retry 503 giữ cùng model 'first', cùng tools, cùng system prompt, admission đúng 1 lần (`tool-updates.spec.ts:165-195`); thay đổi giữa lúc retry (select model mới, set tool) chỉ hiệu lực **step kế tiếp** (`tool-updates.spec.ts:177-183`).
- **Giữa các step:** `agent.model.select()` ghi durable `model/selection` (`model-selection.ts:113-116`); selection mới được `preStep.current()` đọc ở step sau (`agent.ts:290`). Tool registry thay đổi → `ToolStep.capture` mới mỗi proposed step, kể cả step bị reject (`agent.ts:294`; `tool-updates.spec.ts:197-225`).
- **Controls (temperature/maxTokens/stop):** waterfall `agent/request` được thay controls, nhưng bị cấm đổi `provider`/`model`/`reasoningEffort` — guard cứng 2 error throw (`agent.ts:616-621`). Event đã deprecated, không thêm listener mới (`runtime-types.ts:363-366`).

**Cơ chế ngăn đổi:** (a) capture-at-preStep (`selection` readonly trong `PreparedStep`, `agent.ts:63-73`); (b) guard so sánh proposedConfig vs selection sau waterfall (`agent.ts:616-621`); (c) `deepFreeze` tại dispatch; (d) header equality `headerEquals` quyết định log `change` vs `series` thay vì cho drift âm thầm (`agent.ts:664-672`; `call-config.ts:5`); (e) adapter-defaulted controls bị strip khỏi proposal để re-resolve mỗi lần (`requestProposal`, `agent.ts:76-82`).

## 3. RECOVERY BOUNDARY

Loop sở hữu toàn bộ xử lý; listener chỉ quan sát (`agent/error` là emit, `runtime-types.ts:419-430`). `throwError` phát `agent/error {turn, step, error}` rồi rethrow (`agent.ts:263-268`); `kick()` chứa error đã report tại biên driver (`agent.ts:273-274`).

1. **Stream throw trước khi start** (`started=false`): rethrow trực tiếp, không settlement nào (`agent.ts:480-481`) → turn catch → `turn/end {error|aborted}` + `returnClaims()`.
2. **Stream throw sau khi start:** settle durable — nếu aborted và có partial blocks → `assistant/message` với `interrupted: true` + `interruptedBlocks()`; nếu không → `assistant/attempt` (`agent.ts:482-512`). Settlement cũng fail → `AggregateError` giữ cả hai (`agent.ts:513-519`). Rồi rethrow.
3. **Stream kết thúc với finish `error|aborted`:** append `assistant/attempt` (`agent.ts:524-528`) → waterfall `agent/request-error` — listener trả `{kind:'retry'}` (loop tự retry: `continue` `agent.ts:544`) hoặc `undefined` → `throw LlmError.fromFailure` (`agent.ts:541-543`). Ai xử lý: **loop quyết định**, listener chỉ đề xuất; `retryPolicy` của adapter được đưa vào payload (`agent.ts:535`).
4. **Tool error per-call:** không ném — pipeline materialize error result (kể cả ABORTED/ABORTED_BEFORE_DISPATCH, `pipeline.ts:844-870`) và batch ghi `tool/result` error cho call bị skip (`batch.ts:271-280`). Turn vẫn tiếp tục.
5. **Scheduler/batch failure:** batch ném `ToolBatchExecutionError` sau khi drain + giữ partial results (`batch.ts:93-95, 219-223`); loop splice `partial.additionalContexts` vào next-step rồi rethrow `cause` (`agent.ts:579-585`).
6. **Step failure (mọi error thoát `step()`):** `ToolCallRecovery` — listener `session/event` quan sát mọi event trong step để track pending tool calls (`agent.ts:349-352`; `repair.ts:105-149`); tại turn catch, flush `recovery.results()` thành `tool/result` tổng hợp có `sourceEventSeqs` (`agent.ts:361-367`), tự thân fail → `AggregateError` (`agent.ts:368-370`). Xong mới rethrow vào catch turn.
7. **Turn catch (`agent.ts:384-405`):** `abortedCancelCause` phân biệt cancel (`agent.ts:92-107`) → reason `aborted {reason: cause}`; lỗi thường → `error {LlmError.failure | errorChain→UNKNOWN}` (`agent.ts:389-396`). `inbox.returnClaims()` trả claim về đầu next-turn (trừ khi `clear()` đã discard, `inbox.ts:164-166`); return fail → `throwError`. Có cause → rethrow để kick nuốt; không → throwError (phát `agent/error`).
8. **Cancel:** `cancel()` clear inbox (trừ `keepInbox`) rồi abort phase signal (`agent.ts:188-198`). Abort check rải rác qua `signal.throwIfAborted()` (`agent.ts:296, 308, 320, 332, 346, 376, 426, 437, 472, 476, 479, 540`). Signal trong request còn sống sau freeze (mục 2).
9. **Crash recovery (resume):** `interruptedTurnClosers` sinh synthetic `tool/result` (TOOL_OUTCOME_UNKNOWN/TOOL_NOT_STARTED) + `step/end` + `turn/end {interrupted}` qua cùng handle (`index.ts:804-812`; `repair.ts:53-98, 209-211`); claim interrupt thành `claim.interrupted`, restore ở attach sau qua `restoreInterrupted()` (`inbox.ts:108-112, 169-171`; gọi tại `index.ts:631`). **Lưu ý:** `turn/end {interrupted}` do resume ghi, loop live không bao giờ emit (`session/src/types.ts:236-242`).

## 4. TOOL-CALL LIFECYCLE

- **Capture:** `ToolStep.capture(ctx.tools, agent)` tại preStep — chốt declarations **trước** assembly; batch + program call của step chỉ chạy đúng entries đã declare; tool rút đăng ký giữa chừng → call chưa start fail `UNKNOWN_TOOL` (`agent.ts:294`; `step.ts:15-46`; test `tool-updates.spec.ts:140-163, 244-273`).
- **maxParallelToolCalls:** config Volatile của plugin (`index.ts:256, 294`), default `DEFAULT_MAX_PARALLEL_TOOL_CALLS = 10` (`batch.ts:24`; re-export `constants.ts:6`, `index.ts:201`). Loop đọc per-step (`agent.ts:569`) và truyền vào `tools.execute` (`agent.ts:571-574`); batch ném RangeError nếu override không phải positive integer (`batch.ts:56-58`).
- **Scheduler** (`batch.ts:54-96, 117-234`): calls được phân loại `executionMode` — fail-closed, chỉ exact `true` từ `isConcurrencySafe` mới là parallel (`pipeline.ts:169-179`). Exclusive = barrier; parallel = rolling pool giới hạn `maxParallelToolCalls`; call sau được **reclassify trước khi start** để registry thay đổi tạo barrier mới (`batch.ts:186-201`). Chỉ dispatch overlap; prepare/post-execute/commit tuần tự theo model order (`commitReady`, `batch.ts:139-150`).
- **Persistence:** `tool/call` append khi call **start** (giữ seq để result cite, `batch.ts:154-157, 243-250`); `tool/result` append khi **commit** với `surfaceOp: 'append'` + `sourceEventSeqs: [callSeq]` (`batch.ts:252-266`). Abort: started calls drain + commit; chưa start nhận synthetic error result theo model order (`batch.ts:225-229`).
- **concludesTurn:** tool body gọi `exec.concludeTurn()` (`pipeline.ts:220-222`) → flag trên result (`pipeline.ts:647-653`) → batch `concluded` → `step()` trả `completed` (`agent.ts:578`) — nhưng additionalContexts cùng step vẫn vào next-step và turn đóng chỉ khi inbox rỗng (`agent.ts:377-381`).
- **additionalContexts:** từ `tools/post-execute`/deferContext (`pipeline.ts:571-613`) → loop splice FIFO vào cuối next-step (`agent.ts:575-577`); batch lỗi → partial contexts vẫn được splice (`agent.ts:581-583`).
- **Mọi result materialize:** snapshot JSON lossless + `deepFreeze` trước `tools/result` emit; `Object.freeze(exec)` trước observer (`pipeline.ts:463-508`).

## 5. PROVIDER COUPLING

**Kết luận: 0 điểm chạm provider-specific ngoài `{provider: string, model: string}` opaque + shape của `LlmCallConfig`.** Toàn bộ occurrence trong `agent-loop/src` (grep 25 hits):

| Vị trí | Nội dung | Loại |
|---|---|---|
| `agent.ts:76-82` | `adapterDefaults.reasoningEffort/maxTokens` — 2 boolean flag của `LlmCallConfigAdapterDefaults` (`call-config.ts:53-56`) | shape-dependent, không provider-name |
| `agent.ts:292` | error message "no provider/model" | string opaque |
| `agent.ts:492, 533, 550` | `provider: request.provider` trong `source` của assistant message / payload request-error | string opaque |
| `agent.ts:609` | destructure-and-drop `provider/model/reasoningEffort` khỏi persisted header | string opaque |
| `agent.ts:616-621` | equality guard route | string opaque |
| `agent.ts:624-631` | `ctx.llm.prepareCall()` + catch `LlmError` code `'NO_ADAPTER'` | **seam duy nhất chạm llm service** |
| `agent.ts:647-651, 690-704` | `canonicalHeader` kèm `adapterDefaults`; `RequestContext {provider, model, contextWindow, systemPromptUpdate}` | shape-dependent |
| `index.ts:298-299` | config schema `provider/model` string | opaque |
| `index.ts:335-336` | systemPrompt variable fallback `options.provider/model` | opaque |
| `index.ts:371-382` | `applyConfiguredRoute` — dựng `ModelSelection` từ config | opaque |
| `assistant-stream.ts:127` | doc comment "adapter-reported usage" | không code |

Không có branch theo tên provider, không import adapter cụ thể, không kiểm tra capability. Phụ thuộc cấu trúc cần lưu ý khi refactor: (a) `LlmCallControls` = `reasoningEffort/temperature/maxTokens/stop` (`call-config.ts:15-20`); (b) `PreparedLlmCall` contract — `stream/retryPolicy/adapterDefaults/context/systemPromptUpdate/config` (`agent.ts:471, 535, 626, 649, 690-691`); (c) `LlmError` codes (`NO_ADAPTER`, `fromFailure`). Failover là plugin ngoài loop, mount trên `agent/request-error` (`llm-failover/src/index.ts:1-10`).

## 6. STEERING

- **Router đầu vào:** `followup` → `next-turn` + wakeup; `steer` → `next-step` + wakeup; `inject` → `next-step` không wakeup (`agent.ts:176-186`). `send()` phân loại `wakingAfterAbort` **trước** khi splice để cancel reentrant không reclassify → force `next-turn` (`agent.ts:167-174`).
- **Lưu trữ durable:** mọi mutation đi qua `mutate()` → `session.append('agent/inbox/spliced', splice)` (`inbox.ts:301-309`); projection fold: splice chuẩn hóa + guard duplicate id cross-queue (`inbox.ts:46-59, 61-86`); `step/start` clear `claim.pending` (settle claim, `inbox.ts:105-107`); `turn/end` chưa settle → pending thành `interrupted` nếu reason interrupted (`inbox.ts:108-112`); fork seed xoá claim (`inbox.ts:113-118`).
- **Claim:** `claim(target, turn)` lấy **toàn bộ** next-step + (target `next-turn`) đúng 1 message đầu next-turn; phát `agent/inbox/claimed` mỗi message (`inbox.ts:201-207`).
- **Splice giữa turn:** steer khi đang chạy step N → nằm chờ trong queue `next-step`; sau step, loop check `inbox.nextStep.length` (`agent.ts:377-381`) — còn hàng → **bỏ qua** `agent/turn-stopping` và tiếp tục step mới với `target='next-step'`; listener trong `turn-stopping` gọi `agent.steer()` cũng đạt hiệu lực tương tự vì loop re-read inbox sau serial dispatch (`agent.ts:378-381`; `runtime-types.ts:404-411`).
- **Queued message vào turn mới:** khi turn kết thúc và `hasPending`, driver tự tiếp: turn mới claim `next-turn` (1 message) + bất kỳ next-step còn tồn (`inbox.ts:203-204`). Nếu chỉ có next-turn items → mỗi item thành turn riêng (claim từng cái một).
- **Reject:** claim bị trả về **đầu next-turn** theo thứ tự, skip id đã có trong queue (`agent.ts:399`; `inbox.ts:174-180`); steering của step bị reject được giữ pending tới wake sau (`runtime-types.ts:258-260`).
- **Clear:** `clear()` set `claimDiscarded`, xoá next-step trước next-turn (`inbox.ts:189-193`); `cancel({keepInbox:true})` giữ nguyên.
- **Race note:** splice observer có thể cancel reentrant — `send` đã chụp classification trước (`agent.ts:169-171`); driver live tự claim queue, latch cũ thành stale nhờ AbortController mới mỗi turn (`agent.ts:415-417`).

## 7. ĐIỂM MỞ RỘNG vs NGUY HIỂM khi refactor

**An toàn (seam chính thức):**
- Waterfalls có JSDoc @mode rõ ràng: `agent/pre-step` (reject/rewrite, `runtime-types.ts:339-351`), `agent/request` (deprecated, `runtime-types.ts:352-374`), `agent/request-error` (`runtime-types.ts:375-390`), serial `agent/turn-stopping` (`runtime-types.ts:401-418`); tools waterfall `tools/pre-execute/execute/post-execute` (`pipeline.ts:261-304, 375-405, 576-613`).
- Config seams: `maxParallelToolCalls` Volatile hot-reload (`index.ts:294`); `AgentOptions.maxTokens`; `agent.model.select()`; `ctx.systemPrompt.variable/section` (`index.ts:335-336`).
- Projection definitions có `stateVersion` cho migration (`inbox.ts:128`, `model-selection.ts:75`).
- Scope per-agent: mọi contribution qua `agent.scope`/`agent.ctx`, unwind sạch khi dispose (`agent.ts:117, 145-146`; `index.ts:581-595`).
- Failover/retry là plugin trên `agent/request-error`, không sửa loop (`llm-failover/src/index.ts:104-114`).

**NGUY HIỂM (state in-proc, thứ tự):**
1. **`frozenMessages` WeakSet** (`agent.ts:132`): freeze-once theo process identity; instance mới freeze lại (`request-freeze.spec.ts:133-143`). Refactor đổi nơi gọi `deriveMessages`/freeze phải giữ WeakMap-keyability của message object.
2. **`markAgentLoopRequest` WeakSet** (`call-config.ts:12`): identity của chính object request; `isAgentLoopRequest` được dùng làm gate tại `llm/stream` waterfall (`request-freeze.spec.ts:93-98`) — rebuild request object ở chỗ khác là mất marker.
3. **Instance-state vòng header:** `requestHeaderLogged` (`agent.ts:124`) quyết định header đầu tiên là `initial`/`resume`; `requestSurfaceGeneration` (`agent.ts:126, 654`) quyết định `startsSeries`. Không đọc lại từ log — failover giữa instance là rebuild state này.
4. **`assistantStreamRevision`/`assistantAttemptCounter`** (`agent.ts:129-130`): attemptId = `sessionId:counter` process-local (`assistant-stream.ts:46`), revision monotone per attached lifecycle (`runtime-types.ts:159-160`).
5. **Thứ tự đăng ký:** projection `modelSelection` + `inbox` phải register **trước** `setFactory` (`index.ts:332-334`; test `model.spec.ts:29-49` chặn Publish-trước-register); `installModelSelection` cần `{prepend: true}` để notice chèn trước listener khác (`model-selection.ts:160-181`); listener dispose effect bằng HMR-safety test (`packages/AGENTS.md`).
6. **Invariant pha đồng bộ:** `setPhase` trước `wakeDriver`; latch `wakeRequested` phụ thuộc lý do abort (`agent.ts:231-253`); `whenIdle()` do-while bắt race promise swap (`agent.ts:255-260`).
7. **Waterfall `agent/request` chạy TRƯỚC admission** (`agent.ts:431` trước `agent.ts:441-459`): listener thấy header chưa log — đổi `reasoningEffort` tại đây bị guard chặn (`agent.ts:619-621`), nhưng controls khác là pre-admission.

## 8. HARDCODED ASSUMPTIONS CẢN TRỞ

1. **Multi-provider failover mid-turn:** route bị freeze tại preStep (`agent.ts:290, 616-621`); `agent/request` cấm đổi route; failover chỉ có thể **kết thúc step lỗi + ghi selection mới**, hiệu lực step kế tiếp (`llm-failover/src/index.ts:2-7, 104-114`). Không có cơ chế đổi adapter giữa các attempt trong cùng step — retry giữ nguyên route (theo thiết kế, `tool-updates.spec.ts:189`). Refactor muốn mid-turn failover phải nới lỏng guard `prepareRequest` hoặc biến attempt thành step-less.
2. **Editor/planner model split:** loop chỉ có **một** `ModelSelection` cho mọi request của agent (`model-selection.ts:106-111`); prompt variable `provider`/`model` phản chiếu selection duy nhất (`index.ts:335-336`); model-switch notice là listener mô phỏng "một route tại một thời điểm" (`model-selection.ts:134-181`). Không có khái niệm per-role model; tác vụ phụ (compaction, summarization) chạy ngoài loop qua `runMaintenance` + `ctx.llm` riêng (`agent.ts:200-221`).
3. **Checkpoint-per-step:** các biên durable là `step/start`/`step/end` nhưng **resume luôn replay toàn bộ log** (`index.ts:772-843`), không có checkpoint snapshot; interrupted tail được vá bằng synthetic closers (`repair.ts:53-98`). Cản trở cụ thể: `requestHeaderLogged` là instance-state (`agent.ts:124`) — instance resume mới không biết header đầu đã log mà phải infer từ `session.requestHeader()`; claim của inbox settle bằng fold `step/start` (`inbox.ts:105-107`) nên checkpoint giữa step sẽ lệch claim-state; attemptId/revision process-local (mục 7.4).
4. **Khác:** một agent = một active turn duy nhất (máy pha 3 trạng thái, `agent.ts:51-59`); `step` reset về 0 mỗi turn (`agent.ts:418`); `max-tokens` sticky toàn turn (`agent.ts:354-359`); `maxParallelToolCalls` đọc per-step nhưng giữ constant trong step; một session một writer (`handle.open(id,'write')` loại trừ concurrent resume, `index.ts:796-803`); `session.surface.contentGeneration` làm chỉ báo compaction cho `startsSeries` — giả định một writer duy nhất thay đổi surface (`agent.ts:126, 646, 653-654, 688`).
