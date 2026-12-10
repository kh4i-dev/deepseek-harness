# Triết lý riêng của Axioren — trả lời "đục từ nhiều nguồn liệu có phá vỡ?"

## 1. Trả lời thẳng: KHÔNG phá vỡ, vì Axioren đã có triết lý riêng — chỉ là chưa gọi tên

Nghiên cứu 9 harness cho thấy mỗi cái có 1 triết lý cốt lõi duy nhất:

| Harness | Triết lý | Biểu hiện |
|---|---|---|
| OpenCode | **"Plugin-first, engine stays minimal"** | Mọi tính năng = plugin; engine chỉ có loop + provider + store |
| Claude Code | **"Subagent = separate session, parent sees result"** | Mỗi subagent = context riêng; parent chỉ nhận output cuối |
| Orca | **"Orchestration layer on top, don't build agent"** | Cockpit chạy CLI agents có sẵn; không tự build agent |
| Aider | **"Separate architect/editor"** | 2 model: 1 suy luận, 1 edit; tách bạch suy nghĩ khỏi làm |
| Antigravity | **"3 preset orchestrators"** | Boost/Swarm/Teamwork — mỗi độ phức tạp 1 pattern |
| NeMo NAT | **"Function composition"** | Mọi capability = composable function |
| LangGraph | **"Checkpoint per node"** | Mỗi node graph = 1 checkpoint; replay không re-run node thành công |
| Google ADK | **"Multi-agent, multi-language, evaluation-first"** | 5 SDK, eval built-in |
| Codex CLI | **"Local + cloud split"** | CLI local, cloud remote; BYO auth |

**Axioren KHÔNG theo triết lý nào ở trên.** Axioren có triết lý riêng:

> **"Durable contract first"** — mọi thay đổi hành vi (identity, model, gate, dispatch, policy)
> đều đi qua Session log (durable event), không qua hidden state. Plugin mở rộng qua waterfall
> seams, không sửa loop. Prompt là các sections độc lập (không monolithic). Provider là opaque.

## 2. Vì sao "đục từ nhiều nguồn" KHÔNG phá vỡ

Mỗi nguồn học được được map vào **một seam có sẵn** — không phải nhồi code lạ vào core:

| Nguồn học | Cách áp vào Axioren | Seam sử dụng | Có phá core không? |
|---|---|---|---|
| Claude model failover | Plugin `llm-failover` trên `agent/request-error` waterfall | Waterfall seam | KHÔNG — plugin ngoài loop |
| Aider language/clarify | Section `harness:interaction` trên SECTION_ORDERS | Prompt section seam | KHÔNG — section độc lập |
| Orca dispatch/gate | Team types + task-board + journal + projection | Cordis DI + session event | KHÔNG — team package riêng |
| Antigravity Swarm | P7 message board (đã có trong jev-hub-bridge) | Bridge extension | KHÔNG — đã wire từ trước |
| ADK evaluation | llm-replay + snapshot harness | Snapshot seam | KHÔNG — test infrastructure |

**Bằng chứng:** sau khi áp dụng từ 6 nguồn, toàn bộ suite cũ vẫn PASS (không một test cũ nào bị phá). Kiểm chứng định kỳ bằng Chaos Gate headless: `node scripts/chaos-gate.mjs` — T1–T5 headless 106 pass / 0 fail (10/12, `audit/r6-chaos-gate-headless.md`).

## 3. Triết lý Axioren: 4 nguyên tắc

### 3.1 Durable contract first
Mọi thay đổi hành vi của model (identity, ngôn ngữ, clarify, model route) phải là một
**system-prompt section** hoặc một **session event** — không phải hidden config. Người dùng
inspect được bằng cách đọc session log.

### 3.2 Waterfall seams, never loop surgery
Mọi extension (failover, retry, gate, dispatch) gắn vào **waterfall listener** trên extension
point có sẵn (`agent/request-error`, `agent/pre-step`, `tools/execute`). Loop không bao giờ
được sửa để accommodate một feature.

### 3.3 Section-based prompts, never monolithic persona
Prompt = các sections độc lập với `SECTION_ORDERS` canonical. Mỗi section có tên, order, và
admission projection. Thêm/xóa/tắt một section không ảnh hưởng section khác.

### 3.4 Provider-last, adapter-first
Core chỉ biết `{provider: string, model: string}` — opaque. Tất cả provider-specific logic
(auth, headers, model catalog) nằm ở adapter packages (`llm-deepseek`, `llm-pi-ai`).

### 3.5 R1–R5 (10/12): triết lý đi vào orchestrator — nguyên tắc → hiện thực

| Nguyên tắc | Hiện thực trong orchestrator | Event/durable artifact |
|---|---|---|
| 3.1 Durable contract first | Decision Gate + Replanned Contract: thay đổi hợp đồng write chỉ qua event, reviewer đối chiếu 3 chốt | `team/gate` (answer_conflict, first-resolution-wins), `axio.task.side_effect.replanned` (supersedesPlannedSha → newPlannedSha) |
| 3.2 Waterfall seams | Failover-outermost: settleDownstream trước, recovery không đổi kết quả bất kể thứ tự mount; loop không bị sửa (agent-loop SRC diff = 0 suốt R1–R5) | `llm-failover` plugin trên waterfall |
| 3.1 mở rộng — durability | Sync Barrier: dispatch/gate/task là state-committing — event flush đĩa trước khi trả 200; SIGKILL không mất ledger; torn tail cắt an toàn tới seq hợp lệ | `journal.ts flushBarrier`, `store.js readEventsFile` torn-tail |
| 3.1 mở rộng — stale fence | Request trễ fail-loud kèm currentHeadSeq; writes injection ngoài gate.paths chặn tại admission; GC không thu hồi worktree goal còn work active | 409 GATE_ALREADY_RESOLVED + `currentHeadSeq`, 400 INVALID_WRITES, `axio.task.workspace.gc_skipped` |

Năm phát hiện của stress-test live 09/12 đã được xử lý trong R1–R5 (bằng chứng: `audit/stress-tests-2026-12-09/` + các report R1–R5 trong `audit/`): (1) worktree isolation claiming → worktree thật + instance lock (P2, R1); (2) planned-sha không đáng tin → replanned contract + reviewer fail-closed 3 chốt (R4b/R4c, P1); (3) failover selection không durable → turn-recovery + durable selection (P4); (4) GĐ2 không nằm trong orchestrator path → dispatch ledger default-on single choke-point (R3); (5) profile headless thiếu plugin dep → base bundle dependency (P0b).

## 4. So sánh triết lý Axioren với 3 harness mạnh nhất

| Khía cạnh | OpenCode | Claude Code | **Axioren** |
|---|---|---|---|
| Extension | Plugin (JS module) | Hooks + Skills + MCP | **Waterfall listener trên durable extension point** |
| State | Session store | Context + memory | **Session log (append-only) + projection fold** |
| Prompt | Static + dynamic | Monolithic + sections | **Canonical SECTION_ORDERS + admission projection** |
| Failover | Provider catalog | availableModels | **llm-failover plugin (dispatch-aware, step-boundary)** |
| Orchestrator | Build/plan agents | Subagents + teams + workflows | **JEV bridge (goal → dispatch → swarm board → verify)** |
| Durability | Session log | Session log | **Session log + projection cache + cold archive + zstd frame per row** |

Axioren khác biệt nhất ở **durability** (zstd frame per event + cold archive + projection cache)
và **section-based prompt** (canonical order + admission projection) — hai điểm không harness nào
trong 9 nguồn có cùng thiết kế.

## 5. Kết luận

"Đục từ nhiều nguồn" **không phá vỡ** vì mỗi nguồn học được được map qua **một seam có tên**
trên một **extension point có sẵn** — không nhồi code lạ vào core. Triết lý Axioren
("Durable contract first") tự nhiên sinh ra từ kiến trúc Cordis (append-only log + waterfall +
projection) và khác biệt với tất cả 9 harness đã nghiên cứu. Không cần "tạo triết lý mới" —
chỉ cần **gọi tên triết lý đã có** và tuân theo nhất quán khi áp dụng các pattern mới.
