# PHASE 0 — Capability Ownership Matrix (AXIOREN Master Goal 2026-11-22)

Baseline: HEAD `1675e9ed` (tree sạch ở extensions/, chỉ stray lockfile untracked). Regression baseline: bridge suite **233/233** (13:05 hôm nay), Playwright ladder **10/10** (12:52 hôm nay) — cả hai trên HEAD hiện tại.
Phạm vi kiểm chứng: source đã đọc/chạy trực tiếp trong session (engine/store/command-plane/dispatcher/adapter-registry/client.js, observability commits, E2E ladder, live NIM acceptance 15/15).

## Ma trận sở hữu năng lực

| Domain | Current owner | Source | Real capability (đã chứng minh) | Gap so với goal | Action | Test |
| --- | --- | --- | --- | --- | --- | --- |
| Goal/task lifecycle transitions | BridgeEngine.setTask + `contract.js` canTransition | `src/contract.js`, `src/engine.js` | Transition hợp lệ bắt buộc qua MỘT cửa; terminal verdict một lần; journal event kèm from/reason | Goal enum thiếu PLANNING/WAITING/REVIEWING; task thiếu READY/ASSIGNED/WAITING_PERMISSION tách bạch (hiện gộp trong accepted/running) | Map vocabulary mục tiêu lên contract hiện có; chỉ version-hoá khi thật cần (đúng luật "không đổi schema hàng loạt") | Negative transition tests + P0 A06 |
| Canonical journal + projection | BridgeStore (events.jsonl append-only + state.json atomic) + foldEvents | `src/store.js` | Một writer, eventSeq monotonic, dedupe theo seq, rebuild deterministic (A01/A02 đã có test projection-recovery) | Corrupt-journal fail-closed (A10) chưa có test riêng; gap/replay xử lý out-of-order đã có (sort theo seq) | Thêm test journal hỏng → fail-closed; không viết store mới | P0 A01–A03, A10 |
| Command plane | `command-plane/plane.js` + ports `bridge-engine.js` | `src/command-plane/*` | Serialised pipeline: validate → authorize → durable requestId receipt → handler; lease/fence; expectedStateVersion refuser stale | — (KEEP) | — | command-http 7/7 + ladder 10/10 |
| Dispatch/admission | BridgeEngine scheduleReady + dispatchGate | `src/engine.js` | Gate journalled (`axio.dispatch.paused/resumed`), maxWorkers, dependency gating, adapter-disabled gate (G2) | — (KEEP) | — | E2E pause/resume + adapter-disable test |
| Universal dispatcher / single loop | DispatcherExecutor + AgentExecutionAdapter (G1) | `src/axio-dispatcher.js`, `src/dispatcher/*` | MỘT loop owner per attempt (LoopOwnerError), correlation runId/attemptId/executorId/modelRequestId/toolCallId/seq + sessionId (native), cancel end-to-end qua `task.cancel`, capability declarations fail-loud, usage UNKNOWN≠0 | — (G1 EXIT ĐẠT, live 15/15) | — | 233 suite + live acceptance |
| DSH worker runtime | DshExecutor spawn + engine onDshExit | `src/dsh-executor.js` | spawn fail-closed isolation, isAlive, supervisedStop terminal, worker.exit event + native sessionId, loop-owner trace | Worker lifecycle enum (STARTING/ACTIVE/IDLE/STOPPING/EXITED/LOST/UNKNOWN) chưa có contract — trạng thái suy từ pid/exit | P1 2.2: structured worker-state projection từ events hiện có; không suy từ stdout/ANSI | P0 A07/A08 crash-window tests |
| Hub executor | HubExecutor REST | `src/hub-executor.js` | Admission idempotent theo key, verdict từ Hub (bridge không chấm lại), subtask census | Usage chỉ khi Hub status phơi (UNKNOWN đúng luật) | — | recover.test.js TASK A suite |
| Permission/policy | policy.js (engine gate) + dispatcher Policy Engine + permissionChannel | `src/policy.js`, `src/dispatcher/policy-engine.js` | Gate TRƯỚC side effect; deny fail-closed; ask qua channel; approval per-call không tái sử dụng trái scope (D12) | — (KEEP) | — | D3–D5, D12, E3 ladder |
| Budget | task.budget + engine budgetExhausted/budgetCapability | `src/engine.js` | Admission gate trước dispatch; runtime hard stop trước call kế tiếp; UNKNOWN≠0; enforcement source ghi rõ | — (KEEP) | — | E4 + budget-enforcement.test |
| Recovery/reconcile | engine.reconcileDsh/reconcileHub/recoverOnBoot | `src/engine.js` | Bounded retry, fail-closed ambiguous write, ack side-effect từ đĩa, quarantine, supervised stop không retry | Crash-window A07 (write-trước-ack) + A08 (restart trong VERIFYING) có test recovery nhưng chưa đủ dạng crash-injection runtime | Thêm crash-injection tests (kill giữa verifying; kill sau write trước ack) | P0 A07/A08 + recover.test mở rộng |
| UI projection views | `src/orchestration-views.js` (server-side) + `lib/client.js` (hiển thị) | `src/orchestration-views.js` | Views dựng từ events (UNKNOWN law), replay `?seq=N` deterministic | UI polling `/orchestration` — chưa có client sync protocol (headSeq/subscribe/gap detect) | P1 2.1: thêm sync trên transport hiện có (eventSeq/`since` đã có), KHÔNG WebSocket service thứ hai | P1 B01–B04, B10 |
| Graph/Replay | GraphView + replay seq snapshot trong `lib/client.js` | `lib/client.js` | Cùng projection, seq=N không side effect, không node giả | Graph V2 two-level + interactions (pan/zoom/minimap/filter/keyboard) + grouping khi dense | P2: dựng từ cùng view-model builder | P2 C01–C10 |
| Apps Center | adapter-registry.js + AppsView (G2) | `src/adapter-registry.js` | Registry-driven, enable/disable/test thật qua command plane, health ≠ disabled, UNKNOWN phân biệt | Connection diagnostics sâu + connection-health enum (CONNECTED/DEGRADED/DISCONNECTED/RECONNECTING) | P4 5.1: thêm connection health dimension | P4 E01, E06 |
| Observability | `packages/experimental/axioren-observability` (G3, owner khác) | package src/service.ts + client panel | SQLite derived spans, hierarchical traces, rpc bounded polling, plugin off ≠ ảnh hưởng execution | Trace của live execution G1 (model/tool spans từ correlation ids G1) chưa nối (E02/E03) | P4: đưa correlation ids G1 vào span payload; không biến thành state owner | P4 E02–E05 |
| Direct Mode | DSH client (ui-conversation) + bridge model identity | DSH package + `lib/client.js` model picker | Composer, model picker, session, identity sau reload | Tool activity/permission control/usage ở Direct mức bridge (P3 4.2) | Đánh giá seam trước khi đụng DSH package | Direct smoke trong ladder |
| WGB reviewer loop | webchat-goal-bridge tool (ngoài product) | `E:/Workspace/Projects/webchat-goal-bridge` | Autonomous review loop | KHÔNG phải sản phẩm; đã STOP (b_mwrahxt9_j1f5ni) để bảo đảm ONE ACTIVE WRITER | Giữ stop trong suốt master goal | — |

## Kết luận Phase 0

- **KEEP:** journal/projection, command plane, dispatch/admission, dispatcher loop (G1), permission, budget, Apps registry (G2), Observability store tách biệt (G3).
- **ADAPT (có test):** vocabulary state (map trước, thêm sau), worker lifecycle từ events hiện có, UI sync protocol trên transport sẵn có, Graph V2 từ cùng projection.
- **Một authoritative owner mỗi domain** — không phát hiện domain nào có hai nguồn cạnh tranh tại HEAD này (G1 đã khép single loop; Observability là derived store).

## P0 EXIT — PASS (cập nhật round 2, commits `c0ce7f48` + `cfa5955b`, suite 239/239)

| Acceptance | Bằng chứng |
| --- | --- |
| A01 rebuild ×2 giống nhau | `test/state-invariants.test.js` (order-independent deepEqual) |
| A02 duplicate không double-count | state-invariants (exactly-once) + conflicting seq fail-closed trên đĩa |
| A03 gap/out-of-order theo contract | noncontiguous seq refused (`event-log-invalid`); torn-tail = event chưa commit (contract mới có test) |
| A04 duplicate command không side effect | acceptGoal idempotent + command-plane requestId receipts (command-http duplicate test) |
| A05 stale stateVersion/fence từ chối | command-http: stale expectedSeq → 409 trước khi ghi |
| A06 terminal verdict một lần + illegal transition bị chặn | **NEW**: engine.setTask từ chối accepted→done / done→running / done→verifying với structured error, status không đổi; goalVerdict precedence pinned; verdict-issued once (recover.test) |
| A07 crash write-trước-ack | recover.test 'CA CHÍNH' + hash-mismatch fail-closed + journal.test real subprocess crash phases (before/after-fsync/checkpoint) |
| A08 restart trong VERIFYING không duplicate worker | lifecycle-remediation: restart-at-verifying tái dùng baseline, file mtime không đổi, dsh.calls giữ 1; quarantine paths |
| A09 UI counters khớp projection | orchestration-views tests + census relation + ladder assertions |
| A10 corrupt journal fail-closed | corrupt middle line + orphan snapshot refused; torn tail là trường hợp duy nhất được recovery (có diagnostic) |

**P0 EXIT: PASS** — crash tests (real subprocess + kill flows) và invariants đã có, đúng tiêu chí exit. Phase kế tiếp: **P1 Live Runtime & State Delivery** (client sync protocol trên transport hiện có: eventSeq/`since` đã có ở store + `/orchestration?seq=N`).

## P1 — Live Runtime & State Delivery (bắt đầu round 3, commit `0a47dfd5`, suite 240/240 + ladder 10/10)

| Hạng mục | Trạng thái |
| --- | --- |
| Client sync protocol | **ĐÃ LÀM**: orchestration store poll `/events?since=<headSeq>` (rẻ — chỉ đọc journal); rỗng + head không đổi ⇒ idle (không refetch projection — B08); có event mới ⇒ fetch full projection từ server (projection owner duy nhất — client không fold); gap (head nhảy) ⇒ snapshot thay thế toàn phần là reconciliation an toàn |
| Connection states trung thực | **ĐÃ LÀM**: `data-axio-connection` = connected/reconnecting/disconnected trên header workspace (role=status); mất kết nối GIỮ last-good data, backoff 1s→10s (B03/B10 nền) |
| Server | `/events?since=` trả `headSeq` kèm events (gap detection); route test pin since=head/0/beyond |
| Bug bắt được khi E2E | Nhánh idle bỏ qua lần fetch projection ĐẦU TIÊN khi journal rỗng lúc boot ⇒ composer disabled vĩnh viễn — sửa: initial snapshot vô điều kiện |
| Còn lại P1 | B05 worker crash hiển thị (cần scenario crash trong ladder); B07 stop-wait-exit đã có; đo event delivery delay (P5 perf); B04 out-of-order delivery (client áp theo headSeq monotonic — cần test scenario riêng) |

## P2 — Graph V2 (bắt đầu round 4, commit `5cb8e05b`, suite 243/243 + ladder 10/10)

| Hạng mục | Trạng thái |
| --- | --- |
| Two-level model | **ĐÃ LÀM**: `buildGraphV2(events, {uptoSeq})` trong orchestration-views — Level 1 (Goal → Router → Executor → Verify → Review → Verdict) + Level 2 per-task (model/provider/usage, tool calls kèm modelRequestId + permission outcome, artifact, verify, review); tool calls bounded (12) |
| Chỉ events thật (C06) | Mọi node gắn seq event thật; không route.decided ⇒ KHÔNG node router; không dispatched ⇒ không task detail (test pin) |
| Deterministic + replay (C04) | Cùng events ⇒ cùng model bất kể thứ tự input; `uptoSeq=N` = tập con đúng của live; /orchestration trả `graphV2` theo usedEvents (live/replay cùng builder — 3.5) |
| Client | Tab Graph có toggle **Canvas (mặc định round này — ladder giữ nguyên) / Overview (V2)**; V2: flow stages + Level-2 detail (KeyVal + tool list); click task → Inspector (C03) |
| Còn lại P2 | V2 interactions còn lại (minimap, keyboard navigation expansion — chips đã focusable, screen-reader list có sẵn role=list) — C05 ✓ mới; Scenario C concurrent workers (PARTIAL nếu isolation chưa nghiệm thu) |

## P4 E02 — chẩn đoán chính xác (round 11, probe `probe-boot.tmp.mjs`)

| Bước | Kết quả đo được |
| --- | --- |
| Plugin mount trong harness | ✓ (file: dep + junction + bundle row; service khởi tạo trong host — host không crash, 0 console error) |
| Boot wire `__DSH_BOOT__.entries` | ✗ **KHÔNG có row** cho `@deepseek-ai/dsh-axioren-observability` — host publish client rows cho dsh built-ins (43+ rows dạng `plugins/??<pkg>/client.js&rev=`) nhưng bỏ qua experimental out-of-tree package |
| Client bundle URLs | 4 candidate paths đều **404** (`/plugins/@deepseek-ai/.../client.js` v.v.) |
| Kết luận | Service-side ✓ (E04/E06 evidence đứng); **client-side pipeline là gap**: host client-modules manifest publisher chưa bao gồm experimental plugin ngoài web artifact set. Đây là host-side change (publisher scan profile bundles có dsh.client declaration), không phải lỗi của plugin |
| Handoff | Bước tiếp: host publisher đọc `dsh.client` declaration từ profile bundles (kể cả out-of-tree) → publish row + serve bundle từ package `exports['./client']`; sau đó E03 correlation đã sẵn sàng (sessionId trong Graph V2) |
| Round 12 disk-check | Mount ĐÚNG trên đĩa: manifest bundles có `@deepseek-ai/dsh-axioren-observability`, dep `file:` trỏ đúng package, junction tồn tại; patch layer chỉ có bridge row (plugin's own patch do launcher áp). web.log chỉ có URL — không log lỗi load. Kết luận: loader entry của plugin hoặc fail-to-load hoặc bị skip trong host thật (`entry.fiber === undefined`/disabled trong processOne) — diagnostic tiếp theo cần host loader diagnostics hoặc plugin-manager inventory cho entry `@deepseek-ai/dsh-axioren-observability` (surface G3) |
| **Round 16 (REVIEW-14 follow-up) — E02-A ĐÓNG** | `bc35dea4` + commit trước: classifier map bridge journal events → spans với G1 correlation thật (goalId/taskId/runId/sessionId/executor/model/provider/usedTokens); `BridgeEventSpanData` vào union; KHÔNG parent/child giả; missing fields = 'unknown'. **Composition test 4/4** (real Loader): 3 events traceable → 3 spans correlation đúng, non-traceable → 0 span. A1–A6 acceptance đạt ở tầng composition |
| **E02-B delivery (2 kênh)** | (1) Bridge broadcast `ctx.emit('axio:journal-event', …)` + listener `{global: true}` — verified qua Loader composition diagnostic (sibling emit → global listener nhận ✓). (2) `BridgeJournalPoller` đọc trực tiếp canonical `events.jsonl` (derived telemetry đọc nguồn; sequence-tracked, torn-tail tolerant, fast-forward khi start). Harness: boot-profile insert row enabled:true (merged insert block) + 2 junctions |
| **Bug thật phát hiện thêm (d7327472)**: memory-only mode (không storagePath) — collector flush XÓA spans (writeBatch no-op) → rpc chỉ thấy queue 1s → mọi query sau flush = 0. Fix: bounded in-memory retention + readSpans/querySpans đọc qua nó; composition test 5/5 (span sống qua nhiều chu kỳ flush). Đây là bug plugin thật, không chỉ harness |
| **E02 còn lại (handoff host-loader)** | Constructor của service KHÔNG chạy trong web host thật dù: composition đúng trên đĩa, module import OK từ profile (verify trực tiếp), bundle list đủ, rpc 200-trước-đây thực ra là envelope rỗng (misleading). Cần host-loader session với live-process introspection. Tất cả tầng dưới (unit + composition + Cordis plumbing) đã chứng minh hoạt động |

## P3 — Product UI/UX acceptance (round 10, commit `f86bb97a`, suite 246/246)

| Acceptance | Bằng chứng |
| --- | --- |
| D01 Dark/Light 1366/1600/1920 | `audit/ui-redesign/master-goal-p3-audit/` — 51 captures Dark/Light trên bundle HIỆN TẠI (gồm Graph V2) |
| D02 narrow 450px usable | audit check PASS (inspector stacks under main) |
| D03 accessible names | **unnamed 0** trên 2.728 text nodes (detector đầy đủ WCAG accname) |
| D04 contrast AA | **0 failures**, worst 5.21:1 |
| D05 hit targets | **0 small targets** — audit tự bắt lỗi của chính mình (filter select 75×21) và đã sửa (`min-height 28px` theo design token) |
| D06 Direct Mode | ladder: Direct composer + draft-preserve PASS |
| D07 navigation | ladder seven-tabs: 10 tabs + view visibility per tab PASS |
| D08 Inspector context | 26/26 click-through + ladder V2 inspector routing PASS |
| D09 command receipt feedback | command-http: durable receipts + ack surfaces (goal ack, adapter ops) PASS |
| D10 no fake buttons/status | Apps surface-driven (không nút configure/add/reconnect); UNKNOWN law đúng |

**P3 EXIT: PASS trên bundle hiện tại** — measurement harness tự bắt regression của chính feature mới (Graph V2 filter) và vá trong cùng round.

## P2 cập nhật round 6 (commit `07d3b28c`, ladder **11/11** với NIM live, suite **245/245**)

| Hạng mục | Trạng thái |
| --- | --- |
| C05 recovery edges | **ĐÃ LÀM**: recovery block trong task detail (interrupted/recovering/reconciled counts + lastReason + seq) + self-edge kind 'recovery' — CHỈ khi có evidence; không recovery ⇒ không edge/block giả (test pin cả hai chiều) |
| Filter by state | **ĐÃ LÀM**: select All/Running/Done/Failed/Blocked lọc task chips (accessible: label + select); stage rỗng tự collapse |
| Ladder hội tụ live | V2 test dùng `expect.poll` chờ chi tiết phản ánh snapshot cuối (running → done + model NIM) — trạng thái running ngắn là hành vi đúng của live sync (B10 convergence), không phải race cần giấu |
| Còn lại P2 | Minimap, keyboard expansion; Scenario C PARTIAL; P3 premium UI/UX |

## P2 cập nhật round 5 (commit `2dc341b3`, ladder **11/11**, suite 244/244)

| Hạng mục | Trạng thái |
| --- | --- |
| V2 là default | **ĐÃ LÀM**: tab Graph mở trên Overview (V2); Canvas một click (ladder cũ cập nhật click Canvas tường minh) |
| Scenario B (C02/C08) | **ĐÃ LÀM** (deterministic): goal 3 phần `dependsOn` thật — done events đúng thứ tự a→b→c, cả 3 VERIFIED với artifact khai báo; Graph V2 gộp 3 task dưới MỘT executor node + per-task tool-call details |
| E2E V2 (ladder) | **ĐÃ LÀM**: flow 6 stage mang marker goal; executor chip = executor thật; click task chip CỦA goal (pin theo goalId) mở Level-2 detail với model NIM live (`z-ai/glm-5.3-flash`, nvidia-nim) + route Inspector (C03) |
| Bug sửa en route | Task chip pass object vào `onOpenNode` (kỳ vọng raw id) ⇒ Level-2 không resolve — sửa; sync store thêm fetch timeout 8s (hung fetch không được kẹt vòng sync); workspace expose `data-axio-head-seq`/connection-state diagnostics |
| Còn lại P2 | Minimap/filter/keyboard navigation; Scenario C (PARTIAL); P3 premium UI/UX |
