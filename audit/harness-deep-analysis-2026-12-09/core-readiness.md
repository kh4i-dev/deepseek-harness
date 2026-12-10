# Đánh giá độ sẵn sàng sửa LÕI CORDIS (provider-neutral) — bằng chứng bằng code

Ngày: 2026-12-09 · Câu hỏi: "đã học sâu hết chưa để sửa lõi Cordis non-DeepSeek?"

## 1. Kết luận

**Chưa đủ ở mức implementation, ĐỦ ở mức kiến trúc.** Nghiên cứu 9 harness ngoài đã cho bản đồ
FEATURE + pattern (Direct + Orchestrator), nhưng để sửa lõi (agent-loop internals, session journal,
compaction, loader) cần thêm 2 việc: (a) đọc code core hiện tại theo từng subsystem, (b) so sánh
implementation-level với harness mạnh nhất ở subsystem đó.

## 2. Bằng chứng: lõi hiện tại đã provider-neutral bao nhiêu? (quét code thật)

| Kiểm tra | Kết quả |
|---|---|
| Hardcoded provider/model trong logic core (`packages/core`) | **0 hit** — `deepseek-official`/`deepseek-v4` chỉ xuất hiện trong **test** (spec fixtures, real-API e2e gate theo `DEEPSEEK_API_KEY`) |
| `@deepseek-ai/*` trong core | Chỉ là **tên package** (`@module` JSDoc + imports workspace) — quy ước đặt tên đã chốt giữ nguyên |
| Provider coupling | Tách sạch qua seam `llm`: adapters (`llm-deepseek`, `llm-pi-ai`) đăng ký vào `ctx.llm`; core chỉ biết `provider: string, model: string` |
| deepseek-specific logic còn sót trong `packages/llm` | `deepseek-llm-api-extensions` (header `x-deepseek-harness-*`), `plugin-package-inventory-deepseek`, `llm-deepseek-account` — **đúng vị trí** (adapter layer), không rò vào core |

**Kết luận lõi:** engine Cordis đã provider-neutral ở mức kiến trúc. Việc "bỏ DeepSeek" trong lõi là việc
**đổi mặt hiển thị + default profile**, KHÔNG phải tuột kết nối chặt trong code.

## 3. Bản đồ core (đã đọc trực tiếp)

```
packages/core/
├── agent/            runtime-types (Agent, Model.select → durable model/selection),
│                     dispatch (waterfall), model-selection (AgentModel + projection),
│                     consumed-work, archive-admission
├── agent-loop/       agent.ts (AgentModel, vòng step), inbox (steer splice),
│                     assistant-stream, runtime-context, index (Config: maxParallelToolCalls, agents[])
├── session/          fork, repair, validation (assertSystemSectionMetadata — rule mới đọc hôm nay),
│                     request-header, surface, tool-history, preparation, known-event-types
├── system-prompt/    SECTION_ORDERS (canonical), ScopedLayers, admission projection
├── tools/ + tool-executor-native/ptc + tool-registry-*/   executor tách khỏi registry
└── agent-default-model, scope
vendor/cordis/        loader + DI framework (rescoped upstream)
```

Các extension point đã đọc kỹ trong phiên này: `agent/request-error` waterfall (llm-retry + llm-failover),
`model.select()` durable seam, `system-prompt.section()` + SECTION_ORDERS, `installModelSelection` notice,
snapshot pin format ({{system}} token + sections attribution validation — validation.ts:225-281).

## 4. Khoảng trống học tập còn lại (để sửa lõi an toàn)

| # | Subsystem lõi | Phải đọc/so sánh với | Vì sao |
|---|---|---|---|
| K1 | **agent-loop/agent.ts** (step driver, freeze rule, tool-call lifecycle) | OpenCode loop internals + Claude Code agent loop | Freeze rule + retry boundary đã chạm hôm nay (llm-failover); cần bản đồ đầy đủ trước khi sửa thêm |
| K2 | **session/fork + compaction** | Claude Code auto-compact + ADK checkpoint | Chưa có compaction trong bản đồ phân tích |
| K3 | **loader (vendor/cordis)** | — | Rescoped upstream; đổi ở đây = phá tương thích kho plugin — chỉ đọc, không sửa |
| K4 | **subagent/agent-team** | Claude teams + Orca coordinator | O2/O3/O4 (verifier, worktree, inbox) sẽ chạm |
| K5 | **DeepSeek-specific headers** (`deepseek-llm-api-extensions`) | — | Đã đúng chỗ (adapter layer), nhưng cần quyết định: giữ cho tương thích hay move ra optional |

## 5. Kế hoạch học sâu (trước khi đụng lõi)

1. **K1** — đọc `agent.ts` + `request-freeze.spec.ts` + `tool-updates.spec.ts`, viết bản đồ vòng đời step
   (pre-step → prepare → header → stream → tool-call → result → end) đối chiếu OpenCode.
2. **K2** — đọc `session/fork.ts` + `session-checkpoint-policy` + compaction packages, đối chiếu ADK graph checkpoint.
3. **K3** — chỉ đọc (không sửa vendor).
4. **K4** — đọc subagent registry + team packages, đối chiếu Claude teams docs (đã fetch).
5. Sau mỗi mục: ghi 1 trang vào `audit/harness-deep-analysis-2026-12-09/` trước khi đề xuất sửa core.

## 6. Việc SỬA LÕI đã đủ điều kiện làm NGAY (không cần K1-K4)

- `harness:interaction` section ✅ (đã ship)
- `llm-failover` plugin ✅ (đã ship, opt-in)
- Đổi identity/default text trong system-prompt ✅ (đã ship)
- Các section mới cùng pattern (behavioral contracts) — cùng seam, rủi ro thấp.

Việc SỬA LÕI cần K1-K4 trước: compaction policy, freeze rule, orchestrator internals (O2/O3/O4), loader.
