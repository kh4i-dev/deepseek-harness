# ĐẶC TẢ UI P6 — Axioren native (thay G5-plan "trên nền UI DSH")

> Trạng thái: **ĐÃ triển khai + nghiệm thu 17/12/2026** (lane `pnpm run test:p6-ui`, evidence `audit/ui-p6/`, RUNBOOK §7 D1–D4 tagged `ui-legacy-removed-D1..D4`). Được user chốt 08/12/2026 (xem HANDOFF vault mục 08/12 (3)). Nguồn grounding: `docs/history/AXIOREN_UI_PLAN.md` (bước 1-4 cũ), `ROADMAP.md` §7 G5 + wave P1-P7, `extensions/jev-hub-bridge/README.md`, `extensions/mission-control` (acceptance 7 case / 133 pass), `audit/ui-redesign/` (hệ "Quiet Workspace" đã đo AA).

---

## 0. Nguyên tắc số 1 (đọc trước khi code)

**UI Axioren-native, KHÔNG deepseek harness.** Host UI = **Axioren CLI web server** (`scripts/start-axioren.mjs` → `apps/cli` `web`, đã chứng minh chạy hybrid 2-mode: `dsh-home` + `agents-home` + `bridge-home` cô lập trong temp). KHÔNG nhúng shell/session/theme của DSH desktop. UI DeepSeek DSH gốc chỉ tồn tại đến khi spec này PASS toàn bộ — sau đó dọn (xem §4).

Kế thừa từ G5 (vẫn đúng, đổi tên):
| G5 cũ | P6 mới |
|---|---|
| State + evidence = projection, không tự tính lại | **GIỮ NGUYÊN** (projection từ jev-hub-bridge) |
| 1 cửa sổ duyệt permission hợp nhất | **GIỮ NGUYÊN** (chấm dứt "2 dock") |
| Token `--dsh-*` | **ĐỔI** thành `--axio-*` (alias `--dsh-*` trong 1 release rồi bỏ) |
| Acceptance: ảnh light+dark, console 0 lỗi, 0 control chưa theme, lint/typecheck sạch | **GIỮ** — theme mặc định **DARK** (light vẫn phải pass AA) |

---

## 1. Kiến trúc & port

- Chạy bằng `scripts/start-axioren.mjs` (hỗ trợ sẵn `--workspace-mode`, `--max-workers`, `--reviewer-mode`, probe BYOA CLI). Port **cố định qua flag/env** — cấm port ephemeral trôi (bài học: tab 61475 chết). Đề xuất mặc định `--port 3081`.
- Frontend bundle: `apps/web` (Axioren frontend) — build qua `pnpm run build` hiện có (10/10 PASS).
- Dữ liệu: **100% projection từ jev-hub-bridge** (`POST /goal`, event log, workspace review, BYOA CLI adapters). UI không tự tính lifecycle.
- Provider: cấu hình qua **Settings → Models** (NVIDIA NIM `nemotron-3.5-lightning-30b-a3b`, `glm-5.3-flash`, `minimax-m3.1-flash`, Qwen 3 Coder, Mistral Large 4…). **Không có khái niệm tài khoản DeepSeek** trong luồng đăng nhập.

---

## 2. Layout tổng (khung dark "s6")

```
┌────────────┬──────────────────────────────────────────────┐
│ SIDEBAR    │ TOPBAR: mode (Standard) · Direct/Swarm       │
│ Orchestrate│         Leader x/y · Inspector · ⚙           │
│ Direct     ├──────────────────────────────────────────────┤
│ Board      │  NỘI DUNG TAB (một tab active tại 1 thời điểm)│
│ Graph      │                                              │
│ Review     │                                              │
│ Agents     │                                              │
│ Replay     ├──────────────────────────────────────────────┤
│ Apps       │ COMPOSER: input goal/chat + @files + Send    │
│ Settings   │ [Full access ▾] [Direct ▾] [Model ▾]         │
└────────────┴──────────────────────────────────────────────┘
```
- Sidebar: đúng 8 mục trên, thứ tự cố định. Badge trạng thái engine (vd "AXIOREN — ready", "2/5 CLI").
- ComposER chung cho Orchestrate (goal) và Direct (chat) — placeholder đổi theo tab.
- **Esc = dừng vật lý** (chuẩn AgentSpace/computer-use: mọi run có đường stop hiển thị).

---

## 3. Tiêu chí nghiệm thu từng tab

### 3.1 Orchestrate (trang chính)
- **Layout**: form tạo goal (textarea + `autoPlan` toggle [P6] + verify toggle + output path theo loại tác vụ) + danh sách goal theo lifecycle thật (`planning → routing → running → verifying → done`)
  + Pause/Resume từng goal.
- **Dữ liệu**: `POST /goal` (`text`, `goalId?`, `parts[] | autoPlan:true` qua AI Auto-Planner); trạng thái = event log projection.
- **Nghiệm thu**: gửi goal → nhận phản hồi host; chuyển tab giữ bản nháp; nút về Direct; F5 mất mạng → UI hiện lỗi + **khóa gửi mới**.

### 3.2 Direct
- Chat phiên dự án (model picker không có DeepSeek account).composer giữplaceholder chat.
- **Nghiệm thu**: chọn model từ Settings→Models gửi/nhận được; usage hiển thị đúng (tok/turn); lỗi provider hiện inline, không crash shell.

### 3.3 Board
- Kanban task theo lifecycle projection (cột = state, thẻ = task). Kéo thẻ = hành động lifecycle thật qua bridge, không fake.
- **Nghiệm thu**: thẻ phản ánh đúng state sau reload; kéo thẻ gọi bridge thành công và event log ghi nhận.

### 3.4 Graph
- React Flow + panzoom (đã spec cũ): zoom control + fit-view + kéo vùng trống; node worker mở chi tiết bằng **Enter hoặc Space**.
- **Nghiệm thu**: graph render từ projection; keyboard mở/đóng node; 0 lỗi console khi 50+ node.

### 3.5 Review
- Workspace review trước launch: inventory file (trừ `.git`), diff, reviewer `deterministic-diff-v1` (toggle `AXIO_REVIEWER_MODE=deterministic+llm`).
- **Đây là cửa sổ duyệt permission HỢP NHẤT** (một dock duy nhất — hết "2 dock").
- **Nghiệm thu**: mọi quyền duyệt đi qua dock này; chặn launch khi chưa duyệt; ledger ghi nhận.

### 3.6 Agents
- Trạng thái worker CLI thật (BYOA: `claude-code`, `codex`, `opencode`, `gemini-cli` — probe qua App contract) + vai trò Leader/Swarm (P7) + tin nhắn swarm board (4 sự kiện `axio.swarm.message`).
- **Nghiệm thu**: "2/5 CLI" phản ánh đúng probe; worker offline hiện rõ lý do; không hiển thị worker ảo.

### 3.7 Replay
- Xem lại run theo event log; keyboard đầy đủ (từ DAY 6: ArrowUp/Down focus, Enter/Space mở snapshot, Live return); empty state có CTA Work.
- **Nghiệm thu**: replay đúng thứ tự sự kiện; keyboard-only đi hết luồng; empty state không blank.

### 3.8 Apps
- Apps Center (thuộc G4): cài/mở app, lifecycle desktop để sau (thuộc gói Desktop riêng).
- **Nghiệm thu**: danh sách app từ registry thật; mở app không crash khi app thiếu.

### 3.9 Inspector + Trajectory
- Giữ nguyên cơ chế s6: Inspector = chi tiết run đang chọn; Trajectory = log mỗi message/turn (usage từng turn).
- **Nghiệm thu**: trajectory khớp 1:1 event log (không tự bịa turn).

---

## 4. Dọn UI cũ (SAU KHI P6 PASS, không trước)

1. Tắt UI light "2-Mode Preview" (`web --patch` build tạm) — giữ `start-axioren.mjs` làm entry duy nhất.
2. UI DSH gốc trong host desktop: chỉ gỡ khỏi flow mặc định; bundle desktop vẫn build đến khi gói Desktop acceptance chốt (tránh phá build 10/10).
3. Xoá route/port ephemeral: mọi doc cập nhật về port cố định.

---

## 5. Nghiệm thu tổng (điều kiện merge)

- [ ] `pnpm run build` 10/10 · `pnpm run typecheck` 5/5 · bridge `node --test` 366/366 vẫn PASS
- [ ] Playwright E2E chạy được (hiện chặn: thiếu `chromium_headless_shell-1228` — cài trước)
- [ ] Ảnh light + dark từng tab; console **0 lỗi**; 0 control chưa theme; lint sạch
- [ ] Mỗi tab đạt tiêu chí riêng §3 (checkbox tick kèm evidence vào `audit/ui-p6/`)
- [ ] Projection-only: tìm không thấy chỗ UI tự tính lifecycle (code review)
- [ ] 1 permission dock duy nhất (Review) — grep không còn dock cũ

## 6. Phân vai
- Phiên UI (đang sửa): triển khai theo spec này, tick §5 kèm evidence `audit/ui-p6/`.
- Phiên khác: KHÔNG đụng UI; phản hồi qua vault HANDOFF theo protocol CLAIM/LOCK.
- User: nghiệm thu từng tab trên bản dark thật trước khi dọn UI DSH gốc.

---

## 7. RUNBOOK dọn UI cũ (thực hiện sau khi §5 PASS — mỗi giai đoạn 1 lần duyệt của user)

### Điều kiện mở khoá
- §5 PASS đủ + P6 UI chạy ổn định ≥ 1 tuần không regression; mỗi giai đoạn = 1 commit riêng
  + tag `ui-legacy-removed-Dx` (revert = git revert).

### D1 — Ẩn (~1 giờ, an toàn tuyệt đối)
Feature flag `AXIO_UI_LEGACY=0`: route/navigation/composer của UI DSH cũ ẩn khỏi P6 UI; docs + launcher chỉ còn entry `scripts/start-axioren.mjs`. Verify: build/typecheck/bridge tests không đổi.

### D2 — Tách bridge khỏi DSH host (việc kỹ thuật lớn nhất)
Hôm nay bridge = Cordis plugin inside DSH host, NHƯNG transport là **loopback HTTP** (`AXIO_BRIDGE_PORT`) + launcher CLI đã chạy `bridge-home` riêng ở preview → khả thi. Việc:
1. Port init plugin sang standalone runner trong host CLI (`start-axioren.mjs`).
2. Đổi env `AXIO_DSH_WORK`/`AXIO_DSH_HOME` → `AXIO_WORK`/`AXIO_AGENTS_HOME` (giữ alias 1 release). Verify: goal lifecycle đầy đủ qua CLI host; bridge 366/366 PASS; Mode 1 isolation (`AXIO_ORCHESTRATOR=0`) PASS.

### D3 — Xoá code UI DSH (nửa buổi)
**XOÁ**: `packages/*dsh-web-frontend*` + shell/theme/component DSH còn sót trong `apps/web`; luồng DeepSeek account/auth trong composer; alias token `--dsh-*`; target `build:lib:host` (bundle `@deepseek-ai/dsh-desktop`) + `build:desktop` khỏi `scripts/build.ts` + `.github/workflows`; starter cũ trỏ DSH desktop. **GIỮ**: `extensions/jev-hub-bridge`, `native/sidecar` (Rust), mission-control, python SDK, session store, `.agents/notes` (policy 30 ngày riêng). Verify: build gate MỚI (không còn target dsh) PASS; E2E P6 xanh; grep `dsh-web|deepseek harness` chỉ còn trong `docs/history/`.

### D4 — Dọn kho + docs
ROADMAP G5 → ghi `SUPERSEDED by docs/UI-P6-SPEC.md`; `AXIOREN_UI_PLAN.md` → `docs/history/`; notes "implemented" liên quan UI DSH >30 ngày → `archived/` (policy); `.playwright-mcp/` artifacts cũ dọn; PLAYBOOK + vault HANDOFF chốt entry-point duy nhất.

### Rủi ro & đường lui
- Nếu D2 thất bại (bridge cần Cordis API thật sự của DSH host): giữ **host DSH headless tối thiểu** chỉ làm bridge-runner (không UI), UI vẫn P6 — trạng thái chấp nhận được, user quyết.
- Không bao giờ: xoá session store, xoá bridge/sidecar, xoá cả 2 UI cùng lúc khi P6 chưa PASS.
