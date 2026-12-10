# CORE-REFACTOR-PLAN — Lộ trình biến lõi thành Axioren provider-neutral

Ngày: 2026-12-09 · Tổng hợp từ 3 báo cáo subagent + nghiên cứu 9 harness ngoài
Nguồn: `k1-agent-loop-map.md` (K1), `k2-k3-session-loader-map.md` (K2+K3), `orchestrator-impl-research.md` (K3-orch),
`HARNESS-RESEARCH-2026-12-09.md`, `core-readiness.md`.

## 0. Nguyên tắc bất di bất dịch (từ K1/K2 — vi phạm = hỏng durability/replay)

1. **seq = log.length, contiguous-from-0** — mọi backend/migration dựa vào đó.
2. **Append-only log** — compaction là shadow-at-surface, không sửa log.
3. **Freeze rule** — request frozen tại dispatch; đổi model/section chỉ hiệu lực step kế tiếp.
4. **Whole-value projection event** — event mang state mang trọn post-change state.
5. **Format constants** (codec, frame layout, generation names) — đổi = migration mới.
6. **vendor/cordis** — chỉ sửa qua quy trình B/U/P log trong `vendor/README.md`.
7. **Model-visible ⟺ logged** — mọi thay đổi prompt phải qua snapshot pin.

## 1. Hiện trạng đã xác nhận (3 báo cáo)

- **Provider coupling trong core = 0** (K1 mục 5, core-readiness mục 2): loop chỉ biết `{provider, model}` opaque;
  seam duy nhất chạm llm service là `ctx.llm.prepareCall()`; failover/retry là plugin trên `agent/request-error`.
- **Orchestrator gaps lớn nhất** (orchestrator-impl-research bảng 20-gap): (a) không có dispatch identity,
  (b) worktree không có enforcement, (c) không có decision gate; mạnh hơn mẫu tham chiếu ở CAS revision +
  durability barrier + "child's log is authoritative".
- **Đã ship trong phiên**: `llm-failover` plugin (opt-in), `harness:interaction` section, identity rename.

## 2. Lộ trình giai đoạn

### GIAI ĐOẠN 0 — Đã hoàn thành (phiên này)
| Hạng mục | Seam | Test |
|---|---|---|
| Identity rename model-visible | `system-prompt/src/index.ts:519` + 113 sidecar | system-prompt 162/162 |
| `harness:interaction` section | `SECTION_ORDERS.HARNESS_INTERACTION: -900` | agent-loop 548/548 |
| `llm-failover` plugin | `agent/request-error` waterfall | 14/14 + coverage 100% |
| Click bug fix | `TerminalGuide.module.css` | ui-sidebar-terminal 71/71 |

### GIAI ĐOẠN 1 — Provider-neutral cleanup + orchestrator seams (PHẦN NÀY)
| # | Việc | Seam | Test | Rủi ro |
|---|---|---|---|---|
| 1.1 | ✅ Launcher direct-mode override gent-default-model → nvidia-nim/glm-5.3-flash khi có NENE_KEY_NVIDIA (boot-verified); base bundle giữ deepseek-official làm fallback khi không có NIM key | `packages/core/*/tests`, `agent-default-model` | focused tests | Thấp |
| 1.2 | **Dispatch ledger** (orchestrator đề xuất 1): `SubagentActivationSpec.dispatchId?` + `SubagentResult.taskId?/dispatchId?` + team action `settle_attempt` | `subagent/src/types.ts`, `agent-team/src/types.ts`, `task-board.ts` | unit: settle-only-active-dispatch, stale-result-rejected | Trung (fields optional, không đổi contract cũ) |
| 1.3 | **Decision gate** (đề xuất 2): `TeamGateSnapshot` + events `team/gate`/`team/gate/resolved` + actions `gate_create`/`gate_resolve` (first-resolution-wins) + tool `ask_lead`/`resolve_gate` | `agent-team/types.ts`, `task-board.ts`, `tool-agent-team/index.ts` | unit: first-resolution-wins, answer_conflict, gate-blocks-task | Trung |
| 1.4 | ✅ Bản đồ core K1/K2/K3 đã lưu: k1-agent-loop-map.md, k2-k3-session-loader-map.md, orchestrator-impl-research.md | audit/ | — | — |

### GIAI ĐOẠN 2 — Orchestrator enforcement + auto-assist (kế tiếp)
| # | Việc | Seam | Nguồn học |
|---|---|---|---|
| 2.1 | Worktree isolation có enforcement 4 tầng cho subagent | `subagent/types.ts`, `manager.ts`, `out-of-process.ts` | Claude worktrees (K3-orch mục 16) |
| 2.2 | Handoff metadata + input filter | `subagent/types.ts`, `child-agent.ts`, `tool-subagent` | OpenAI handoffs |
| 2.3 | Architect/editor mode (planner ≠ executor model) | agent preset + `installModelSelection` notice | Aider |
| 2.4 | llm-failover default-on cho profile web | `bundle/web-app/cordis.patch.yml` + snapshot mới | Claude availableModels |

### GIAI ĐOẠN 3 — Durability + eval (sau khi 1-2 ổn)
| # | Việc | Seam | Nguồn học |
|---|---|---|---|
| 3.1 | Pending writes + durability mode `sync/async/exit` | `agent-team/journal.ts` | LangGraph |
| 3.2 | Checkpoint-per-step (giải 3 hardcoded assumption K1.8.3) | K1 mục 7.3 các state in-proc | ADK checkpoint |
| 3.3 | Eval per-run keyless | llm-replay + snapshot | ADK |

### RÀO CẢN (đọc K1 mục 7 + K2 mục 6 trước khi làm mọi mục)
- K1: `frozenMessages`/`markAgentLoopRequest` WeakSet, `requestHeaderLogged` instance-state, thứ tự
  projection-register trước setFactory, `installModelSelection` cần prepend.
- K2: surface.ts browser-safe + validate-before-mutate; compaction adjacency contracts; projection
  whole-value/same-reference/stateVersion rules; seq contract.
- Loader: mọi thay đổi hành vi đi qua 7 seam (resolver interception, builtins override, subclass,
  patch layers, event seams, registry seams, resolve helper) — KHÔNG sửa vendor src.

## 3. Định hướng dài hạn ("sản phẩm riêng trên kiến trúc engine")

- Giữ kiến trúc engine (Cordis DI + session journal + waterfall seams) làm nền — đã chứng minh mạnh hơn
  mẫu tham chiếu ở durability.
- Đổi toàn bộ **mặt sản phẩm**: tên, identity, default profile, docs, examples (đã làm phần lớn).
- Mỗi harness-pattern mới học được = 1 plugin/section trên seam có sẵn, KHÔNG sửa core trực tiếp
  (pattern đã chứng minh: llm-failover không sửa loop, harness:interaction không đổi persona).
- Vendor sync: các B/U/P log trong vendor README giữ nguyên; Axioren-specific behavior nằm ở seam ngoài vendor.
