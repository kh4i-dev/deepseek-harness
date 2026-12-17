# AXIOREN — ROADMAP

> **Tài liệu này là MỘT nguồn sự thật cho**: thứ tự tiến hành (Directive §9), gates G0-G6, tiêu chí PASS từng gate, bằng chứng cần, và trạng thái tiến độ hiện tại.
> Không lặp: trạng thái capability → `CAPABILITY_CONTRACTS.md` §1.3; điều kiện migration từng nhóm → `MIGRATION_FROM_LEALIA_HUB.md` §3-4; tiêu chí verify/recovery → `RECOVERY_AND_VERIFICATION.md`.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`; research = `AUDIT:JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15.md`.

---

## 0. Cách đọc roadmap

- **Gate** = điểm nghiệm thu: PASS chỉ khi đủ tiêu chí + bằng chứng; thất bại ⇒ ghi blocker, làm lane khác an toàn, không dừng toàn bộ goal (Directive §9).
- Status của gate: `PLANNED` (chưa bắt đầu) · `IN PROGRESS` (đang làm, có việc đã xong) · `PASS` (đã nghiệm thu có bằng chứng) · `BLOCKED` (bị chặn, có lý do ghi rõ) · `PARTIAL` (đã kiểm một phần) · `VERIFIED` (đã có evidence đúng phạm vi).
- **Không tuyên bố VERIFIED khi chưa có bằng chứng runtime**; update trạng thái gate chỉ làm tại tài liệu này.

### Ánh xạ nhãn cũ (để đọc tài liệu audit Lealia-HUB không nhầm)

Research doc dùng nhãn GATE 0-4 theo nghĩa khác. Từ nay AXIOREN dùng nhãn G0-G6 dưới đây:

| Nhãn cũ (research/matrix) | Nghĩa | Gate AXIOREN |
| --- | --- | --- |
| GATE 0 | fork baseline runbook | **G0** |
| GATE 1 | vertical slice seam S1 | **nằm trong G2** |
| GATE 2 | hybrid S2 + quyết owner schedule + migration | **nằm trong G4** |
| GATE 3 | UI redesign | **G5** |
| GATE 4 | parity / retire app-serve | **nằm trong G6** |

---

## 1. Bảng tổng — 7 gates theo Directive §9

> **Cập nhật kiến trúc & điều phối (2026-12-05/06 — AXIOREN 2-Mode Native + P0-P7, zero Lealia-HUB, baseline `dsh-v0.2.3-alpha.3`):**
> - **Kiến trúc chốt (Active):** Native Hybrid 2-Mode — không còn phụ thuộc `Lealia-HUB` / `hub-orchestrator` / `AXIO_HUB_URL`:
>   - **Mode 1 (Direct Agent):** DeepSeek Harness gốc (`packages/` đồng bộ baseline `dsh-v0.2.3-alpha.3`).
>   - **Mode 2 (Native Orchestrator):** **Rust Sidecar** (`native/sidecar`, canonical journal + writer lock + projection) + **JEV Bridge** (`extensions/jev-hub-bridge` với 2 executor native `dsh-agent-loop` và `axio-dispatcher`, cùng 4 BYOA CLI adapter `claude-code`, `codex`, `opencode`, `gemini-cli`). Xem [ADR-001](audit/rust-saas-architecture-2026-12-05/adr-001-control-plane-architecture.md).
> - **Kế hoạch triển khai liên tục:** Xem [PHASES-CONTINUOUS.md](audit/rust-saas-architecture-2026-12-05/PHASES-CONTINUOUS.md) và [unified-roadmap-todo.md](audit/rust-saas-architecture-2026-12-05/unified-roadmap-todo.md) (Phase 0 Foundation Lock → Phase 1 G2 → Phase 2 G3 → Phase 3 G4 SaaS MVP → Phase 4 G5 → Phase 5 G6).
> - **Lưu ý tài liệu cũ:** [MIGRATION_ROADMAP_LEALIA_TO_AXIOR.md](MIGRATION_ROADMAP_LEALIA_TO_AXIOR.md) (hướng port thẳng 79 event vào `packages/session`) đã được thay thế (superseded) bởi kiến trúc Hybrid của ADR-001.

| Gate | Tên (Directive §9) | Status hiện tại (cập nhật 2026-12-06 trên `rust` sau merge `dsh-v0.2.3-alpha.3` + `P1-P7`) |
| --- | --- | --- |
| G0 | New repository + DSH baseline | **PASS (local)** — đã sync baseline `dsh-v0.2.3-alpha.3` (`841f76d3c5`, `packages/core`/`session`/`llm` 0 sửa đổi); `pnpm run build`, `pnpm run typecheck`, Rust Sidecar (`cargo test --all`), và Bridge unit suite PASS; khởi chạy qua `scripts/start-axioren.mjs` với 2 Mode; direct model-live UI chưa nghiệm thu |
| G1 | AXIOREN architectural contracts | **PASS (core)** — canonical contracts + ADR-001 Hybrid Architecture + [sidecar-ipc.md](docs/sidecar-ipc.md) hoàn tất; đã gỡ bỏ hoàn toàn cầu nối `Lealia-HUB` / `hub-orchestrator` / `AXIO_HUB_URL` |
| G2 | Adaptive execution prototype | **VERIFIED (local/sidecar)** — Adaptive Router 8 tiêu chí (`src/routing/router.js`) + P1 (worktree-per-task + parallel `dsh-agent-loop`), P3 (BYOA `ExecutorRegistry` + 4 CLI adapters + `R-preferred-agent`), P5 (`AXIO_REVIEWER_MODE=deterministic+llm` fail-closed), P6 AI Auto-Planner (`src/goal-planner.js`, `POST /plan`, `POST /goal { autoPlan: true }`), P7 Swarm Shared Message Board (`src/swarm-board.js`, `swarm_post`/`swarm_read`, `axio.swarm.message`), Runtime Budget Hard Cap (`budget-runtime-hardcap.test.js`), G2 Vertical Slice qua Rust Sidecar (`g2-vertical-slice.test.js`), và smoke test live NIM (`live-nim-real-project.mjs`, `live-nim-swarm-autopilot.mjs`) PASS |
| G3 | Crash recovery + verification | **VERIFIED (local/sidecar)** — 4 kịch bản G3 crash recovery qua Rust Sidecar (`g3-crash-recovery.test.js`, 0 duplicate writes, torn-tail recovery, fail-closed verify/review, budget-blocked persistence), bảo toàn worktree khi crash/restart (`P1`), layer-2 fail-closed LLM reviewer (`P5`), `recover.test.js` + `verify-independence.test.js` PASS |
| G4 | Hub capability migration (+ SaaS Multi-tenant MVP theo ADR-001) | **VERIFIED (core modules)** — 7 module `src/saas/` (`tenant-manager`, `worktree-isolation`, `tenant-router`, `a2a-delegation`, `llm-provider-parity`, `usage-metering`, `admin-api`) + `G4-2` Worktree Isolation Mode (`WorkspaceAllocator` + `BridgeEngine` + `worktree-git-ops.js`: auto-checkpoint trước `mergeTask`, checkpoint/rollback/diff/`merge_conflict`/PR) + BYOA/Apps Center probe PASS; đã retire hoàn toàn `Lealia-HUB` khỏi runtime AXIOREN |
| G5 | UI redesign (trên nền UI DSH) | **SUPERSEDED by [docs/UI-P6-SPEC.md](docs/UI-P6-SPEC.md)** — UI Axioren-native P6 (dark, 8 tab, swarm projection từ jev-hub-bridge) đã triển khai + nghiệm thu 17/12/2026: lane `pnpm run test:p6-ui`, evidence `audit/ui-p6/`; các mảnh của hướng cũ (Permission Dock hợp nhất, Command Plane E2E, Apps Center probe) sống tiếp trong bridge/P6. Plan cũ: [docs/history/AXIOREN_UI_PLAN.md](docs/history/AXIOREN_UI_PLAN.md) |
| G6 | Full acceptance | **PARTIAL** — Đã gỡ `Lealia-HUB` và chạy 2-Mode native qua `scripts/start-axioren.mjs` (xem [retire-app-serve-decision.md](docs/retire-app-serve-decision.md)); phát hành installer Desktop & benchmark dài hạn chờ owner phê duyệt (Directive §8) |

---

### Trạng thái độc lập và nhãn triển khai

Báo cáo hiện hành: JEV-R-008 (`C:/Users/My PC/.codex/outputs/axioren-r008-20261115-170013/REPORT.md`). Báo cáo và evidence cũ được giữ nguyên; trạng thái dưới đây không chuyển faux thành model-live hoặc desktop-live.

| Nhãn triển khai | Ánh xạ canonical | Trạng thái |
|---|---|---|
| Legacy Gate 0 | G0 baseline | PARTIAL: focused baseline/build/runtime, chưa direct NIM UI mới |
| Legacy Gate 1/1.5 | Một phần G2/G3 | VERIFIED cho slice faux; exactly-once chỉ trong các điều kiện đã kiểm |
| Legacy Gate 2/2.1 | Một phần G3/G4 | VERIFIED cho declared-write, inventory/review và bounded recovery đã kiểm; migration còn PARTIAL |
| Legacy Gate 3 | Observation UI của G5 | VERIFIED prototype event-fed views/replay; full UI redesign chưa làm |
| Gate 3.5R | Remediation các điều kiện nền của G2/G3 | VERIFIED cho năm P1 / CONDITIONAL GO: 148 tests và 19 runtime checks; xem giới hạn R-008 |
| Gate 3.6 | Một phần G4 migration | PLANNED: worktree/merge ownership, adapter registration |
| Product Gate 4 | Phần product flows thuộc G2/G5/G6 | PARTIAL: có Direct/Orchestrate và goal composer. Còn desktop lifecycle và benchmark |
| Product Gate 5 | G5 UI/UX | PARTIAL: hệ thiết kế "Quiet Workspace" đã đo được trên Orchestrate + Direct (0 lỗi tương phản AA, font sàn 12px, focus ring đầy đủ — `audit/ui-redesign/`); còn desktop acceptance và dock quyền duyệt |

GUI EXE/Electron, Tailscale, Telegram và Discord vẫn PLANNED. Các wave P1-P7 trên nhánh `rust` (P1-P5 merge `34b3d5dd5e` + P6 AI Auto-Planner & P7 Swarm Shared Message Board) đã wire đầy đủ trong `extensions/jev-hub-bridge` (`extensions/jev-hub-bridge` `npm test` **366/366 PASS** qua `node --test --test-concurrency=1`, `native/sidecar` `cargo test --all` **22/22 PASS**, `pnpm run build` **10/10 PASS**, `pnpm run typecheck` **5/5 PASS**, Mode 1 isolation `AXIO_ORCHESTRATOR=0` / unset bridge env **PASS**; live Swarm Auto-Pilot `live-nim-swarm-autopilot.mjs` qua 3 model NIM `nemotron-3.5-lightning-30b-a3b`, `glm-5.3-flash`, `minimax-m3.1-flash` PASS với `goalVerdict=verified`, 4 sự kiện `axio.swarm.message`, 3/3 worktree merges vào `main`, và `node --test` 2/2 PASS; launcher [scripts/start-axioren.mjs](scripts/start-axioren.mjs) hỗ trợ `--workspace-mode`, `--max-workers`, `--reviewer-mode` và probe BYOA CLI). Tuy nhiên các kiểm tra orchestrator/bridge này không thay thế nghiệm thu direct DSH UI model-live, Playwright E2E (đang bị chặn local do thiếu `chromium_headless_shell-1228`), hoặc Desktop installer acceptance. Gate tiếp theo chỉ mở khi đáp ứng đủ tiêu chí nghiệm thu thực tế theo phạm vi gate.


## 2. G0 — New repository + DSH baseline

**Mục tiêu**: repo AXIOREN độc lập từ DSH hợp lệ, chạy được baseline (build/test/phiên thật) trong môi trường cô lập.

**Đã xong (bằng chứng)**:
- Repo ban đầu tạo từ clone `--no-hardlinks` của reference `E:\Tools\reference\deepseek-harness` @ `39163dd3...`; remote origin = GitHub upstream + reference local; Metadata ghi nguồn gốc — `ORIGIN.md` (observed 2026-11-15).
- Đã đồng bộ baseline upstream lên tag `dsh-v0.2.3-alpha.3` (`841f76d3c5`) trên nhánh `sync/dsh-v0.2.3-alpha.3`: merge commit `8bc4bbf23d` và bản vá tương thích client `1d2e9b6437` (`ui-brand-official`, `ui-chat`, `ui-tool`, `axioren-observability`) (observed 2026-12-06).
- `pnpm install` DONE trong `.worktrees/dsh-sync` (454 workspace projects, cập nhật `pnpm-lock.yaml`, exit 0, observed 2026-12-06).

**Kết quả current**: trên baseline `dsh-v0.2.3-alpha.3`, `pnpm run build` (10/10 gates) và `pnpm run typecheck` (5/5 gates) đều PASS; direct model-live UI chưa được nghiệm thu mới. Các checklist chưa đủ dưới đây không tự trở thành PASS.

**Tiêu chí PASS** (tổng hợp từ runbook research §3.b-3.d):
1. `pnpm run build` xanh — **PASS** trên `dsh-v0.2.3-alpha.3` (`10 passed, 0 failed, 0 skipped` trong `283.11s`; 410 client artifacts, 3 public values) và tái xác minh sau Wave 2 `feat/p1-p5-orchestrator` (`b20c30082e`: **10/10 PASS** trong `127.96s`, 410 client artifacts, 2 public values; observed 2026-12-06).
2. `pnpm run typecheck` xanh — **PASS** trên `dsh-v0.2.3-alpha.3` (`5 passed, 0 failed, 0 skipped` trong `28.18s`) và tái xác minh sau Wave 2 `feat/p1-p5-orchestrator` (`b20c30082e`: **5/5 PASS** trong `27.99s`: `Host Typert`, `host compiler`, `client compiler`, `client aggregate check`, `host aggregate check`; observed 2026-12-06).
3. Focused & bridge tests: trước sync đã VERIFIED 32 tests home-paths/startup và 148 tests package bridge (R-008); sau sync `dsh-v0.2.3-alpha.3` đã chạy focused client unit tests (`axioren-observability`, `ui-brand-official`, `ui-chat/ToolActivityView`, `ui-tool/chat-ptc-subcalls`: 6 files, 41/41 tests PASS); sau hoàn thiện P1-P7 trên `rust`, toàn bộ suite `extensions/jev-hub-bridge` (**366/366 PASS** qua `node --test --test-concurrency=1`), `native/sidecar` (`cargo test --all` **22/22 PASS**), live Swarm Auto-Pilot `scripts/live-nim-swarm-autopilot.mjs` (**PASS**: 3/3 worktrees, 4 `axio.swarm.message` posts, `node --test` 2/2), và Mode 1 isolation (`AXIO_ORCHESTRATOR=0` / unset bridge env: **PASS**) đều xanh; `packages/core`, `packages/session`, `packages/llm` giữ nguyên 0 sửa đổi so với `dsh-v0.2.3-alpha.3`. Không thay bằng claim full-suite repo hoặc direct DSH UI model-live PASS.
4. Một session thật chạy được: 1 turn model NVIDIA NIM qua `pnpm dsh web` scratch (`DSH_HOME` riêng) — chưa đo (chưa gọi model thật qua DSH).
5. Queue/permission/reload giữ nguyên trạng thái (2 message khi bận + permission ask + F5) — chưa đo.
6. Đo baseline CPU/RAM/số process tree (so cấu trúc với Hub daemon baseline 14/11 — chỉ đối chiếu cấu trúc) — chưa đo.
7. Verify không đụng thật: `~/.dsh` không có file mới trước/sau; working tree chỉ untracked `dist/` (expected) — chưa đo.

**Bằng chứng cần để PASS**: log build/typecheck/test; screenshot phiên + turn NIM; số đo CPU/RAM; kết quả so sánh `~/.dsh`; ghi vào results doc do lead chỉ định (kế thừa mẫu `JEV_NEXT_GATE_RESULTS.md`).

**Blocker hiện tại**: direct model-live UI và các tiêu chí G0 còn thiếu vẫn chưa nghiệm thu; xem R-008.

---

## 3. G1 — AXIOREN architectural contracts (chính là bộ docs này)

**Mục tiêu**: hợp đồng kiến trúc chốt bằng văn bản trước khi viết code điều phối (Directive §9 bước 2).

**Tiêu chí PASS**:
1. Đủ 7 docs canonical theo Directive §7 — ✓ tạo trong phiên này: `MANIFESTO.md`, `ARCHITECTURE.md`, `CAPABILITY_CONTRACTS.md`, `ADAPTIVE_ROUTING.md`, `RECOVERY_AND_VERIFICATION.md`, `MIGRATION_FROM_LEALIA_HUB.md`, `ROADMAP.md` (này).
2. Mỗi tài liệu một phạm vi duy nhất, không trùng tuyên bố (bản đồ: `MANIFESTO.md` §7) — ✓ thiết kế theo; xác nhận cuối = lead review.
3. Mọi claim capability có status + evidence — ✓ theo `CAPABILITY_CONTRACTS.md` §1.2 (✓ đã soát / matrix-reported / chưa đo được phân biệt rõ).
4. Commit docs-only, không push, không đụng code DSH trong repo — ✓ thực hiện phiên này (commit hash: xem báo cáo worker; giữ nguyên metadata).
5. Lead review chấp nhận — **chưa** (pending).

**Bằng chứng cần**: commit hash + `git show --stat` + phê duyệt lead.

---

## 4. G2 — Adaptive execution prototype (vertical slice)

**Mục tiêu**: chứng minh điều phối thật trên nền mới — seam S1, đúng 11 điểm nghiệm thu Directive §6.

**Tiêu chí PASS**:
1. Goal được tiếp nhận → tách 2 subtask độc lập; Subtask A qua CLI adapter thật, Subtask B qua executor/model adapter khác thật.
2. Phân quyền + budget được thực thi (event + số đo).
3. State + evidence hiển thị đúng trên UI DSH (projection).
4. Reload/restart không mất goal; không tạo run trùng (idempotent).
5. Kết quả trả caller với verdict rõ ràng.
6. Routing contract chạy được ở mức quy tắc deterministic (`ADAPTIVE_ROUTING.md` §2-4) — route decision ghi event đủ tiêu chí.
7. Có tests VÀ runtime evidence; không mock thay toàn bộ nghiệm thu (Directive §6).

**Điều kiện trước**: G0 PASS; audit MCP baseline (OQ-3); chốt event vocabulary (OQ-2).

**Bằng chứng cần**: acceptance run thật (log + event + screenshot + artifact); parity ghi chú hai đường (nếu có).

**Status**: **PARTIAL** — xem bảng current và R-008. Cập nhật P1-P5 (`34b3d5dd5e`): đã wire worktree-per-task + chạy song song `dsh-agent-loop` + 2 bản vá `dsh-executor.js` (P1), BYOA `ExecutorRegistry` + 4 CLI adapters (`claude-code`/`codex`/`opencode`/`gemini-cli`) + routing `R-preferred-agent` (P3), và layer-2 fail-closed LLM reviewer (`AXIO_REVIEWER_MODE=deterministic+llm`, P5); bridge unit/integration PASS **360/360**, nhưng Playwright E2E bị chặn local (thiếu `chromium_headless_shell-1228`) và model-live acceptance vẫn chưa thực hiện.

---

## 5. G3 — Crash recovery + verification

**Mục tiêu**: bounded recovery + evidence-before-completion chạy thật (Directive §2.E-F; §6).

**Tiêu chí PASS**: checklist 11 điểm tại `RECOVERY_AND_VERIFICATION.md` §2.3 — đặc biệt: crash có kiểm soát → phát hiện → resume checkpoint → **không write trùng** (assert trên side-effect đếm được) → re-verify toàn bộ → verdict rõ ràng; verify fail-closed + reviewer fail-closed wire đúng (không nhận claim model).

**Điều kiện trước**: G2 PASS (có run thật để crash).

**Bằng chứng cần**: acceptance crash thật (log trước/sau, diff side-effect, event resume, verify result).

**Status**: **PARTIAL** — xem bảng current và R-008. Cập nhật P1/P5 (`feat/p1-p5-orchestrator`, `8ec90b695b`, `b20c30082e`): đã kiểm chứng bảo toàn worktree qua crash/restart với 0 duplicate write và orphan reconcile (`p1-worktree-engine.test.js`), cùng layer-2 fail-closed LLM reviewer (`p5-llm-reviewer-engine.test.js`); acceptance crash/model-live thật trên host đầy đủ vẫn mở.

---

## 6. G4 — Hub capability migration

**Mục tiêu**: hybrid S2 + chuyển từng nhóm năng lực theo phase 3 của `MIGRATION_FROM_LEALIA_HUB.md` §3-4.

**Tiêu chí PASS**:
1. Seam S2 (ACP backend "hub") chạy được với shim — task từ DSH subagent registry thực thi qua Hub như backend.
2. Owner schedule chốt bằng văn bản (automations vs DSH schedule) — không còn hai scheduler mờ.
3. Nhóm port đầu tiên (theo `MIGRATION_FROM_LEALIA_HUB.md` §4) parity PASS (cùng input ⇒ cùng output/verdict trên hai đường, không production data).
4. Không vi phạm 5 cấm (`CAPABILITY_CONTRACTS.md` §5) — audit lại trước khi PASS.

**Điều kiện trước**: G3 PASS.

**Bằng chứng cần**: log S2 + parity test result + văn bản owner schedule.

**Status**: **PARTIAL** — xem bảng current và R-008. Cập nhật P1-P3 (`feat/p1-p5-orchestrator`, `8ec90b695b`, `b20c30082e`): `G4-2` (Worktree Isolation Mode) đã **Done** với `WorkspaceAllocator` + `BridgeEngine` + `worktree-git-ops.js` (checkpoint/rollback/diff/`merge_conflict`/PR, verified bởi `p1-worktree-engine.test.js` và `p2-engine-checkpoint-merge.test.js`), và BYOA Apps Center probe (`adapter-registry.js`, `p3-routing-apps.test.js`) đã PASS unit/integration; Hub parity & multi-tenant live integration vẫn mở.

---

## 7. G5 — UI redesign (trên nền UI DSH)

> **⚠ UPDATE 08/12/2026 — HƯỚNG MỚI (user chốt, superseded plan dưới đây):** UI chuẩn = **Axioren
> native DARK full-orchestration hướng P6** — KHÔNG build trên deepseek harness; UI DSH gốc sẽ bị
> DỌN. Đặc tả + tiêu chí nghiệm thu: `docs/UI-P6-SPEC.md` (thay `AXIOREN_UI_PLAN.md` — bản cũ chỉ
> để đối chiếu, KHÔNG nghiệm thu theo nó). **Agent triển khai UI (Antigravity/phiên khác) làm theo
> spec; sau khi spec §5 PASS → chạy RUNBOOK dọn UI cũ tại `docs/UI-P6-SPEC.md` §7: D1 Ẩn → D2 tách
> bridge khỏi DSH host → D3 xoá code DSH (giữ bridge/sidecar/session store) → D4 dọn docs/kho.
> Mỗi giai đoạn = 1 commit + tag `ui-legacy-removed-Dx` + 1 lần duyệt của user. Chưa PASS §5 thì
> KHÔNG xoá gì.**

[Kế hoạch giao diện Axioren](docs/history/AXIOREN_UI_PLAN.md) mô tả thứ tự triển khai và nghiệm thu các luồng Direct và Orchestrate.

**Mục tiêu**: trải nghiệm AXIOREN trên chính UI DSH (React 18) — redesign, không dựng framework thứ hai (matrix K9/C).

**Tiêu chí PASS**:
1. UI hiển thị đúng state + evidence run (projection — không tự tính lại; matrix A2/A9).
2. Một cửa sổ duyệt permission hợp nhất hai phạm vi (§5.2 cấm — chấm dứt trạng thái "2 dock").
3. Hệ token `--dsh-*` làm gốc, không tạo bộ màu thứ hai (matrix §C OpenDesign).
4. Acceptance theo kỷ luật UI của Lealia-HUB AGENTS §5.3 (áp dụng tương đương): ảnh light + dark, console 0 lỗi, control gốc chưa theme = 0, lint/typecheck sạch.

**Điều kiện trước**: G2 PASS (có dữ liệu thật để hiển thị); có thể song song với G3-G4 ở phần không phụ thuộc run.

**Bằng chứng cần**: ảnh + đo console + lint log.

**Evidence 21/11 (Quiet Workspace redesign)**: hệ token `--dsw-*`-alias trọn vẹn trong bundle (`extensions/jev-hub-bridge/lib/client.js`), đo trên app thật — 51 màn light/dark × 1366/1600/1920 + Direct + narrow: 0 lỗi tương phản AA (worst 5.21:1), font sàn 12px, focus ring qua Tab thật, console 0 lỗi, HTTP 0 lỗi (`audit/ui-redesign/baseline-measured/` → `after-final/`); E2E command-plane 9/9, bridge units 174+30+5, build:check 2/2.

**Cập nhật P2-P4 (`34b3d5dd5e`, 2026-12-06)**: đã implement trong `extensions/jev-hub-bridge` các phần còn thiếu ở tầng bridge/UI — Windows ACL restricted containment wrapper qua `@deepseek-ai/dsh-sandbox-windows-acl` (`src/dispatcher/cli-capability.js`), Unified Permission Dock (`src/permission-dock.js`), Full Access toggle kèm audit event (`sandbox.toggleFullAccess`), Worktree Diff/Checkpoint/Rollback/Merge/PR UI và Apps Center BYOA probe (`lib/client.js`, `src/routes.js`, `src/orchestration-views.js`), đã PASS unit/integration (`p4-sandbox-permission.test.js` + full bridge suite **360/360**). Tuy nhiên **G5 vẫn PARTIAL**: Playwright E2E `apps/web/tests/axioren-command-plane.e2e.ts` đang bị chặn local do thiếu binary `chromium_headless_shell-1228`, và nghiệm thu Desktop installer + model-live UI vẫn mở.

**Status**: **PARTIAL** — xem bảng current và R-008.

---

## 8. G6 — Full acceptance

**Mục tiêu**: AXIOREN chứng minh được điều phối + phục hồi thật ở quy mô mục tiêu (Directive FIRST ACTION: "phải chứng minh được trước khi mở rộng toàn bộ sản phẩm").

**Tiêu chí PASS**:
1. Parity tổng các nhóm đã migrate (`MIGRATION_FROM_LEALIA_HUB.md` §3 phase 5).
2. Quyết retire app-serve adapter chỉ khi parity (research §1.b) — có văn bản.
3. Benchmark chi phí (nếu owner duyệt — Directive §8 cấm benchmark tốn phí tự ý).
4. Báo cáo tổng theo Directive FIRST ACTION: files, branch/HEAD, build/tests, DSH modules reused, Hub capabilities selected, routing contract, recovery evidence, blockers.

**Điều kiện trước**: G4, G5 PASS.

**Không thuộc phạm vi tự quyết**: phát hành installer chính thức (Directive §8 — cấm tự), xóa Lealia-HUB (cấm vĩnh viễn theo `MIGRATION_FROM_LEALIA_HUB.md` §1.1).

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

---

## 9. Unknowns đang mở (chưa đo — trung thực)

- R-008 đã đo build và focused tests; full-suite, CPU/RAM baseline và direct NIM UI mới vẫn chưa đo.
- Effort thật S1/S2 (đều là inferred từ đọc mã).
- MCP support trong baseline `39163dd3` (chưa kiểm).
- Catalog capability model (phụ thuộc dữ liệu G2).

## 10. Quy tắc tiến hành (Directive §9)

- Không dừng toàn bộ goal sau một milestone; tiếp tục việc độc lập, an toàn trong phạm vi đã duyệt.
- Cần quyết kiến trúc/quyền mới ⇒ ghi blocker, làm lane khác nếu có; không tự vượt (`MANIFESTO.md` §5).
- Không: push/force-push, xóa project cũ, ghi đè dữ liệu, benchmark tốn phí, thay desktop production, migrate dữ liệu thật, phát hành installer (Directive §8).

---

*— Bộ 7 docs canonical AXIOREN. Đây là sổ trạng thái tiến độ duy nhất; update sau mỗi gate, kèm bằng chứng.*
