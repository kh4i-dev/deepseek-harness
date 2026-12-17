# 03 — Learning Notes: Verified Inner Loop + Hindsight Gate (reverse-engineering)

Kết thúc nhiệm vụ 4 pha; đi thẳng vào kỹ thuật. Căn cứ: [01-seam-audit.md](01-seam-audit.md) (seam + citation), [02-fork-blueprint.md](02-fork-blueprint.md) (thiết kế), implementation `extensions/verified-hindsight-loop/` (28/28 test).

## 1. Ranh giới thiết kế: dữ liệu nào thuộc Hindsight, dữ liệu nào thuộc tầng Hook cục bộ

| Dữ liệu | Nơi ở | Lý do |
|---|---|---|
| Bài học ĐÃ kiểm chứng (`FAIL(sig)` → edit → verify PASS): `{module, errorSignature, rootCauseSignal, verifiedFixDiffSummary, verificationCommand, verified:true}` (đã scrubbed) | **Hindsight** sandbox bank `coding-agent::sandbox-test` | Trí nhớ ngữ nghĩa dài hạn: hybrid search (vector+BM25+graph+temporal), cross-session, cross-worktree. Không tự code lại RAG. |
| Trace thô từng lần fail/ok, counter breaker, trạng thái dedup recall | **Cục bộ tất định** — `.dsh/verified-loop/traces/*.jsonl` (ephemeral, retention 7 ngày) | Dữ liệu phiên, cần exact/deterministic, không được qua LLM extraction (chống epistemic drift), không model-visible nên không vi phạm "model-visible ⟺ logged". |
| Secret (API key, token, giá trị `.env`) | **Không ở đâu cả** — scrubber bắt buộc trước mọi HTTP; trace local cũng chỉ chứa signature đã normalize | Memory Defense: một lần retain nhầm secret = vĩnh viễn trong bank. |
| Quy tắc cốt lõi phải sống qua compaction | **Tầng harness** — system-prompt section / runtime-context (re-admit khi rebuild head), KHÔNG phải memory | Memory inject có thể mất sau compact; system sections được harness tự rebuild (audit §3.3). Đây là ranh giới hay nhầm nhất. |
| Quyết định "có chặn tiếp không" (breaker), "có công nhận fix không" (verification gate) | **Tầng Hook tất định** — state machine trong process, không truy vấn memory | Quyết định điều khiển phải nhanh, tất định, không phụ thuộc daemon; Hindsight chỉ nhận dữ liệu sau khi quyết định đó đã PASS. |

Nguyên tắc rút ra: **Hindsight = semantic memory (tìm lại được); Hook layer = procedural guarantee (chặn/chống được)**. Verified-Only Retain Gate là cánh cổng duy nhất đi một chiều từ tầng kia sang Hindsight, và chỉ sau chuyển trạng thái tất định FAIL→PASS.

## 2. So sánh adapter này với tổ chức của `hindsight-coding-agents` 0.9.1

| Trục | Adapter chính chủ (0.9.1, đọc từ bundle cài tại `~\.hindsight\coding-agents`) | Adapter sandbox này |
|---|---|---|
| Chính sách retain | **Auto-retain transcript**: DSH build — `core.onPrompt` mỗi pre-step + `core.onSessionIdle` mỗi `turn-stopping`; OpenCode build — `experimental.chat.messages.transform` mỗi N user turns + `session.idle` | **Verified-only**: chỉ state machine FAIL→PASS fire; transcript thô không bao giờ rời máy |
| Extraction | Server-side (`retainExtractionMode: concise/verbose/...`) — LLM rút memory từ transcript | Đóng gói tất định tại chỗ, không LLM lúc retain; tóm tắt ngữ nghĩa để dành cho Reflector offline (người duyệt) |
| Secret handling | Không scrub phía client (transcript chảy nguyên bản; `retainContext` nhờ server tự quy kết claim) | Scrubber bắt buộc (regex pattern + `.env` value + entropy pass) trước mọi request |
| Bank | Dynamic per-repo (`bankIdTemplate: coding-agent::{gitProject}`, `mapPathToBank`, worktree inheritance) | Bank **explicit bắt buộc** trong constructor client (`TypeError` nếu thiếu) — sandbox không bao giờ suy diễn bank từ repo |
| Injection recall | `agent/pre-step` `{prepend:true}` + `await next()` + dedup `lastInjectedText`; compaction = session start mới (re-inject) | Học đúng 3 pattern này (append sau `next()`, dedup theo prompt+text, `agent/created` source `compact`); thêm scope-limited recall (limit+tags) |
| Transport | Client giàu: auth refresh 401, operation-id tracking, idempotent retain theo version, retry | Tối thiểu: fetch + timeout 15s + 1 retry 5xx + tolerate 404 — đủ cho daemon local |
| Harness coupling | ~16 harness adapter (bin hooks riêng + `dsh.js` + `opencode2.js` + MCP server) | Một plugin, 4 event native của DSH; port sang harness khác = thay tầng wiring (§3) |
| Khoảng trống động lực | Không có verification gate (không biết "fix" có PASS thật không trước khi retain), không circuit breaker, auto-retain = nguồn nhiễu chưa kiểm chứng | Chính 3 mảnh đó là lõi của sandbox này |

Bài học kiến trúc đáng giữ từ adapter chính chủ: **đừng bao giờ inject vào system prompt giữa các turn** (bundle ghi rõ lý do bỏ `experimental.chat.system.transform`: vỡ prefix cache của provider — #5914); inject bằng user message append-only là an toàn KV-cache.

## 3. Checklist tầng Hook khi bê kiến trúc sang IDE/harness tiếp theo

Mỗi mảnh dưới đây là một **hợp đồng quyết định**; phần lõi (state machine, signature, scrubber, client) không đổi — chỉ wiring đổi:

1. **Chặn tool TRƯỚC thực thi** — cần: listener có trả decision `deny{reason}` được. DSH: `tools/pre-execute` waterfall. Claude Code: `PreToolUse` hook (exit 2 + stderr = block reason). OpenCode: `tool.execute.before` plugin hook. Harness không có: downgrade sang advisory (inject context cảnh báo) — ghi rõ là mất tính thực thi.
2. **Thay/chặn tool output SAU thực thi, trước khi model đọc** — DSH: `tools/post-execute` (`block{feedback}` / `accept{value|content}` / `additionalContexts`). CC: `PostToolUse` block+feedback OK nhưng `updatedToolOutput` KHÔNG hỗ trợ → fallback = feedback + `additionalContext`. OpenCode: `tool.execute.after`.
3. **Tiêm recall vào prompt** — DSH: `agent/pre-step` rewrite `enter.messages`. CC: `UserPromptSubmit` → `additionalContext`. OpenCode: `chat.message` prepend (chính cách adapter chính chủ làm). Ràng buộc bất di dịch: append-only, không sửa system prompt.
4. **Tín hiệu compaction** — DSH: `agent/created` payload `source: 'compact'` + `compaction/*` events. CC native: có `PreCompact`/`PostCompact` (nhưng bridge trong DSH không nhận — audit §6.3). OpenCode: `session.compacted`. Harness không expose: fallback re-inject mỗi N turns (`autoInjectEveryTurns` pattern).
5. **Móc cuối phiên** — DSH: `agent/turn-stopping` (serial; `steer()` force step) + `agent/disposed` + `session/flush` (awaited checkpoint). CC: `Stop` hook — CẨN THẬN no-cap loop (đề xuất phải tự giới hạn). OpenCode: `session.idle`.
6. **Error identity cho signature** — cần error có name/code hoặc text ổn định; DSH: `tool/result.error{name,code,reason}` + content blocks. `signature.js` (quy tắc volatile-token) không phụ thuộc harness.
7. **Trace sink** — bất kỳ JSONL local nào; giữ nguyên thuộc tính ephemeral + retention purge + không model-visible.
8. **Hindsight transport** — route daemon là bank-scoped REST (`/v1/default/banks/<encoded>/memories|/memories/recall|/reflect`), harness-agnostic; chỉ đổi URL/bank config. Nếu IDE đích đã cài plugin chính chủ: TÁCH bank (sandbox-test) thay vì chung bank, và cân nhắc tắt `retainSessions` của plugin để tránh double-write.
9. **Reflector** — đổi format skill theo harness (DSH: `.agents/skills/*/SKILL.md`; CC: command/skill; khác: prompt file). Hợp đồng portable: đọc trace + recall → phân loại Rule/Skill vs Hard Hook vs Tool Wrapper → xuất `git diff` proposal → người duyệt tay, không auto-apply.
10. **Kỷ luật event bus** — harness waterfall-style: listener phải delegate (`next()`) trừ khi cố ý short-circuit (DSH/Cordis). Harness hook-script-style: decision đi qua exit code + stdout JSON (CC protocol). Hai thế giới không lẫn vào nhau: sandbox giữ lõi process-inside, không xây bằng hook script ngoài tiến trình (bài học `transcript_path=''`: hook script không đọc được session log).

**Không port**: auto-retain transcript theo nhịp turn/idle — Verified-Only Retain thay thế hoàn toàn cơ chế này; đó chính là điểm khác biệt cốt lõi của kiến trúc này so với adapter mặc định.

## 4. Ghi chú hạ tầng repo (bối cảnh fork)

- Suite test của extension chạy độc lập: root vitest `testIncludes` không quét `extensions/` — sandbox test không ô nhiễm full suite; chạy bằng vitest binary của repo root từ thư mục extension.
- Research docs (`docs/0[123]-*.md`) cần exclusion trong `scripts/translation-pairing.manifest.json` (không có cặp `.zh`) — đúng precedent các doc nghiên cứu có sẵn.
- Gate `verify-doc-budgets`/`md-wrap` không quét `extensions/` hay `.agents/skills/` — README skill/plugin viết tự do hơn package README (vẫn nên giữ một đoạn trên một dòng vật lý).
