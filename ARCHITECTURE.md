# AXIOREN — ARCHITECTURE

> **Tài liệu này là MỘT nguồn sự thật cho**: cấu trúc kiến trúc, nguyên tắc điều phối, nền DSH fork, tổng quan seams nối Hub↔DSH, dòng dữ liệu Mode A/B.
> Không lặp lại: trạng thái capability + hợp đồng seams chi tiết + năm cấm → `CAPABILITY_CONTRACTS.md`; routing → `ADAPTIVE_ROUTING.md`; recovery/verify → `RECOVERY_AND_VERIFICATION.md`; gates → `ROADMAP.md`.
> Quy ước bằng chứng và từ vựng status: `CAPABILITY_CONTRACTS.md` §1. Đường dẫn không prefix = file trong repo AXIOREN này (baseline DSH `39163dd3...`); `HUB:` = `E:\Tools\Lealia-HUB`; `AUDIT:` = `E:\Tools\Lealia-HUB\docs\audit\`.

---

## 0. Sáu nguyên tắc kiến trúc (Directive §2) — chỗ chi tiết hoá

| Nguyên tắc | Nội dung ngắn | Chi tiết ở |
| --- | --- | --- |
| A. Orchestration is independent | Lõi điều phối chạy được không cần Desktop UI | §2 của tài liệu này |
| B. Models are replaceable intelligence | Planner/doer/reviewer là role cấu hình được; không tạo lời gọi model dư | §4 + `ADAPTIVE_ROUTING.md` §3 |
| C. Deterministic control plane | Code thường cho scheduling/deps/budget/permission/timeout/retry/checkpoint/state; LLM chỉ cho suy luận thật | §3 |
| D. Adaptive model routing | Chọn executor theo 8 tiêu chí, không theo nhãn S/M/L | `ADAPTIVE_ROUTING.md` |
| E. Bounded autonomous recovery | Phục hồi có biên; không retry vô hạn, không write trùng, không vượt quyền | `RECOVERY_AND_VERIFICATION.md` §1 |
| F. Evidence before completion | PASS của worker ≠ đạt; DONE chỉ khi gate đạt | `RECOVERY_AND_VERIFICATION.md` §2 |

---

## 1. Bức tranh tổng thể

```
                        User  ·  External AI (Mode B)
                                 │ goal / task contract (auth + capability contract — PLANNED)
                                 ▼
        ┌────────────────────────────────────────────────────┐
        │        AXIOREN CONTROL PLANE (headless-first)      │
        │  goal → plan/DAG → gate (code) → dispatch →        │
        │  monitor → verify → review → verdict → result      │
        │  scheduling · budget · permission · timeout ·      │
        │  retry · checkpoint · state — CODE, không LLM      │
        └───────┬───────────────────────────────┬────────────┘
                │ dispatch                        │ events/evidence (một nguồn run)
                ▼                                 ▼
   ┌──────────────────────────┐        ┌────────────────────────┐
   │  UNIVERSAL EXECUTORS     │        │  EVIDENCE STORE        │
   │  CLI · stdio · ACP ·     │        │  run events · verify   │
   │  MCP · model API · GUI   │        │  verdict · audit log   │
   └──────────────────────────┘        └────────────────────────┘
                │ projection MỘT CHIỀU (marker ignorable)
                ▼
   ┌──────────────────────────────────────────────────────────┐
   │  NỀN DSH FORK (KEPT-AS-IS): session runtime · gateway ·  │
   │  tools · sandbox · UI React 18 (projection, không bộ não)│
   └──────────────────────────────────────────────────────────┘
```

**Trạng thái từng khối tại thời điểm tài liệu này** (chi tiết từng dòng bằng chứng: `CAPABILITY_CONTRACTS.md` §2-4):

| Khối | Status | Ghi chú |
| --- | --- | --- |
| Control plane (điều phối run) | **PLANNED** | Tham chiếu hiện thực: `HUB:hub/src/application/orchestrator.js` (1.100 l; header LUAT ✓ đã soát :1-12). Chưa có trong AXIOREN — hiện thực hoá từ G2 (`ROADMAP.md`) |
| Universal executors: CLI/stdio | **KEPT-AS-IS** | `packages/shell/*` tool-bash/pwsh (AUDIT matrix K4) |
| Universal executors: ACP | **KEPT-AS-IS** (cơ chế 2 phía) — adapter "hub" **PLANNED** | `packages/subagent/subagent-acp/package.json:3` ✓ đã soát; `HUB:hub/src/acp/stdio.js:8-44` (matrix) |
| Universal executors: MCP | **PLANNED** — chưa kiểm baseline | Chưa audit DSH có sẵn MCP client/tools gì ở `39163dd3` — unknown, phải kiểm trước G2 |
| Universal executors: model API | **KEPT-AS-IS** (cấu hình) — chạy thật **unknown** tới G0 | `packages/llm/*` (matrix K8); NVIDIA NIM qua provider YAML kiểu openai-completions — observed-đọc-mã qua test fixture, **chưa gọi model thật** |
| Universal executors: GUI backend | **PLANNED** | Directive §1 liệt kê; chưa có thiết kế |
| Evidence store | **PLANNED** (trong AXIOREN) | Tham chiếu: `HUB:hub/src/store.js` (1.015 l; `appendEvent` ~:697 — matrix) |
| Nền DSH (session/gateway/tools/UI) | **KEPT-AS-IS** | §5 |

---

## 2. Control plane độc lập (Nguyên tắc A)

1. **Lõi điều phối phải chạy headless** — không cần Desktop UI. UI là nền trải nghiệm ưu tiên, không phải bộ não bắt buộc (Directive §2.A).
2. Bằng chứng khả thi của "headless-first" trên nền DSH: bundle `headless` tồn tại và auto-init profile riêng — `apps/cli/reference/README.md:17` (observed-đọc-mã, ✓ đã soát dòng 17: "headless: base + headless với startup-only patches"); webserver/auth tách khỏi UI — `packages/host/webserver` (matrix K9).
3. Tham chiếu hiện thực control plane độc lập: Hub daemon chạy REST độc lập với UI (`HUB:hub/src/server.js` — 87 route `/v1/`; matrix/research), mô hình "service ngoài" mà Directive §4 cho phép trong prototype.
4. **Quy tắc projection**: UI chỉ hiển thị dữ liệu từ một nguồn nghiệp vụ; UI không tự đếm/suy lại (hệ quả của cấm số 5 — `CAPABILITY_CONTRACTS.md` §5.5). UI redesign ở G5 vẫn trên UI DSH React 18 (matrix K9), không dựng framework thứ hai.
5. Status: kiến trúc control plane của AXIOREN = PLANNED; quyết định bố trí (plugin cordis trong host vs daemon ngoài) thuộc G2 — xem câu mở §9.

---

## 3. Deterministic control plane (Nguyên tắc C)

Tám lĩnh vực điều phối bằng **code thông thường** (Directive §2.C). Bảng dưới chốt quy tắc + tham chiếu + status **trong AXIOREN**:

| Lĩnh vực | Quy tắc | Tham chiếu hiện thực | Status trong AXIOREN |
| --- | --- | --- | --- |
| Scheduling + Dependencies | Subtask không phụ thuộc nhau chạy song song theo wave; dependency chưa xong ⇒ dồn sau; plan hỏng ⇒ dồn cuối (không treo vĩnh viễn) | `HUB:hub/src/application/orchestrator.js:28-36` (PHASES frozen + wave theo `depends_on`) ✓ đã soát header | PLANNED |
| State transitions | Trình tự phase cố định, frozen: planning→validating→running→answered→reviewing→approved/rejected/blocked/cancelling/cancelled | `HUB:hub/src/application/orchestrator.js:28` ✓ đã soát | PLANNED |
| Budgets | Một ngân sách chung cho cả run (doer + retry + các bước sau cùng đọc một nguồn); usage unknown ≠ 0 | `HUB:hub/src/application/budget.js:1-38` ✓ đã soát | PLANNED (run-scope). Phiên-scope: DSH `token-meter` — KEPT-AS-IS (`packages/llm/token-meter/package.json:3` ✓ đã soát) |
| Permissions | Một hành động — một policy, tách theo phạm vi tool-call (phiên-DSH vs run-Hub) | `CAPABILITY_CONTRACTS.md` §5.2; `HUB:hub/src/application/permission-requests.js` (209 l — matrix) | PLANNED (quy tắc); duyệt phiên: KEPT-AS-IS |
| Timeouts | Mỗi step/turn có biên thời gian cấu hình được; hết biên = thất bại có loại lỗi, vào recovery | Tham chiếu: retry/timeout trong Hub orchestrator (`jevRetryBudget` — orchestrator.js:171, matrix-reported, chưa soát lại dòng) | PLANNED |
| Retries | Vòng sửa lỗi có tran, đếm trong lớp quyết định — KHÔNG retry vô hạn | `HUB:hub/src/application/orchestrator.js:1-12` (LUAT 3) ✓ đã soát; chi tiết hợp đồng: `RECOVERY_AND_VERIFICATION.md` §1 | PLANNED |
| Checkpoint | Phiên: session persistence JSONL bền. Run: checkpoint run-level | Phiên: `packages/bundle/base/cordis.patch.yml:138-141` ✓ đã soát (`session-persistence-jsonl`, root `dshHomePath('sessions')`) — KEPT-AS-IS; run-level: PLANNED (G3) |
| LLM chỉ suy luận thật | Gate/quyết định đi/không đi, route, verify = code. LLM chỉ vào: planner phức tạp (tùy chọn), review mở rộng (tùy chọn), suy luận nghiệp vụ của task | Mẫu: verify plan-as-data chạy bởi node — `HUB:hub/src/application/verify.js:1-17` ✓ đã soát; reviewer mặc định deterministic, đường model là tùy chọn — `HUB:hub/src/application/decision/reviewer.js:15-18` ✓ đã soát | Nguyên tắc chốt (G1); hiện thực G2+ |

**Quy tắc "JEV đề xuất, code quyết định"** — mọi quyết định điều phối đi qua validator code trước khi chạy; model ngoài allowlist ⇒ dừng; không có "thành công giả": `approved` chỉ khi verify THẬT báo passed (orchestrator header LUAT 1-2 ✓ đã soát :6-10). Nguyên tắc này là hợp đồng gốc cho mọi hiện thực AXIOREN.

---

## 4. Universal executors (cơ chế cắm)

### 4.1 Điểm cắm: subagent registry multi-provider

DSH có sẵn registry cho nhiều backend cùng tồn tại, mỗi cái đăng ký một tên riêng; caller chọn theo tên — `packages/subagent/subagent/src/index.ts:252-271` ✓ đã soát (header :7-8: "Multiple providers coexist: each registers under a unique name and callers select one by name"; các service provider: `dsh-subagent-spawn-in-process`, `-fork`, `-acp` — :10-12). Đây là cơ chế chuẩn để thêm executor mới **không sửa core** — status: KEPT-AS-IS (cơ chế).

### 4.2 Sáu loại executor (Directive §1)

| Loại | Nền hiện có | Status | Ghi chú |
| --- | --- | --- | --- |
| CLI | `packages/shell/*` tool-bash/pwsh (matrix K4) | KEPT-AS-IS | Executor đầu tiên của vertical slice (Directive §6: Subtask A qua CLI adapter thật) |
| Process stdio | DSH tool executors native/ptc (matrix K4) | KEPT-AS-IS | stdin/stdout của process con |
| ACP | 2 phía sẵn: DSH `packages/subagent/subagent-acp/package.json:3` ✓ đã soát ("Out-of-process ACP subagent backend... Agent Client Protocol") + `HUB:hub/src/acp/stdio.js:8-44` (JSON-RPC 2.0 stdio — matrix) | KEPT-AS-IS cơ chế; adapter "hub" PLANNED (seam S2 — `CAPABILITY_CONTRACTS.md` §4.2) | Semantics 2 phía lệch (activation spec/inbox/structured result vs session/prompt-on-taskId) ⇒ cần shim (research §4.a) |
| MCP | Chưa audit trong baseline `39163dd3` | **PLANNED — unknown nền**; phải audit trước G2 | Directive liệt kê; KHÔNG tuyên bố DSH đã có MCP |
| Model API | `packages/llm/*` (42.939 l — matrix K8): llm, llm-pi-ai, llm-retry, token-meter | KEPT-AS-IS (cấu hình); NIM chạy thật: **unknown tới G0** | Provider YAML kiểu `openai-completions` — observed-đọc-mã qua test fixture `apps/cli/tests/profiles/sdk/office-cli.e2e.ts:45` (matrix) |
| GUI backend | Chưa có | PLANNED | Điều khiển ứng dụng GUI như executor; thiết kế sau G4 |

### 4.3 Chọn executor giữa các loại

Việc chọn **loại executor nào, model nào** cho một subtask là hợp đồng routing — một nguồn tại `ADAPTIVE_ROUTING.md` (status: PLANNED). Tài liệu này không lặp tiêu chí.

---

## 5. Nền DSH fork — những gì giữ nguyên

Fork giữ lịch sử upstream (`PROVENANCE.md:6` — origin GitHub + remote reference local). Các khối nền, quyết định giữ nguyên (bảng trạng thái đầy đủ: `CAPABILITY_CONTRACTS.md` §2):

1. **Cordis plugin + patch layering** — giao diện nối mọi năng lực mới: bundle patches → profile `cordis.patch.yml` → home-level → `--patch` overlay, layer sau thắng per row; out-of-tree plugin cài qua profile `node_modules` — `apps/cli/reference/README.md:13-15` ✓ đã soát. AXIOREN thêm năng lực bằng **plugin out-of-tree**, không sửa bundle base.
2. **Session runtime + persistence JSONL** — root sessions `dshHomePath('sessions')` — `cordis.patch.yml:138-141` ✓ đã soát. KHÔNG đổi persistence (migrations v0→v4, storage/lease — matrix K2). Cô lập qua `DSH_HOME`/`--profile`/`DSH_AGENTS_HOME`/telemetry env — cơ chế chính thức của DSH (research §3.c, observed-đọc-mã).
3. **API controllers + gateway** — `packages/api/*` 240f/71.673 l (matrix): gateway remote.mux, session/settings/workspace/terminal/job controllers. AXIOREN không tự viết transport thứ hai.
4. **Tools + sandbox** — `packages/core/tools`, shell, fs, web, skill, todo + `packages/sandbox/*` (matrix K4) — KEPT-AS-IS.
5. **UI React 18 (~60 ui-*)** — nền G5 redesign (matrix K9; `packages/client/*` 2.121f ts/tsx). KHÔNG port sang framework khác.
6. **Goal runtime phiên** — `packages/goal/goal/src/runtime.ts:8` `GOAL_CHANGE_VERSION = 1` ✓ đã soát. **Phân biệt bắt buộc**: goal *phiên* (runtime DSH) ≠ goal *run orchestration* (control plane) — hai mục đích, không gộp thành một khái niệm (matrix K10).

Quy mô nền: DSH ≈ 29× Hub (1,52M vs 52,7k dòng src — derived từ 2 số observed trong research §0). Không viết lại những gì đã hoạt động tốt nếu không có lợi ích đo được (Directive §4).

---

## 6. Seams nối Hub ↔ DSH (tổng quan)

Ba seam ứng viên (hợp đồng chi tiết + điều kiện dừng: `CAPABILITY_CONTRACTS.md` §4):

| Seam | Cơ chế | Dùng ở gate | Status |
| --- | --- | --- | --- |
| **S1 — bridge plugin out-of-tree** (REST + event projection) | Host plugin cordis gọi REST của Hub service ngoài, phát event vào session log DSH (marker `ignorable`), UI đọc projection | G2 (vertical slice) | PLANNED |
| **S2 — ACP subagent backend "hub"** | Đăng ký backend mới trong subagent registry hoặc cấu hình `subagent-acp` trỏ child process = Hub ACP stdio | G4 (hybrid/migration) | PLANNED |
| **S3 — controller nguyên khối** | Viết remote namespace kiểu `sessions`/`settings` cho run | sau khi sở hữu runtime; L-XL | PLANNED-DEFERRED |

**Quy tắc dừng**: nếu hiện thực S1 phải sửa file trong `packages/api/gateway|session-controller` hoặc fork bundle base ⇒ DỪNG, đánh giá lại (`AUDIT:JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15.md` §4.c).

---

## 7. Dòng dữ liệu hai mode

### 7.1 Mode A (định nghĩa: `MANIFESTO.md` §4.1)

```
User
  │ goal (phiên DSH — KEPT-AS-IS queue/steer)
  ▼
Control plane: planner/rules [code gate + LLM planner tùy chọn — PLANNED]
  │ DAG + budget + permission (code)
  ▼
Executors (chọn theo ADAPTIVE_ROUTING — PLANNED)
  │ events một chiều
  ▼
Evidence store (một nguồn run) → verify [node chạy thật] → reviewer [fail-closed]
  │ verdict
  ▼
Result + evidence → UI DSH (projection)
```

### 7.2 Mode B (định nghĩa: `MANIFESTO.md` §4.2)

```
External LLM/agent
  │ task contract (auth + capability contract — PLANNED; caller KHÔNG vượt permission/budget/policy)
  ▼
[.internal orchestration Y NHƯ Mode A từ bước control plane]
  │ verdict rõ ràng (verified / rejected / blocked)
  ▼
External caller
```

Không tạo hai chủ sở hữu thẩm quyền cho cùng một run — dù mode nào (`MANIFESTO.md` §5.1; năm cấm: `CAPABILITY_CONTRACTS.md` §5).

---

## 8. Phân vùng sự thật (tóm tắt điều hành)

Chi tiết đầy đủ + bằng chứng va chạm: `CAPABILITY_CONTRACTS.md` §5-6. Tóm một dòng mỗi domain (matrix §D):

1. Phiên/chat/queue/transcript → **DSH**.
2. Run/task/subtask/verify/review/worktree/budget-run → **control plane** (tham chiếu Hub).
3. Permission → theo phạm vi tool-call (một hành động một policy).
4. Schedule → tắt một phía trong PoC; chọn owner bằng văn bản trước G4.
5. Event → nguồn sự thật run = evidence store; session log DSH = projection một chiều, marker `ignorable`; không ghi ngược.
6. Mapping id: 1 goal-DSH ↔ 1 run, idempotent; reload/reconnect không tạo run trùng.

---

## 9. Câu kiến trúc chưa quyết (open questions — quyết ở gate tương ứng, không quyết vội)

| # | Câu hỏi | Trạng thái | Gate quyết |
| --- | --- | --- | --- |
| OQ-1 | Control plane bố trí thế nào: plugin cordis trong host DSH, hay daemon ngoài kiểu Hub? | inferred: bắt đầu daemon ngoài (Hub như service — Directive §4 cho phép), kéo vào trong khi parity đo được | G2 |
| OQ-2 | Tên event namespace projection: research dùng `jev/hub-task.*`; đề xuất đổi thành `axio/hub-task.*` cho AXIOREN | inferred (đề xuất; chưa chốt) | G2 |
| OQ-3 | DSH baseline có sẵn MCP client/tools gì? | unknown — chưa kiểm | audit trước G2 |
| OQ-4 | `packages/experimental` (278.904 dòng = 18,4% tree — research §5.3) gỡ khỏi build AXIOREN không? | unknown (quyết khi có số build G0) | G2-G4 |
| OQ-5 | GUI backend executor: giao thức nào (accessibility API? vision?) | PLANNED, chưa có thiết kế | G4+ |

---

*— Bộ 7 docs canonical AXIOREN. Tài liệu này không tuyên bố capability nào là "đã có trong AXIOREN" khi nó mới chỉ tồn tại ở nền DSH hoặc ở Lealia-HUB — trạng thái chính xác chỉ có ở `CAPABILITY_CONTRACTS.md`.*
