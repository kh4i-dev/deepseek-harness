# Nghiên cứu harness ngoài — định hướng cải tiến Axioren (2026-12-09)

Mục tiêu: không bám theo Cordis DeepSeek Harness; khảo sát các harness ngoài đang phổ biến
(OpenCode, Claude Code, Gemini CLI) để rút hướng cải tiến cho fork Axioren ở 4 trục:
provider-neutral cho model khác, orchestrator cho JEV + model khác, kế thừa kho plugin/cộng đồng,
và "giúp đỡ tự động" thay vì để agent tự làm hết.

Nguồn (đã fetch trực tiếp, không dựa vào trí nhớ):

- OpenCode: https://github.com/anomalyco/opencode (README, dev branch)
- Claude Code subagents: https://code.claude.com/docs/en/sub-agents
- Gemini CLI enterprise: https://google-gemini.github.io/gemini-cli/docs/cli/enterprise.html
- OpenAI Codex CLI: https://github.com/openai/codex (README)
- Aider chat modes: https://aider.chat/docs/usage/modes.html
- Google ADK: https://google.github.io/adk-docs/

## 1. So sánh nhanh

| Trục | OpenCode | Claude Code | Gemini CLI | Codex CLI | Aider | Google ADK | Axioren hiện tại (fork DSH) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Provider | catalog models.dev, nhiều provider | Anthropic API + gateway (`ANTHROPIC_BASE_URL`), Bedrock, GCP, Foundry | Google; OAuth/API key, `enforcedAuthType` | ChatGPT plan hoặc API key | mọi LLM (OpenAI-compat, Bedrock, Vertex, Ollama…) | đa model, đa SDK (Py/TS/Go/Java/Kotlin) | `llm-*` plugin + provider thật (DeepSeek) + NVIDIA NIM direct (P2 đã verify) |
| Orchestrator | 2 agent built-in (build/plan) + subagent `general` | Explore/Plan/general-purpose + agent teams + cross-session messaging + background agents + workflows | single-agent + MCP tools, sandbox docker | local CLI + Codex Web (cloud) tách bạch | architect/editor 2 model | graph workflows (deterministic + adaptive), multi-agent, eval | subagent (in-proc + SDK child) + team + P6 AI Auto-Planner + P7 Swarm Message Board (jev-hub-bridge 366/366) |
| Plugin | `.opencode/plugin`, MCP, skills | plugins (agents/hooks/MCP/skills/components) | MCP merge 3 tầng + `mcp.allowed` | — | — | integrations + Agent Skills | `dsh plugin add` + bundle patch + plugin-market (kế thừa kho DSH) |
| Auto-assist | build vs plan agent (Tab) | plan mode + permission modes (`acceptEdits`, `plan`, `manual`) + action suggestions | tool allowlist + sandbox + telemetry | local vs cloud chế độ rõ ràng | `/ask` → `/code` workflow, auto-accept architect | graph checkpoints, evaluation | permission dock ở Review (P6), action-card đề xuất, schedule/goal continuation |

## 1b. Bổ sung 3 nguồn mới (Codex CLI, Aider, Google ADK)

- **Codex CLI** (OpenAI): chạy local, đăng nhập bằng ChatGPT plan hoặc API key; tách bạch
  local CLI vs Codex Web (cloud). Bài học: chế độ chạy (local/cloud) và credential phải là
  lựa chọn tường minh ở lớp app, không nhúng cứng vào engine — đúng hướng P2 (direct mode
  không cần tài khoản DeepSeek).
- **Aider — architect/editor split**: model mạnh làm "architect" đề xuất phương án, model
  thứ hai ("editor") dịch đề xuất thành edit cụ thể; đặc biệt giúp model mạnh suy luận nhưng
  yếu chỉnh file. Đây là pattern **auto-assist** quan trọng nhất cho Axioren DIRECT: model yếu
  (GLM/Nemotron flash) vẫn làm việc tốt khi được ghép cặp architect + editor.
- **Aider — ask/code workflow**: `/ask` bàn bạc trước, `/code` thực thi sau; khuyến nghị
  "go ahead" sau khi chốt phương án. Trùng với plan-first gate đề xuất ở 2.4.
- **Google ADK**: graph workflows ("weave deterministic code with adaptive AI reasoning",
  mới trong ADK 2.0) — luồng cứng cho phần xác định + AI cho phần suy đoán; multi-language
  SDK; evaluation built-in; Agent Skills trong ecosystem. Bài học cho orchestrator JEV:
  phần lifecycle/kế hoạch cứng nên là graph Deterministic (jev-hub-bridge), phần AI chỉ
  suy đoán từng bước — và cần **evaluation** như một thành phần first-class, không phải test
  thả nổi.

## 2. Bài học rút cho Axioren

### 2.1 Provider-neutral (ưu tiên cao — đã đi đúng hướng)

- OpenCode tách hoàn toàn model ra catalog; Claude Code cho gateway qua biến môi trường và
  alias model. Axioren đã có seam `llm` plugin hoá + direct mode chạy NVIDIA NIM (bằng chứng
  `evidence/p2-provider-neutral.md`). Việc còn lại: catalog model picker đọc được từ nhiều
  provider (không hard-code DeepSeek), và per-agent model routing.
- Claude Code cho **mỗi subagent một `model` field + `CLAUDE_CODE_SUBAGENT_MODEL`** để chạy
  exploration trên model rẻ. Map sang Axioren: agent preset đã có model route; cần exposed
  "subagent model downgrade" ở UI Planner (P6) để JEV orchestrator giao việc rẻ hơn.

### 2.2 Orchestrator (JEV + model khác)

- Claude Code: subagent có depth limit, tool filter (`tools`/`disallowedTools`), `maxTurns`,
  `effort`, background mặc định, resume khi dở dang. Axioren có subagent + team nhưng UI
  điều phối nằm ở P6/P7 — cần bày các đòn bẩy này lên UI thay vì chỉ YAML.
- Gemini CLI: **allowlist tool theo profile** (`coreTools`, `mcp.allowed`, sandbox docker) —
  pattern tốt cho môi trường doanh nghiệp. Axioren permission dock (P6) nên bổ sung chế độ
  "profile allowlist" (chọn tool được phép cho 1 profile, không phải từng lần duyệt).

### 2.3 Kế thừa kho plugin + cộng đồng

- Giữ tương thích `dsh plugin add` + namespace `@deepseek-ai/dsh-*` (quyết định đã chốt ở P1):
  kho plugin DSH cài được thẳng vào Axioren; plugin-market tiếp tục làm storefront.
- Claude Code tách "plugin components" (agents/hooks/MCP/skills) — Axioren bundle patch đã
  gộp được cả 4 dạng này; thiếu duy nhất trình cài UI theo thành phần (đã có Plugins page).
- Gemini CLI cho thấy nhu cầu **quản trị tập trung** (system settings ghi đè user): Axioren
  nên thêm tầng "managed settings" cho deploy tổ chức (ghi đè cordis.yml user patch).

### 2.4 "Giúp đỡ tự động" thay vì full autonomy (yêu cầu thêm của user)

Kết hợp 3 nguồn trên thành 5 cơ chế auto-assist cụ thể cho Axioren (thứ tự đề xuất):

1. **Plan-first mặc định cho việc lớn**: như plan mode của Claude Code — task lớn tự chuyển
   sang agent chỉ-đọc lập kế hoạch, hiện plan card, user bấm duyệt mới chạy (P6 Auto-Planner
   đã có phôi; cần gate "không edit khi chưa duyệt").
2. **Duyệt theo lô ở một dock duy nhất** (permission dock ở Review — đã chốt ở P6): mọi
   approval dồn về 1 dock, hỗ trợ "duyệt tất cả an toàn / từ chối loạt", như permission modes.
3. **Auto-sửa sau lỗi kiểm thử**: khi test fail, agent đề xuất patch card (action-card) thay vì
   tự sửa — kế thừa cơ chế action-card của creation-recommendations.
4. **Continuation có trần**: goal continuation với `max_goal_rounds` + checkpoint hỏi user
   ("Phần này oke chưa?") sau mỗi mốc — Axioren đã có `goal` + `schedule` package.
5. **Telemetry địa phương**: Gemini CLI bật/tắt telemetry kèm `logPrompts: false` — Axioren
   nên có trang Statistics (đã có inspector) + công tắc tắt gửi prompt ra ngoài.

## 3. Việc đề xuất đưa vào roadmap (không làm trong phiên này)

- R2a: catalog model picker đa provider + subagent model downgrade ở UI.
- R2b: profile tool-allowlist (Gemini CLI pattern) trong permission dock.
- R2c: managed-settings tầng tổ chức ghi đè user patch.
- R2d: plan-first gate cho task lớn (chặn edit tới khi plan được duyệt).
- R2e (từ Aider): **architect/editor mode** trong Direct — model orchestrator (JEV hoặc model
  mạnh) đề xuất, model editor rẻ tạo edit; cấu hình qua agent preset hiện có, không đổi engine.
- R2f (từ ADK): **graph checkpoint + evaluation** cho orchestrator JEV — mỗi bước graph lưu
  checkpoint (session log đã đủ), thêm bộ eval kịch bản (replay keyless hiện có là nền).

## 4. Nguyên tắc "kế thừa kho plugin + cộng đồng"

Fork giữ tương thích để cộng đồng DSH không phải viết lại (đã chốt P1):

- `dsh plugin add <package>` + bundle patch: kho DSH cài thẳng; chỉ đổi lớp hiển thị tên.
- Namespace `@deepseek-ai/dsh-*` giữ nguyên là định danh kỹ thuật (như `engines.dsh`).
- Cộng đồng Axioren mới đặt tên plugin riêng qua plugin-market; không đổi contract Cordis
  để không phá kho cũ.
