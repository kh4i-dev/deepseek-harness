# 02 — Fork Blueprint: Verified Inner Loop + Hindsight Sandbox

Trạng thái: **THIẾT KẾ chờ duyệt** (approval gate). Không code Pha 3 cho đến khi user xác nhận. Mọi seam đã audit + cite trong [01-seam-audit.md](01-seam-audit.md); tài liệu này chỉ thiết kế, citation kế thừa từ đó (ký hiệu §số-mục của bản audit).

## 0. Phân vai kiến trúc (theo yêu cầu nhiệm vụ)

1. **Hindsight (Shared Memory Core)** — daemon `http://127.0.0.1:9077`. contracts REST bank-scoped đã identify trực tiếp từ bundle adapter 0.9.1: `bankUrl(suffix) = {apiUrl}/v1/default/banks/{encodeURIComponent(bank)}{suffix}`; retain = `POST …/memories` body `{items:[…], async:true, operation_id?}`; recall = `POST …/memories/recall` body `{…recallOptions, query}` (query áp sau spread — config không thay được câu hỏi); reflect = `POST …/reflect`. KHÔNG tự code lại RAG/memory DB.
2. **Bản Fork / Plugin Adapter (Deterministic Inner Loop)** — một Cordis function plugin mới `verified-hindsight-loop`: Ephemeral Trace + Circuit Breaker + Verification Gate + Verified Retain Gate + Recall Injector. Toàn bộ đi qua seam native (`tools/pre-execute`, `tools/post-execute`, `agent/pre-step`, `agent/created`, `agent/turn-stopping`, `session/flush`) — **zero sửa core** (audit §6.8).
3. **Outer Loop (Reflector Skill)** — `SKILL.md` trong `.agents/skills/verified-reflector/`: kết hợp trace cục bộ + `recall`/`reflect` của Hindsight, phân loại bài học vào tầng sửa (Rule/Skill vs Hard Hook vs Tool Wrapper), chỉ xuất đề xuất dạng `git diff`/patch cho người duyệt tay.

Single-agent: không có thành phần subagent/swarm nào trong blueprint này.

## 1. Ephemeral Session Trace (JSONL cục bộ, không DB)

- **Nơi ở**: `<traceDir>/<sessionId>.jsonl`; config default `.dsh/verified-loop/traces/` (project-local, thêm `.gitignore` ở Pha 3). Ephemeral: rotation theo session, purge sau `traceRetentionDays` (default 7) lúc `session/disposed` + boot.
- **Schema record**: `{ts, sessionId, turn, step, callId, toolName, targetFiles[], argsHash, isError, errorCode?, errorSignature?, checkStatus: PENDING|PASS|FAIL, verifyCommand?, filesVerified[]}`.
- **Nguồn dữ liệu**: listener `tools/pre-execute` (mở record: `exec.name`, parse `exec.arguments` → `targetFiles` theo map config `toolName→field`, `argsHash` = sha256 12 ký tự đầu) + `tools/post-execute` (đóng record: `result.isError`, `result.error{name,code,reason}`, kết quả verify). Cả hai seam đã audit §2.1, §2.5.
- **`errorSignature`**: chuẩn hóa tất định = `${error.name}:${error.code}:<dòng đầu feedback đã bỏ số/hex/timestamp>` → sha256 10 ký tự đầu. Yêu cầu: ổn định giữa các lần retry cùng loại lỗi (Test 1 phụ thuộc); unit test riêng cho normalization.
- **Không model-visible** ⇒ không cần session event (tuân thủ "model-visible ⟺ logged", audit §3.2). Trace chỉ lưu trên đĩa, không bao giờ tự bơm vào request.

## 2. Circuit Breaker (gate ở `tools/pre-execute`)

- **Trigger A** (yêu cầu nhiệm vụ): ≥3 lần FAIL liên tiếp cùng `errorSignature` (quét trace của session) ⇒ chặn lần gọi kế tiếp cùng tool (hoặc cùng signature family — config `breakerScope: tool|signature`).
- **Trigger B**: ≥3 lần ghi liên tiếp vào cùng một `targetFile` không xen kẽ verification PASS (counter theo file, xoá khi PASS).
- **Hành động**: trả `{kind:'deny', reason, info:{name:'VerifiedLoopBreaker', code:'REPEAT_FAILURE', reason}}` — type `PreToolDecision` đã audit §2.2; deny materialize reason + error identity lên `tool/result` để model đọc được.
- **Mẫu reason ép chẩn đoán root-cause**: "CircuitBreaker: tool `<t>` đã fail 3 lần liên tiếp với signature `<sig>` (files: `<f>`). DỪNG sửa mù. Bắt buộc: (1) phát biểu lại giả thuyết root-cause; (2) recall kiến thức theo signature + module (dùng hindsight tool nếu có, không thì `/verified-reflector`); (3) đề xuất chiến lược sửa KHÁC các lần trước trước khi chạm lại các file này."
- **State**: in-memory theo session + persist vào trace dir (sống qua HMR reload); reset khi: verification PASS cho file liên quan (Trigger B), session mới, hoặc lệnh `/verify-loop reset`.
- **Vì sao listener chứ không phải ToolGuard**: guard là owner-policy "không thể bị reorder" (audit §2.3); breaker là advisory loop-policy ⇒ waterfall đủ và mang reason giàu hơn. Có thể đăng ký guard mirror nếu sau này cần tính bất biến.
- **Waterfall discipline**: lần gọi KHÔNG trigger phải `await next()` delegate; chỉ short-circuit bằng `deny` khi trigger cháy (repo rule: [AGENTS.md](../AGENTS.md) root).

## 3. Deterministic Verification Gate (gate ở `tools/post-execute`)

- **Trigger**: `exec.name` khớp config `verifyTools` (mặc định pattern tool ghi file: `*edit*`, `*write*`, `*patch*` — cấu hình theo harness).
- **Action**: chạy `verifyCommand` (config, template `{files}`/`{package}`) subprocess, cwd = package gần nhất hoặc repo root, timeout `verifyTimeoutMs` (default 120s), cap output.
- **FAIL** ⇒ `{kind:'block', feedback:[<log đã cắt gọt>], info:{name:'VerificationGate', code:'CHECK_FAILED'}}` + trace `checkStatus=FAIL` + tăng counter signature.
  - **Log pruning** (chống phình context): chỉ giữ dòng khớp mẫu `file:line` + error summary + tối đa N error đầu (config `maxFeedbackChars` default 4000); bỏ stack trace, `node_modules`, mã màu. Feedback block là thứ model đọc được — đủ hành động, không rác.
- **PASS** ⇒ accept + `checkStatus=PASS` + xoá counter file + **đánh dấu signature đủ điều kiện promotion** (nối vào §4).
- **Chi phí**: config `verifyMode: off|on-edit` (sandbox default `on-edit`; production mặc định `off`). Mỗi call ghi chạy verify đồng bộ; debounce nhiều edit trong cùng step ngoài phạm vi v1 (ghi vào limitations).
- Misconfiguration fails loud: command/timeout không hợp lệ ⇒ throw lúc load (repo convention).

## 4. Verified Retain Gate (cầu nối sang Hindsight)

- **Điều kiện kích hoạt (verified-only — guardrail số 1)**: chỉ khi trace ghi `FAIL(sig S)` → edit → verify PASS cùng file/module trong cùng session; state machine `sigState {sig, failCount, lastFailFiles, pendingPromotion}` fire. Log FAIL thô hoặc suy đoán chưa kiểm chứng KHÔNG BAO GIỜ được retain (Test 1 assert = 0 lần `POST /memories`).
- **Cấu trúc bản ghi** (theo yêu cầu nhiệm vụ): `{module, errorSignature, rootCauseSignal, verifiedFixDiffSummary, verificationCommand, verified: true}` + metadata `{sessionId, ts, files[]}`.
  - `rootCauseSignal`: v1 tất định — signature + files + verify command + dòng diff đầu tiên; KHÔNG tóm tắt bằng LLM tại thời điểm retain (việc tóm tắt là của Reflector, offline).
  - `verifiedFixDiffSummary`: `git diff --stat` + danh sách file thay đổi tại thời điểm promotion (subprocess read-only).
- **Scrubber (bắt buộc trước khi đóng gói — guardrail số 2)**, chạy đệ quy trên MỌI string field:
  - Regex: `sk-[A-Za-z0-9_\-]{8,}`, `ghp_[A-Za-z0-9]{20,}`, `AKIA[0-9A-Z]{16}`, `xox[baprs]-[A-Za-z0-9\-]+`, `Bearer\s+[A-Za-z0-9._\-]{16,}`, `(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+`, và mọi giá trị đọc được từ `.env`/`.env.*` (đối chiếu theo value).
  - Entropy: Shannon ≥ 4.0 bits/ký tự và độ dài ≥ 20 ⇒ `[REDACTED:high-entropy]`.
  - Định dạng thay thế `[REDACTED:<type>]` giữ cấu trúc để audit. Test 2 assert chuỗi `sk-test-fake-1234567890` không xuất hiện ở bất kỳ field nào của payload rời máy.
- **Transport**: client tối thiểu TỰ viết (không tái sử dụng core adapter chính chủ — policy verified-only cần toàn quyền kiểm soát pipeline): `POST http://127.0.0.1:9077/v1/default/banks/coding-agent%3A%3Asandbox-test/memories`, body `{items:[{content, metadata, tags:[…]}], async:true}` (hình route+body đã identify từ bundle — §0); pattern `req()` của adapter: retry loop, timeout 15s, tolerate 404. **Bank explicit `coding-agent::sandbox-test` trong mọi URL** — cô lập by-construction, không phụ thuộc `deriveBankId`/`optInPaths` của plugin chính chủ (audit §4.4).
- **Chính sách recall tinh gọn (guardrail chống loãng prompt)**: `POST …/memories/recall` body `{query, limit: recallLimit (default 3), tags}` — `query` = ngữ cảnh module/file hiện hành (từ claimed messages + cwd), lọc theo module tag; config `recallLimit`, `recallMaxChars`, `recallTags`.
- **Điểm tiêm**: listener `agent/pre-step` (cùng hình adapter chính chủ: `await next()` → nếu `enter` thì append user message) — với source kind riêng `verified-loop-recall` (declaration-merge `MessageSourceMap` — audit §3.1) ⇒ durable + logged, tôn trọng §3.2. Dedup: bỏ qua nếu trùng text injection lần trước.
- **Re-inject sau compaction**: listener `agent/created` (payload có `source: SessionStartSource` — `startup|resume|clear|compact`; audit §3.3) ⇒ lên lịch inject ở step đầu sau compact. KHÔNG dùng `agent/session-start` (không tồn tại trong fork — audit §6.4).
- **Lối vào xác nhận tay (guardrail số 1 nhánh thứ hai)**: Reflector có thể mark bài học "user-confirmed" → cùng pipeline retain với `verified: true, confirmation: 'manual'`.

## 5. Reflector Skill (Outer Loop)

- **Vị trí**: `.agents/skills/verified-reflector/SKILL.md` — skill-filesystem discovery roots là `.agents/skills` project (audit §5.2); user gọi `/verified-reflector`, model gọi tool `skill`.
- **Workflow**: (1) đọc trace JSONL các session hiện tại/gần; (2) query Hindsight — recall theo `errorSignature`/module + `reflect` cho câu hỏi WHY (qua hindsight tool nếu mount, không thì HTTP trực tiếp `:9077`); (3) phân loại từng bài học đã-verify vào tầng sửa: **Rule/Skill** (hướng dẫn văn bản → rule block/SKILL.md), **Hard Hook** (thực thi tất định → config breaker/guard), **Tool Wrapper** (sửa ở tầng tool); (4) xuất đề xuất DƯỚI DẠNG `git diff`/patch file vào `.dsh/verified-loop/proposals/` — người duyệt tay, KHÔNG auto-apply (yêu cầu nhiệm vụ).
- **Kích hoạt**: user invoke; hoặc plugin hint qua `additionalContexts` khi breaker cháy ("3 lần fail liên tiếp — chạy /verified-reflector") — additionalContexts durable + logged (audit §2.5).
- **Kèm command**: row `ctx.commands` `/verify-loop status|reset|flush` — human command không qua model turn (audit §5.4): status = trạng thái breaker + tóm tắt trace; reset = xoá counters; flush = xử lý promotion đang chờ.
- **Không dùng Stop hook** cho Reflector: tránh rủi ro no-cap của bridge (audit §6.5) — Reflector là skill + command, không force-stop.

## 6. Kế hoạch kiểm thử (Pha 3 — 2 kịch bản bắt buộc)

- **Hạ tầng**: vitest độc lập trong package plugin; Hindsight API **stub** (local HTTP server ghi nhận mọi request); tool driving qua pipeline THẬT (`ToolsService` + `ToolExecutionPipeline`) với stub tool fail/succeed tất định.
- **Test 1 — Circuit Breaker & chống rác bộ nhớ**: stub tool fail 3 lần liên tiếp cùng error signature → lần gọi thứ 4 nhận `deny` với code `REPEAT_FAILURE` (assert decision + error identity trên `tool/result`) → assert **0 request `POST /memories`** tới stub (không retain nào từ trạng thái fail).
- **Test 2 — FAIL→PASS promotion & lọc bí mật**: stub tool fail với error log chứa `sk-test-fake-1234567890` → sửa → verify PASS → assert: (a) đúng 1 retain payload với `verified:true`; (b) chuỗi secret không xuất hiện ở MỌI string field (quét regex + entropy); (c) recall từ stub bank trả lại được bài học.
- **Bổ sung**: unit tests cho signature normalization (tính ổn định), scrubber (từng loại secret + guard false-positive), breaker counters; nếu đặt in-repo: REAL-composition smoke test boot `cordis.yml` test-only theo convention packages.

## 7. Map guardrail

| Guardrail (nhiệm vụ §1) | Hiện diện ở |
|---|---|
| Verified-only retain | §4 state machine + Test 1 |
| Sanitization trước retain | §4 scrubber là bước BẮT BUỘC trước client + Test 2 |
| Sandbox bank riêng | §4 bankId explicit `coding-agent::sandbox-test` trong mọi URL — không dùng chung bank dự án thật `coding-agent::Axioren` |
| Không đụng core nếu hook/plugin đủ | Toàn bộ seam native (audit §6.8); không sửa file nào trong `packages/core` |
| Không multi-agent | Vòng lặp 1 agent; Reflector là skill, không phải subagent |
| Approval gate | Tài liệu này = deliverable Pha 2; DỪNG trước khi code Pha 3 |

## 8. Nguy cơ xung đột với Hindsight mặc định (nêu rõ theo yêu cầu)

1. **Auto-retain chính chủ phía OpenCode**: phiên OpenCode chạy trong repo này đang retain transcript chưa kiểm chứng vào bank `coding-agent::Axioren` mỗi N turns + mỗi lần idle (audit §4.3). Sandbox KHÔNG dùng chung bank (explicit `coding-agent::sandbox-test`) ⇒ không nhiễm chéo. Rủi ro còn lại: nếu ai đó map Axioren → sandbox-test trong `coding-agent.json` thì noise chính chủ chảy vào bank sandbox — quy tắc: KHÔNG bao giờ map bank dự án thật vào sandbox bank.
2. **Adapter DSH chính chủ (`dsh.js`)**: nếu mount cùng profile với plugin verified-loop ⇒ double-inject (cả hai cùng pre-step) + retain chưa kiểm chứng ở `turn-stopping` (audit §4.2). Quy tắc: profile sandbox chỉ mount MỘT plugin memory; chạy verified-only thì KHÔNG mount `dsh.js`; nếu cần so sánh đối chứng thì đặt `retainSessions:false` + `autoInject:"none"` (audit §4.4).
3. **Đường hooks.json qua bridge**: ba hook point của adapter (SessionStart/UserPromptSubmit/Stop) chạy được qua `hooks-claude-code`, nhưng Stop không cap + `transcript_path=''` (audit §6.2, §6.5) ⇒ blueprint KHÔNG dùng bridge cho vòng lặp; bridge chỉ dành cho CC hooks do user sở hữu.
4. **Version drift**: adapter subscribe `agent/session-start` không tồn tại trong fork (audit §6.4) — plugin mới chỉ dùng sự kiện đã verify tồn tại (`agent/created`, `agent/pre-step`, `tools/*`, `agent/turn-stopping`, `session/flush`).
5. **Prefix cache / KV cache**: recall injection append user message (append-only), không rewrite system prompt ⇒ không vỡ provider prefix cache — bài học #5914 ghi trong chính bundle adapter (audit §4.3).

## 9. Các điểm mở cần user chốt trước khi chạy Pha 3

1. **Vị trí plugin**: (A — khuyến nghị) in-repo `extensions/verified-hindsight-loop/` trên nhánh `feat/verified-hindsight-loop` (precedent `extensions/axioren-orchestrator`; test dùng vitest của repo; cần 1 exclusion translation-pairing cho README plugin — đã có precedent 22 entries) vs (B) out-of-tree (zero footprint repo, cài qua `dsh plugin install <path>` — audit §5.3).
2. **Verify command mặc định cho sandbox**: nhẹ-nhanh (`pnpm vitest related {files}` theo package thay đổi — khuyến nghị) vs đầy đủ (`pnpm run typecheck`). Config-driven; mặc định sandbox = targeted theo package thay đổi.
3. **Tần suất recall injection**: first-prompt + sau-compaction (khuyến nghị — tiết kiệm token, đủ ngữ cảnh) vs mỗi prompt (có dedup).
4. **Tên sandbox bank**: `coding-agent::sandbox-test` — xác nhận?
5. **Reflector**: chỉ xuất patch đề xuất để người duyệt tay (theo nhiệm vụ) — xác nhận không auto-apply.
6. **Hindsight client**: client tối thiểu tự viết (khuyến nghị — toàn quyền scrub+retain policy) vs tái sử dụng core của adapter đã cài.

Sau khi duyệt → Pha 3: nhánh `feat/verified-hindsight-loop` + code plugin + 2 test. Pha 4: `docs/03-learning-notes.md`.
