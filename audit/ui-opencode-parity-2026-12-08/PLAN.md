# AXIOREN UI v5 — phiên sửa UI gốc DSH (kế hoạch cập nhật theo quyết định 08/12)

> Trạng thái: **P1 DONE · P2 DONE (runtime verified)** · phần còn lại của phiên này: dọn danh tính trong prompt + hỗ trợ nghiệm thu P6.
> Quyết định mới (user chốt 08/12, xem `agents-shared/projects/axioren/HANDOFF.md` mục 08/12 (3) và (4)) **ghi đè** hướng G5 "UI redesign trên nền UI DSH" của bản plan cũ 08/12 (giữ nguyên dưới §6 để đối chiếu).
> Phạm vi repo: `E:\Workspace\Projects\Axioren` (fork DSH, nhánh `rust`).

## 0. Hướng mới — UI chuẩn là front P6 Axioren-native

- Đặc tả đầy đủ: [`docs/UI-P6-SPEC.md`](../../docs/UI-P6-SPEC.md) (dark full-orchestration "s6", 8 tab Orchestrate/Direct/Board/Graph/Review/Agents/Replay/Apps + Inspector/Trajectory, 1 permission dock ở Review, projection-only từ `extensions/jev-hub-bridge`, Esc = dừng vật lý).
- **KHÔNG build trên deepseek harness**: UI DeepSeek DSH gốc (light "2-Mode Preview") tồn tại đến khi P6 PASS, sau đó dọn (`docs/UI-P6-SPEC.md` §4). Front P6 do phiên UI khác giữ — phiên này không sửa `extensions/jev-hub-bridge/lib/client.js`.
- Entry point UI: `scripts/start-axioren.mjs` (port cố định qua `--port`, mặc định 3081; token `--axio-*`).

## 1. Phân vai

| Hạng mục | Chủ sở hữu | Trạng thái phiên này |
|---|---|---|
| P1 nhận diện (bỏ "DeepSeek Harness" khỏi bề mặt người dùng) | phiên này | **DONE** — xem §2 |
| P2 provider-neutral (chạy bằng NVIDIA NIM, không cần tài khoản DeepSeek) | phiên này | **DONE** — xem §2 |
| Prompt hệ thống model-visible ("powered by DeepSeek Harness") | phiên này | **CÒN** — đụng snapshot, làm cùng đợt re-record |
| Front P6 (8 tab, Inspector/Trajectory, dark) | phiên UI khác | không đụng |
| Dọn UI DSH gốc | sau khi P6 PASS | chưa tới hạn |
| P5/P4/P3 theo hướng cũ (sửa client DSH: nav, menu tin nhắn/revert, language pack `vi` cho client DSH) | — | **HỦY theo quyết định mới**; nếu còn giá trị thì phải làm trên front P6 |

## 2. Đã xong (bằng chứng)

### P1 — nhận diện
Bằng chứng đầy đủ: [`evidence/p1-verification.md`](evidence/p1-verification.md) · [`evidence/p1-web-report.json`](evidence/p1-web-report.json) · ảnh `evidence/p1-web-{light,dark}.png` · residue `evidence/p1-residue.txt`.

Tóm tắt: PWA manifest (`name: Axioren`, `short_name: AXIO`), `apps/web/index.html` + `vite.config.ts` (title `Axioren`), desktop `productName`/`protocol` (`Axioren`), `apps/desktop/src/locale.ts` ×8 + About panel + CLI launcher + installer (8 locale + 4 header C++), `apps/cli` help/error copy, bundle CLI help (`web-app`, `sdk-app`), client locale (remote-connection, ui-plugin-manager, ui-settings-models, ui-settings-account, ui-sidebar-documentpreview, experimental/cua, experimental/liveshare), plugin locale `llm-pi-ai` ×8, MCP OAuth `client_name`, profile `official` của build env.

Verify: `pnpm run typecheck` 5/5 PASS · `pnpm run build:artifacts` 8/8 PASS (420 artifacts) · `apps/web/dist/index.html` = `<title>Axioren</title>` · manifest build = `Axioren`/`AXIO` · pwa/app-icons 20/20 PASS · desktop focused 49 PASS/3 skip · runtime web: `title=Axioren`, `leakedVisibleText=[]`, ảnh light/dark hash khác nhau.

### P2 — provider-neutral
Bằng chứng: [`evidence/p2-provider-neutral.md`](evidence/p2-provider-neutral.md).

Runtime (launcher `--mode direct --port 3081`, `nimKeyConfigured: true`, MCP ToolOrbit `playwright`): không có màn đăng nhập; model picker chỉ có `NVIDIA NIM` (Nemotron 3.5 Lightning 30B, GLM 5.3 Flash, MiniMax M3.1 Flash, Mistral Large 4 1T, Qwen 3 Coder 480B); gửi `Tra loi bang 1 cau: ban la gi?` → **Completed in 3s**, usage 10.3K token, 1 turn/1 step, 99 tok/s, trả lời tiếng Việt.

## 3. Trạng thái phiên (cập nhật 09/12)

- **R1 — danh tính trong prompt model-visible: DONE.** Source đã rename (system-prompt, harness-dev-context,
  bundle/web-app, tool text, locale) + đồng bộ toàn bộ fixture snapshot: residue `DeepSeek Harness` = 0 file
  trong `snapshots/**`, `scripts/snapshots/**`, `apps/web/tests/expected/**`; residue token `DSH` còn 11 dòng
  là giữ có chủ đích (prompt lịch sử cordis-tool-round, JSDoc `DSH home`, badge brand). Audit token: 946 file,
  0 hằng kỹ thuật bị rơi. Test mirror stale đã sửa: app-boot, plugin-manager, subagent-dsh-sdk,
  plugin-market-generator → focused PASS. Locale bổ sung: inspector-profile ×8, subagent-dsh-sdk ×8,
  claude-code-mods ×5. Upgrade guide: `docs/upgrade-guide/v0.2.3-alpha.3/axioren-identity-rename/` (verify PASS).
- **R1 E2E runtime: DONE** — `../ui-p6/evidence.md`: transcript không còn "DeepSeek Harness", model tự nhận
  "Axioren", 2 ảnh light/dark hash khác nhau (ToolOrbit playwright; MCP `browse` chặn loopback).
- **R2 — front P6: đúng kế hoạch** — không đụng `extensions/jev-hub-bridge/**`; chỉ đọc.
- **R3 — verify:** focused unit PASS (sandbox-policy, plugin-manager, subagent-dsh-sdk, app-boot, market-generator);
  snapshot replay keyless + web built focused: chạy cuối phiên, đối chiếu baseline 251 fail Windows-pre-existing
  (bash/pwsh + EPERM symlink + git/pnpm sandbox). Lưu ý platform: steering golden KHÔNG refresh được trên Windows
  (skill ACL chỉ win32 + tokenizer `{{cwd}}` lỗi) — preview đã tính lại bằng `trajectoryPreviewText` thật.
- **R2e ĐÃ THỰC THI (09/12): plugin llm-failover** — tự thay model khi lỗi, opt-in: packages/llm/llm-failover + 14/14 test + coverage 100% + typecheck 5/5 + gates PASS (chi tiết: HANDOFF 09/12 (2)). Còn lại R2a–R2d/R2f là việc kế hoạch.
- **Mới (yêu cầu user 09/12): nghiên cứu harness ngoài** →
  [HARNESS-RESEARCH-2026-12-09.md](HARNESS-RESEARCH-2026-12-09.md) (OpenCode, Claude Code, Gemini CLI,
  Codex CLI, Aider, Google ADK) — hướng R2a–R2f cho provider-neutral + orchestrator JEV + auto-assist.

## 4. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Sửa prompt làm vỡ snapshot model-visible | sửa source + expected cùng lúc, chạy `test:snapshot` filter nhỏ trước rồi toàn bộ |
| Cướp việc phiên UI khác (front P6) | chỉ đọc `extensions/jev-hub-bridge/lib/client.js`; mọi sửa đổi báo qua vault HANDOFF |
| Dọn UI DSH gốc quá sớm làm hỏng build desktop | dọn sau khi P6 PASS (`docs/UI-P6-SPEC.md` §4) |

## 5. Công cụ kiểm UI

MCP `browse` (extension Brave) **chặn loopback** (body `forbidden`, HTTP 403) → app local phải dùng backend `playwright` qua **MCP ToolOrbit** (`toolorbit_activate('playwright')` → `toolorbit_call`). Script chụp phải assert state đã đổi + hash ảnh khác nhau (bài học memory).

## 6. Bản plan cũ (08/12, đã bị ghi đè — giữ để đối chiếu)

Bản gốc: P1 nhận diện → P2 provider-neutral → P5 shell/nav (sửa `packages/client/ui-sidebar` của DSH) → P4 UX parity OpenCode (menu tin nhắn, queue hint, revert message trong client DSH) → P3 tiếng Việt (language pack `vi` cho 61 module locale của client DSH) → P6 nghiệm thu. Các phase P3/P4/P5 theo hướng đó **không triển khai nữa** vì UI chuẩn là front P6.
