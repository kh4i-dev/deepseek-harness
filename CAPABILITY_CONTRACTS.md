# AXIOREN — CAPABILITY CONTRACTS

> **Tài liệu này là MỘT nguồn sự thật cho**: từ vựng trạng thái + quy ước bằng chứng; hợp đồng trạng thái từng capability (KEEP DSH K1-K10, ADAPT FROM HUB A1-A10); hợp đồng seams S1-S3; năm cấm dual-owner; quy tắc một nguồn PoC.
> Bảng phân tích gốc: `AUDIT:DSH_HUB_CAPABILITY_MATRIX.md` (2026-11-15) + `AUDIT:JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15.md`. Tài liệu này **không lặp phân tích**, chỉ chốt hợp đồng trạng thái cho AXIOREN.
> Không lặp: kiến trúc tổng thể → `ARCHITECTURE.md`; điều kiện chuyển từng nhóm → `MIGRATION_FROM_LEALIA_HUB.md`; gates → `ROADMAP.md`.

---

## Trạng thái nghiệm thu hiện hành

JEV-R-008 (`C:/Users/My PC/.codex/outputs/axioren-r008-20261115-170013/REPORT.md`) là đối chiếu current implementation với audit P1. Bridge admission/DAG, canonical journal, complete workspace inventory và CLI authority được triển khai trong `extensions/axioren-orchestrator`; [README của bridge](extensions/axioren-orchestrator/README.md) sở hữu semantics, cấu hình và giới hạn. Các bảng baseline bên dưới mô tả phạm vi migration; không dùng dòng trạng thái cũ làm bằng chứng rằng dispatcher/NIM reviewer đã nối vào host, hoặc GUI/remote đã hoạt động. Modeled execution, real executor effects, MODEL-LIVE và DESKTOP-LIVE là các mức khác nhau.


## 1. Từ vựng trạng thái và quy ước bằng chứng

### 1.1 Status (áp dụng cho toàn bộ 7 docs)

| Status | Nghĩa |
| --- | --- |
| **KEPT-AS-IS** | Năng lực đã có trong fork baseline DSH `39163dd3...` và quyết định giữ nguyên, không sửa |
| **PROTOTYPE** | Đã có bản dựng chạy được trong AXIOREN nhưng chưa qua gate nghiệm thu |
| **PLANNED** | Đã chốt hợp đồng/ý định; **CHƯA có code trong AXIOREN** (code tham chiếu có thể tồn tại ở nền DSH hoặc ở Lealia-HUB) |
| **VERIFIED** | Đã qua gate nghiệm thu runtime với bằng chứng theo `ROADMAP.md` |
| **RETIRED** | Đã quyết không dùng nữa |
| **unknown** | Chưa đủ thông tin để xếp status — phải ghi rõ, không được mặc định là "không có" |

### 1.2 Quy ước bằng chứng

- Đường dẫn **không prefix** = file trong repo AXIOREN này (baseline DSH `39163dd3...`).
- `HUB:` = `E:\Tools\Lealia-HUB` (read-only reference; KHÔNG sửa).
- `AUDIT:` = `E:\Tools\Lealia-HUB\docs\audit\` (doc đã commit trong Lealia-HUB `bee6c7f` hoặc đang chờ review — ghi rõ khi biết).
- **"✓ đã soát"** = lần này (2026-11-15, worker axioren-docs) tự đọc trực tiếp file:dòng và khớp với claim.
- **"matrix/research"** = trích dẫn từ AUDIT (đọc mã 2026-11-15 ~01:19-01:45 bởi jev-next-research); đã ghi nguồn file:line ở đó, **chưa soát lại dòng cụ thể lần này**.
- Mức tin (thừa hành AGENTS §2 của Lealia-HUB): observed (tự chạy/tự đọc) · đọc-mã (đọc nguồn, chưa chạy) · derived (quy tắc rõ từ observed) · inferred (suy đoán có cơ sở, có thể sai) · unknown / "chưa đo".
- **Luật cứng**: không tuyên bố capability đã có khi nó chỉ là kế hoạch; không biến unknown thành false.

### 1.3 Tổng hợp trạng thái tại commit này

| Nhóm | Số lượng | Status |
| --- | --- | --- |
| KEEP DSH (§2) | 10 | KEPT-AS-IS (runtime: đã đo ở mức slice GATE 0-2) |
| ADAPT FROM HUB (§3) | 10 | 7 PLANNED + **3 PROTOTYPE** (A4/A5/A7 nối trong slice `axioren-orchestrator` — GATE 2, runtime PASS R1/R2/R3) |
| Seams (§4) | 3 | S1 PROTOTYPE (dùng ở GATE 1-2) · S2/S3 PLANNED (S3 PLANNED-DEFERRED) |
| VERIFIED / PROTOTYPE | 3 PROTOTYPE | A4/A5/A7 — VERIFIED ở mức slice GATE 2 (evidence `extensions/axioren-orchestrator/evidence/`); gate full-capability theo ROADMAP chưa chạy ⇒ chưa VERIFIED |

---

## 2. KEEP DSH — nền sản phẩm (giữ nguyên, không viết đường thứ hai)

> Bảng gốc: AUDIT matrix §A. "Điều kiện" = cái phải đúng để năng lực này hữu dụng cho AXIOREN.

| # | Capability | Evidence | Status | Điều kiện / ghi chú |
| --- | --- | --- | --- | --- |
| K1 | Chat/composer + queue semantics (`queue`/`steer`) | `submission-settings.ts:12` `BUSY_ENTER_BEHAVIORS` (matrix) | KEPT-AS-IS | Semantics khớp acceptance G2; UI nền G5 |
| K2 | Session workflow + persistence JSONL (migrations v0→v4) | `packages/bundle/base/cordis.patch.yml:138-141` ✓ đã soát (root `dshHomePath('sessions')`); storage/lease/migration (matrix) | KEPT-AS-IS | KHÔNG đổi persistence; cô lập qua `DSH_HOME` |
| K3 | Inbox next-turn/next-step + QueueDock | `core/agent/types.ts` InboxState, `QueueDock.tsx` (matrix) | KEPT-AS-IS | KHÔNG dựng hàng chờ song song ở control plane (cấm §5.1) |
| K4 | Tools (bash/pwsh, fs, web, skill, todo) + sandbox | `packages/core/tools` + `packages/shell`/`fs`/`web`/`skill`/`todo`, `packages/sandbox/*` (matrix K4) | KEPT-AS-IS | Dùng làm executor CLI/stdio; sandbox giữ policy phiên |
| K5 | Cordis plugin + patch layering + subagent registry | `apps/cli/reference/README.md:13-15` ✓ đã soát; `packages/subagent/subagent/src/index.ts:252-271` ✓ đã soát | KEPT-AS-IS | **Giao diện nối seam S1/S2** — mọi năng lực mới đi qua đây, không fork bundle base |
| K6 | Settings namespaced + optimistic revision | `packages/api/settings-controller` `types.ts:22-38` (matrix) | KEPT-AS-IS | Thêm namespace riêng của AXIOREN khi cần (PLANNED); không map ngược `/v1/config` Hub |
| K7 | Workspace (read bounded + live watch) | `packages/workspace` + workspace-controller (matrix) | KEPT-AS-IS | Worktree của **run** do control plane quản (A3) — không nhầm hai phạm vi |
| K8 | Model selection + token metering | `packages/llm/*` (matrix); `packages/llm/token-meter/package.json:3` ✓ đã soát (`ctx.tokenMeter`) | KEPT-AS-IS | NIM cấu hình được: observed-đọc-mã; **NIM chạy thật: unknown tới G0 turn thật** |
| K9 | UI host/client + gateway transport + webserver auth | `packages/client/web` + `packages/api/gateway` (`stream-protocol.ts:7,234-258` — matrix) + host 11.947 l (matrix) | KEPT-AS-IS | Nền G5 redesign; không dựng framework UI thứ hai |
| K10 | Goal runtime **phiên** | `packages/goal/goal/src/runtime.ts:8` `GOAL_CHANGE_VERSION = 1` ✓ đã soát | KEPT-AS-IS | Goal phiên ≠ goal run (orchestration) — không gộp khái niệm (matrix K10) |

**Caveat chung**: "KEPT-AS-IS" nghĩa là *đã có trong baseline và giữ nguyên*; nó **chưa** là "đã nghiệm thu trên máy AXIOREN". Mỗi năng lực chỉ lên **VERIFIED** khi gate tương ứng (`ROADMAP.md` G0/G2) chạy nghiệm thu có bằng chứng — hiện tại **chưa đo**.

---

## 3. ADAPT FROM HUB — năng lực Hub đã nghiệm thu, đem về đúng chỗ

> Bảng gốc: AUDIT matrix §B. "Status trong AXIOREN" của toàn bộ bảng này là **PLANNED**: code hiện thực nằm ở Lealia-HUB, chưa nối vào AXIOREN. Điều kiện chuyển chi tiết: `MIGRATION_FROM_LEALIA_HUB.md` §4.

| # | Capability | Nguồn Hub (evidence) | Điểm nối DSH | Độ khó | Status trong AXIOREN | Ghi chú hợp đồng |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Hybrid orchestration (vòng điều phối duy nhất) | `HUB:hub/src/application/orchestrator.js` 1.100 l — LUAT header :1-12 ✓ đã soát; retryBudget :171, goal-per-run :192 (matrix, chưa soát lại dòng); `decision/` (matrix) | Subagent registry K5 hoặc REST bridge (seam S1) | M (expose) / L (port) | PLANNED | MỘT vòng điều phối cho một run; không viết lại ở adapter/CLI/UI (LUAT header) |
| A2 | Deterministic DAG (`depends_on`, wave) | `orchestrator.js:831-834` (matrix); wave `:28-36` ✓ đã soát | Projection phía DSH | M | PLANNED | DAG duy nhất của run thuộc control plane; UI không tự tính lại |
| A3 | Worktree isolation (chủ sở hữu `git worktree` duy nhất) | `HUB:hub/src/application/worktree.js` 408 l; :14-15, strategy `git` :49 (matrix) | Workspace-controller trỏ vào worktree của run | M | PLANNED | KHÔNG bật `tool-worktree` experimental của DSH trong profile AXIOREN (cấm 2 nơi tự gọi git worktree) |
| A4 | Diff-aware review **fail-closed** | `HUB:hub/src/application/decision/reviewer.js` 521 l — :1-18 ✓ đã soát (findings cấu trúc; model claim = `unverified`); **:476-480 ✓ đã soát**: `approved = passed && r.approved && !problem` — thiếu diff ⇒ không duyệt dù model nói approved | Verdict qua event → projection | S (expose) | **PROTOTYPE (GATE 2)** | Slice: reviewer verdict + blockers đọc từ Hub vào projection (verify-only; fail-closed siết thêm — status đọc được ⇒ approved phải từ `task.approved`); reviewer diff-scoped cho Task B chưa có. Cấm UI/tool-call phiên tự chấm lại diff |
| A5 | Independent verification (node chạy check, không nhận claim model) | `HUB:hub/src/application/verify.js` :1-17 ✓ đã soát (5 check + command + http; plan-as-data; path containment) | Verdict qua event → projection | S (expose) | **PROTOTYPE (GATE 2)** | Slice: Task A verify.js 2/2 qua Hub; Task B verify bridge-node (file-exists/sha256/contains) — test assert "claim PASS của worker ⇒ KHÔNG approved". Hợp đồng chi tiết: `RECOVERY_AND_VERIFICATION.md` §2 |
| A6 | Budget enforcement (một ngân sách / run; unknown ≠ 0) | `HUB:hub/src/application/budget.js:1-38` ✓ đã soát (`createTokenBudget` :7-37; `charge(null)` ⇒ unknown :19-35) | Hiển thị hợp nhất một nguồn `/v1/stats/*` (`server.js:1146-1154` — matrix) | M | PLANNED | Hai phạm vi: phiên = token-meter (K8), run = budget này; **cấm đặt cap run trong DSH config** (§5.3) |
| A7 | Permission safety theo phạm vi | `HUB:hub/src/application/permission-requests.js` 209 l + `policy.js:83-104` (`im.decisionOf`) + `POST /v1/permission/decision` (`server.js:1392`) — matrix | Tool phiên-DSH: duyệt DSH; tool run: duyệt control plane; bridge chỉ chuyển kết quả | M | **PROTOTYPE (GATE 2)** | Slice: policy plugin ranh giới ghi (workspace + platform-TEMP allow, ngoài ⇒ deny/ask) chặn TRƯỚC dispatch — deny runtime chặn side effect thật (file không tồn tại, 0 spawn); mode `ask` chưa có kênh duyệt ⇒ fail-closed blocked. **Rủi ro số 1** — cấm panel DSH trả lời permission của run và ngược lại (§5.2); UX một cửa sổ duyệt = G5 |
| A8 | Event/evidence projection một chiều | `HUB:hub/src/store.js` 1.015 l (`appendEvent` ~:697 — matrix) + `contracts/events.js` 792 l (matrix) | Bridge phát event vào session log, marker `ignorable` | M | PLANNED | Nguồn sự thật run = evidence store; không ghi ngược (§5.5) |
| A9 | Agent attribution (một nguồn actor/agent/model/role) | `HUB:hub/src/application/actors.js:1-22` (matrix; thiếu ⇒ `unknown`, không bịa) | Attribution đọc từ event; UI không suy lại | S | PLANNED | Cấm suy actor từ thứ tự message (bài học audit) |
| A10 | Automations/scheduler (mở rộng ngoài directive — ghi để tránh trùng) | `HUB:hub/src/application/automations.js` 500 l; :8-11 "đến hạn tạo task, không tự gọi model" (matrix) | **Không nối ở PoC** | M | PLANNED | Chọn owner (automations Hub vs DSH schedule) bằng văn bản trước G4 (§5.4) |

---

## 4. Seams — hợp đồng điểm nối

### 4.1 S1 — bridge plugin out-of-tree "axioren-orchestrator" (REST + event projection)

- **Cơ chế**: host plugin cordis khai qua patch layer (`apps/cli/reference/README.md:13-15` ✓ đã soát; `--patch` overlay — `reference/README.md:13` ✓ đã soát "each `--patch <path>` overlay in argv order. Later layers win per row"); plugin gọi REST của Hub service ngoài: `POST /v1/orchestrator/run` (`HUB:hub/src/server.js:693`) hoặc `POST /v1/tasks` (`:1659`), theo dõi qua `GET /v1/events` (`:967`) hoặc `/v1/stream` (`:2044`) — matrix/research; phát event vào session log DSH với marker `ignorable`; UI panel nhỏ đọc projection (slot mẫu `ui-cordis` — research §4.a).
- **Ưu**: không sửa 1 dòng DSH core; owner tách rành theo 5 cấm; rollback = gỡ row patch.
- **Nhược**: polling REST (chưa push realtime — chấp nhận cho slice đầu).
- **Độ khó**: M — **inferred từ đọc mã, chưa đo bằng prototype**.
- **Status**: **PLANNED** — dùng ở G2 (`ROADMAP.md` §4).
- **Điều kiện dừng bắt buộc**: nếu phải sửa `packages/api/gateway|session-controller` hoặc fork bundle base ⇒ DỪNG, đánh giá lại (research §4.c).

### 4.2 S2 — ACP subagent backend "hub"

- **Cơ chế**: đăng ký backend mới trong subagent registry (`packages/subagent/subagent/src/index.ts:252-271` ✓ đã soát) HOẶC cấu hình `packages/subagent/subagent-acp/package.json:3` ✓ đã soát ("Out-of-process ACP subagent backend... Agent Client Protocol") trỏ child process = Hub ACP stdio (`HUB:hub/src/acp/stdio.js:8-44` — JSON-RPC 2.0 stdio, matrix; `runner-acp.js` 158 l sẵn — matrix).
- **Khoảng cách đã biết**: semantics ACP Hub (session/prompt trên taskId) ≠ kỳ vọng backend DSH (activation spec, inbox, structured result — `subagent/src/types.ts:127-291` matrix) ⇒ cần shim; permission của run phải do đúng một phía duyệt (§5.2).
- **Status**: **PLANNED** — dùng ở G4.
- **Độ khó**: M-L (inferred, chưa đo).

### 4.3 S3 — controller nguyên khối ("typert")

- **Cơ chế**: viết remote namespace mới kiểu `sessions`/`settings` cho run (mẫu `packages/api/session-controller` — research §4.a).
- **Nhược**: đụng core contract + gateway; mỗi namespace L-XL (research §5.1).
- **Status**: **PLANNED-DEFERRED** — chỉ cân nhắc khi AXIOREN đã sở hữu runtime (sau G4), không phải giờ.

---

## 5. Năm cấm dual-owner (Directive §4; va chạm cụ thể: research §2)

> MANIFESTO §5.1 là nguyên tắc; đây là bản kỹ thuật hoá + ranh giới quyết định. Đây là MỘT nguồn cho cả 5 cấm.

| # | Cấm | Va chạm cụ thể | Ranh giới quyết định |
| --- | --- | --- | --- |
| 1 | **Hai session owner cùng một run** | DSH: session-persistence JSONL root `dshHomePath('sessions')` (`cordis.patch.yml:141` ✓ đã soát) + InboxState (matrix); Hub: `store.admitSessionInput` (`store.js:114-135` — matrix) + `task_messages` (`db.js:91` — matrix) | DSH sở hữu **phiên chat** (message, queue, transcript); control plane sở hữu **run/task** (goal, subtask, verify). Bridge map 1 goal-DSH ↔ 1 run, id ghi một chiều vào event, idempotent theo goal id (`orchestrator.js:192` — matrix); KHÔNG dual-write cùng bản ghi |
| 2 | **Hai permission policy cùng quyết định 1 hành động** | DSH duyệt tool-call phiên (`interaction/user-approval` + `sandbox/sandbox-policy` — matrix); Hub duyệt tool run (`permission-requests.js` + `policy.js:83-104` + `server.js:1392` — matrix) | Theo phạm vi tool-call: tool của run do control plane duyệt; tool của phiên do DSH duyệt; bridge CHỈ chuyển kết quả. Cấm panel DSH trả lời permission của run và ngược lại. UX hợp nhất (một cửa sổ duyệt) = G5, không phải PoC |
| 3 | **Hai budget enforcer mâu thuẫn** | Hub `budget.js:7-37` (run) vs DSH token-meter `ctx.tokenMeter` (phiên) — cả hai ✓ đã soát | Tách phạm vi: phiên đo bằng token-meter, run đo bằng budget; con số tổng hiển thị lấy MỘT nguồn (`/v1/stats/*` — matrix). Cấm đặt cap run trong DSH config; cấm cộng token phiên vào budget run |
| 4 | **Hai scheduler cùng điều phối 1 DAG** | Hub `automations.js:8-17` (matrix) vs DSH `packages/schedule/schedule/package.json:3` ("Host-wide durable reminders…") + `tool-schedule` (matrix) | PoC: **không nối schedule nào**; trước G4 chọn một owner bằng văn bản (khuyến nghị: control plane/automations cho việc-lặp-có-verify, DSH schedule chỉ reminder phiên); không cấu hình lịch nào trùng nhau trong PoC |
| 5 | **Event store/projection trùng ý nghĩa** | Hub store/contracts (task/evidence) vs DSH core/session 60+ event types (`known-event-types.ts:2-86` — matrix) | Hai store khác mục đích (nghiệp vụ run vs nhật ký phiên) — được song song VỚI đồng bộ MỘT CHIỀU: event vào session log mang marker `ignorable`; không ghi ngược; sự thật nghiệp vụ run = evidence store, luôn |

---

## 6. Quy tắc một nguồn PoC (tóm tắt điều hành — matrix §D)

1. Phiên/chat/queue/transcript → owner DSH (`cordis.patch.yml:141` ✓ đã soát).
2. Run/task/subtask/verify/review/worktree/budget-run → owner control plane (tham chiếu Hub).
3. Permission → theo phạm vi tool-call (một hành động một policy — §5.2).
4. Schedule → tắt một phía trong PoC (§5.4).
5. Event → Hub-style evidence store = nguồn sự thật run; session log DSH = projection một chiều marker `ignorable` (§5.5).
6. Mapping id: 1 goal-DSH ↔ 1 run, ghi một chiều vào event; reload/reconnect không tạo run trùng (idempotent — `orchestrator.js:192` matrix).

---

## 7. Trạng thái tổng hợp và câu hỏi mở thuộc phạm vi này

- Tại commit GATE 2: **3 capability ở PROTOTYPE** (A4/A5/A7 — nối trong slice `axioren-orchestrator`, runtime PASS R1/R2/R3, evidence `extensions/axioren-orchestrator/evidence/`), 10 KEPT-AS-IS (nền DSH), 7 PLANNED (ADAPT FROM HUB), S1 PROTOTYPE (dùng ở GATE 1-2), S2/S3 PLANNED.
- Nâng status chỉ làm qua gate nghiệm thu có bằng chứng (`ROADMAP.md`) và cập nhật tại đây — bảng này là sổ trạng thái duy nhất. "PROTOTYPE (GATE 2)" = bản dựng chạy được + đã qua vòng nghiệm thu runtime của lát GATE 2 trong plugin slice; gate full-capability theo ROADMAP chưa chạy ⇒ chưa VERIFIED.
- Câu hỏi mở OQ-2 (event namespace) ĐÃ CHỐT ở GATE 1: prefix `axio.*` (projection riêng của plugin, KHÔNG ghi session log DSH — README plugin §1).

---

*— Bộ 7 docs canonical AXIOREN. Mọi claim capability ở tài liệu khác phải nhất quán với bảng §2-3 của tài liệu này; thấy lệch thì sửa bảng đây hoặc sửa chỗ kia — không giữ hai cách nói.*
