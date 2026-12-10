# Phân tích sâu harness ngoài — Direct & Orchestrator cho Axioren (bộ tài liệu nâng cấp)

Ngày: 2026-12-09 · Phạm vi: tổng hợp **tất cả** nghiên cứu harness đã thu thập trong repo thành MỘT bộ
tài liệu phân tích sâu, tách bạch 2 chế độ (**DIRECT** — 1 agent 1 phiên; **ORCHESTRATOR** — nhiều agent/
nhiều phiên có điều phối), chốt phương án nâng cấp fork thành "1 bộ hoàn chỉnh".

Nguồn tổng hợp (tất cả đã fetch trực tiếp hoặc có trong repo):

| Nguồn | File trong repo |
|---|---|
| OpenCode, Claude Code subagents, Gemini CLI enterprise, Codex CLI, Aider, Google ADK | `audit/ui-opencode-parity-2026-12-08/HARNESS-RESEARCH-2026-12-09.md` |
| Orca (stablyai/orca) — cập nhật 2026-12-09 | `audit/rust-saas-architecture-2026-12-05/research-orca-agent-repos.md` + fetch mới (ai-agent-map/orca.md: orchestration coordinator, 4 mode chạy, mobile companion, automations) |
| NVIDIA NeMo Agent Toolkit, Google Antigravity (Boost/Swarm/Teamwork) | `audit/rust-saas-architecture-2026-12-05/research-nvidia-antigravity-swarm.md` |
| ADR-001 control plane + JEV bridge | `audit/rust-saas-architecture-2026-12-05/adr-001-control-plane-architecture.md` |
| Bài học chất lượng direct-mode (cùng ngày) | `audit/ui-p6/ambiguous-reply-fix.md` — `harness:interaction` section |

## 0. Tóm tắt điều hành

Fork hiện tại: engine Cordis mạnh về durability (session log, single-writer, checkpoint) nhưng
(1) **DIRECT** còn thô — thiếu auto-assist, model failover, language/clarify contract (mới vá hôm nay);
(2) **ORCHESTRATOR** có jev-hub-bridge (P6/P7) nhưng coordinator chưa có pattern chuẩn so với Orca
(Run/Tasks/inbox/decision-gates) và Antigravity (Boost/Swarm/Teamwork). Bộ tài liệu này chốt **10 nâng cấp**
có thứ tự, mỗi mục gắn vào seam có sẵn trong repo — không yêu cầu viết lại engine.

## 1. DIRECT — làm giàu chế độ 1-agent

### 1.1 Ma trận so sánh (direct experience)

| Năng lực | OpenCode | Claude Code | Gemini CLI | Codex CLI | Aider | Axioren hiện tại | Gap |
|---|---|---|---|---|---|---|---|
| Language/clarify contract | theo model | system prompt kỹ | theo model | theo model | `/ask` mode tường minh | `harness:interaction` (mới 12-12) | ✅ đã vá |
| Model failover | provider catalog | `availableModels` fallback | `enforcedAuthType` | — | model fallback chain | `llm-retry` (cùng route) + `llm-failover` (opt-in, 12-12) | ✅ core, cần default-on cấu hình |
| Auto-fix sau lỗi | hooks | hooks (Stop, PostToolUse) | — | — | auto-lint/test sau mỗi edit | schedule/goal continuation | **R2d** |
| Ask-first khi mơ hồ | plan agent | plan mode + AskUserQuestion | — | — | `/ask` workflow | `ask_user_question` tool có sẵn | ✅ prompt, cần UX gate |
| Editing format | diff | edit tool | diff | diff | SEARCH/REPLACE + architect/editor | tool:edit + apply_patch | — |
| Memory | AGENTS.md | CLAUDE.md + memory scope | GEMINI.md | AGENTS.md | conventions file | AGENTS.md + vault | — |

### 1.2 Nâng cấp DIRECT (chốt)

- **D1 — Model failover mặc định cho profile web**: mount `llm-failover` vào `web-app` bundle với chain
  GLM → Nemotron → MiniMax (codes: QUOTA, SERVER, TIMEOUT, RATE_LIMIT). File: `packages/bundle/web-app/cordis.patch.yml`.
  Test: snapshot replay scenario mới `model-failover`.
- **D2 — Architect/editor mode** (Aider): Direct mode cho phép chọn "planner model" khác "executor model".
  Seam: agent preset đã có model route; thêm config `editorModel` vào preset → `agent-loop` ghi notice khi đổi.
- **D3 — Auto-verify sau edit** (Aider auto-lint + Antigravity Boost challenge step): sau mỗi `tool:edit`/
  `apply_patch`, dispatcher chạy lint/test gắn với workspace (config toggle, mặc định off).
- **D4 — Language/clarify contract** ✅ đã ship 12-12 (`harness:interaction`), cần POSIX snapshot refresh.

### 1.3 Bài học chất lượng trực tiếp từ bug hôm nay

Input mơ hồ + model yếu ⇒ bịa ý định. Contract mới giải quyết ở lớp prompt; lớp UX cần thêm
**clarify gate**: khi model dùng `ask_user_question`, composer hiển thị dạng câu hỏi có nút thay vì
text thường (UI P6 đã có — giữ đồng bộ với Preview).

## 2. ORCHESTRATOR — làm giàu chế độ điều phối

### 2.1 Ma trận pattern (orchestrator)

| Pattern | Nguồn | Cơ chế | jev-hub-bridge hiện có | Gap |
|---|---|---|---|---|
| **Run/Tasks/Inbox/Gates** | Orca orchestration (experimental) | durable Run → tasks có dependency → dispatch worker (worktree riêng) → inbox `worker_done`/heartbeat/question → decision gates | BridgeEngine có task lifecycle + goal | thiếu **decision gates** + inbox message types chuẩn |
| **Boost** (pipeline lặp) | Antigravity | implement → challenge → fix → re-verify | schedule/goal rounds | thiếu **challenge step** (verbatim Antigravity) |
| **Swarm** (coordinator + workers + verifier trên message board) | Antigravity + Axioren P7 | shared message board | **P7 Swarm Message Board đã wire** (366/366) | thiếu verifier role mặc định |
| **Teamwork** (milestone + review gates + Sentinel) | Antigravity | milestone plan, review gates | goal checkpoint | thiếu milestone object |
| **TTC search/edit/score/select** | NeMo NAT | tạo N phương án → chấm điểm → chọn | — | mới ở bản kế hoạch race-agents (Orca "race 3 agents") |
| **Handoff** | OpenAI Agents SDK | agent chuyển quyền cho agent khác | subagent (in-proc + SDK child) | ✓ có |
| **Graph workflows** | Google ADK 2.0 | deterministic + adaptive nodes, checkpoint mỗi bước | dispatcher deterministic | thiếu checkpoint-per-node + eval |

### 2.2 Điều phối "chuẩn" cho Axioren (chốt kiến trúc)

Coordinator của jev nên hỗ trợ **3 preset orchestration** (map 1-1 Antigravity, người dùng đã quen):
1. `boost` — 1 worker, vòng implement→challenge→fix→verify (dùng goal continuation có sẵn + thêm challenge prompt).
2. `swarm` — N workers + 1 verifier trên message board P7 (đã có board; thêm verifier role + tổng hợp).
3. `teamwork` — milestone plan + review gates (dùng goal + permission dock Review làm gate).

Mỗi preset = cấu hình dispatcher (CODE, không LLM) — đúng ADR-001: deterministic control plane, LLM chỉ suy đoán.

### 2.3 Nâng cấp ORCHESTRATOR (chốt)

- **O1 — Decision gates**: task ở trạng thái `blocked-on-human` khi worker hỏi; gate hiển thị ở permission dock
  (Review tab P6). Seam: BridgeEngine task state + dock đã có.
- **O2 — Verifier mặc định cho Swarm**: sau worker_done, verifier (model rẻ) chấm theo rubric trước khi
  tổng hợp; fail → re-dispatch có kèm feedback. Seam: P7 board + subagent.
- **O3 — Worktree isolation mode** (Orca/Antigravity): worker chạy trong git worktree riêng; merge winner.
  Cần API worktree trong dispatcher (repo có skill `using-git-worktrees` làm mẫu).
- **O4 — Inbox chuẩn hoá**: `worker_done` / `heartbeat` / `question` như Orca — map vào event types có sẵn
  của bridge để UI P6 hiển thị đồng nhất.
- **O5 — Eval per-run** (ADK): mỗi Run lưu kịch bản input→output→rubric; chạy lại keyless bằng llm-replay
  (seam snapshot có sẵn) để đo chất lượng coordinator.

## 3. Vệ binh kiến trúc — cái KHÔNG làm (chốt từ 3 nguồn)

- Không theo "bring your own CLI agent" của Orca làm lõi (Axioren có runtime riêng; CLI agent = 1 executor trong
  universal executors, không phải toàn bộ mô hình).
- Không đưa Python framework (AutoGen/LangGraph/CrewAI) vào runtime — chỉ mượn pattern.
- Không bỏ durability: mọi upgrade phải đi qua session log (Model-visible ⟺ logged) — khác Orca (không có
  event journal) và khớp ADR-001.

## 4. Lộ trình thực thi (thứ tự, mỗi mục 1 PR có test)

| # | Việc | Seam | Ưu tiên |
|---|---|---|---|
| D1 | llm-failover default-on cho profile web | bundle web-app + snapshot mới | CAO |
| O1 | Decision gates trong BridgeEngine + dock | BridgeEngine, P6 Review | CAO |
| O2 | Swarm verifier role | P7 board, subagent | CAO |
| D2 | Architect/editor mode | agent preset + agent-loop | TRUNG |
| O4 | Inbox message types chuẩn | bridge events + P6 UI | TRUNG |
| O3 | Worktree isolation cho worker | dispatcher + git worktree | TRUNG |
| D3 | Auto-verify sau edit | dispatcher + workspace lint/test | THẤP |
| O5 | Eval per-run | llm-replay + snapshot | THẤP |
| boost/teamwork presets | goal + dispatcher | THEO P6 |

## 5. Dev Note

- Mọi mục đều có seam sẵn trong repo; không mục nào yêu cầu đổi agent-loop core ngoài D2 (notice đã có sẵn
  qua model-selection).
- Bằng chứng chất lượng direct-mode sau contract mới: `audit/ui-p6/ambiguous-reply-fix.md` (GLM hỏi lại đúng
  ngữ cảnh, không bịa).
