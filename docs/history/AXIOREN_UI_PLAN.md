# Kế hoạch giao diện Axioren

> Quyết định 08/12/2026 (user chốt): UI chuẩn là **bản dark full-orchestration hướng P6 AI Auto-Planner** — đặc tả đầy đủ ở [docs/UI-P6-SPEC.md](../UI-P6-SPEC.md). Hướng cũ "UI redesign trên nền UI DeepSeek Harness" (G5 trong [ROADMAP.md](../../ROADMAP.md)) **bị thay thế**, không nghiệm thu theo.

> **Trạng thái 17/12/2026 (D1):** UI P6 native là surface mặc định của `scripts/start-axioren.mjs` (gateway single-origin port 3081); shell DSH cũ chỉ còn qua cờ tường minh `--ui dsh` (có cảnh báo legacy trong launcher). Evidence + E2E: `audit/ui-p6/PLAN-p6-native.md` §5, `audit/ui-p6/evidence/`. RUNBOOK dọn hoàn toàn UI DSH: `docs/UI-P6-SPEC.md` §7 (D2→D4 chờ nghiệm thu của user).

## Hướng mới — Axioren-native, KHÔNG deepseek harness

- Host UI là Axioren CLI web (`scripts/start-axioren.mjs`, port cố định qua `--port`, mặc định 3081; token `--axio-*`), không nhúng shell/session/theme của DSH desktop.
- Frontend: 8 tab Orchestrate · Direct · Board · Graph · Review · Agents · Replay · Apps, cộng Inspector/Trajectory; dark mặc định; `Esc` dừng vật lý; 1 permission dock duy nhất ở tab Review.
- Dữ liệu 100% là projection từ `extensions/jev-hub-bridge` (event log, goal/task lifecycle, workspace review, BYOA CLI adapters); UI không tự tính lifecycle.
- Provider cấu hình qua Settings → Models (NVIDIA NIM: `nemotron-3.5-lightning-30b-a3b`, `glm-5.3-flash`, `minimax-m3.1-flash`, Qwen 3 Coder, Mistral Large 4…). Luồng đăng nhập không có khái niệm tài khoản DeepSeek.
- UI DeepSeek DSH gốc (light "2-Mode Preview") tồn tại đến khi P6 PASS, sau đó dọn theo `docs/UI-P6-SPEC.md` §4.

## Luồng người dùng (giữ nguyên từ G5)

| Bước | Thay đổi | Tiêu chí nghiệm thu |
| --- | --- | --- |
| 1. Vào app | Nhận diện Axioren trên sidebar, tiêu đề chat. Chuyển cấu hình provider ở Settings → Models. | Mở app không cần tài khoản DeepSeek. Mô hình đọc Models vào phiên Direct. |
| 2. Giao việc | Ưu tiên Orchestrate trong điều hướng. Work là form tạo goal, chọn xác minh và đường dẫn đầu ra theo loại tác vụ. | Gửi goal nhận phản hồi từ host. Chuyển tab giữ bản nháp. Người dùng chuyển từ Direct qua một nút. |
| 3. Theo dõi & kiểm tra | Board, Graph, Review, Agents, Replay và Apps hiển thị projection của bridge. Tóm tắt runtime dùng cùng nguồn dữ liệu. | Kiểm tra goal và task theo lifecycle thật, thao tác Pause/Resume đúng kết quả qua reload. Khi mất kết nối, app hiện lỗi và khóa gọi mới. |
| 4. Vận hành & hiện năng | Hoàn thiện cấu hình bridge cho phần phải Desktop, hợp nhất yêu cầu duyệt và nhãn danh mục adapter theo capability. | Cài, lỗi và chạy goal qua profile thật trên Desktop. Kiểm tra cả luồng provider trực tiếp và luồng phải phê duyệt, cùng giữ quyền duyệt. |

Graph dùng thanh điều khiển zoom và khung theo [React Flow](https://github.com/xyflow/xyflow), cùng thao tác kéo vùng trống để dịch sơ đồ theo [Cytoscape.js Panzoom](https://github.com/cytoscape/cytoscape.js-panzoom). Node worker mở chi tiết bằng Enter hoặc Space.

## Nghiệm thu

Checklist tổng và tiêu chí từng tab nằm ở `docs/UI-P6-SPEC.md` §5; bằng chứng ảnh/log nằm ở `audit/ui-p6/`.

## Phần việc của phiên sửa UI gốc DSH (đã chuyển đổi tên sản phẩm)

- P1 — nhận diện: bỏ "DeepSeek Harness" khỏi bề mặt người dùng (PWA manifest, tiêu đề web, productName desktop, CLI, installer, client locale). Bằng chứng: `audit/ui-opencode-parity-2026-12-08/evidence/p1-verification.md`.
- P2 — provider-neutral: chạy được bằng NVIDIA NIM, không cần tài khoản DeepSeek; model picker chỉ có provider NIM. Bằng chứng: `audit/ui-opencode-parity-2026-12-08/evidence/p2-provider-neutral.md`.
- P5/P4/P3 theo hướng cũ (sửa shell client DSH, menu tin nhắn/revert trong client DSH, language pack `vi` cho client DSH) **dừng**: UI chuẩn là front P6 trong `extensions/jev-hub-bridge`, do phiên UI khác giữ. Tính năng tương ứng phải triển khai trên front P6 nếu còn giá trị, theo [docs/UI-P6-SPEC.md](../UI-P6-SPEC.md).
- R1 - prompt model-visible + fixture (09/12): rename danh tính trong system prompt/runtime context/tool text/locale + đồng bộ fixture snapshot (residue 107→11 dòng, phần còn lại là giữ có chủ đích); upgrade guide `docs/upgrade-guide/v0.2.3-alpha.3/axioren-identity-rename/`; E2E runtime: transcript không còn "DeepSeek Harness" (`audit/ui-p6/evidence.md`).
- Nghiên cứu harness ngoài (OpenCode/Claude Code/Gemini CLI) → hướng R2 provider-neutral + auto-assist: `audit/ui-opencode-parity-2026-12-08/HARNESS-RESEARCH-2026-12-09.md`.

## Tài liệu liên quan

[docs/UI-P6-SPEC.md](../UI-P6-SPEC.md) · [cấu hình bridge](../../extensions/jev-hub-bridge/README.md) · [G5 trong roadmap](../../ROADMAP.md)
