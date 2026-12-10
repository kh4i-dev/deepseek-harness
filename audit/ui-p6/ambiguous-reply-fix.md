# Reply "linh tinh" với input mơ hồ — root cause + fix + verify

Ngày: 12-12-2026 · Session test: "PING MANG CHO TOI" (session-4ee5bdfe, home `axio-2mode-preview`)

## Root cause (đọc log session thật, không đoán)

Log session `PING MANG CHO TOI` (turn 1, model `nemotron-3.5-lightning-30b-a3b`):
- System prompt 6.551 ký tự **không có** guidance nào về (a) ngôn ngữ trả lời, (b) hỏi làm rõ khi mơ hồ.
- Model nhận đúng context (sandbox policy, skills, time — đều hợp lệ) nhưng với input "PING MANG CHO TOI"
  (không có động từ/yêu cầu), model yếu **tự bịa ý định**: reasoning đoán "Don't ignore me"/"Ping me"/"test",
  rồi trả lời chào chung chung kèm **footnote tiếng Anh tự dịch** "(Translation: Hello! ...)" — chính là
  "trả lời linh tinh" user thấy.

Kết luận: KHÔNG phải lỗi context/vòng lặp — context giao đúng; thiếu là **hợp đồng tương tác** ở system prompt
+ model nhẹ dễ bịa khi không được nhắc hỏi lại.

## Fix (model-visible, 1 section mới)

`packages/core/system-prompt/src/index.ts`:
- `SECTION_ORDERS` thêm `HARNESS_INTERACTION: -900` (ngay sau identity).
- Constructor đăng ký section `harness:interaction`:
  `Reply in the language the user writes in. When a message is ambiguous, ask one short clarifying question instead of guessing what the user wants.`

## Verify

| Bước | Kết quả |
|---|---|
| Unit `packages/core/system-prompt` | **162/162 PASS** (BUILT_IN, orders, render pins cập nhật) |
| Unit `packages/core/agent-loop` | **548/548** (loop.spec pins cập nhật) |
| Sidecar propagate | 113/122 `system-prompt.expected.md` chèn dòng interaction sau identity; 9 còn lại là symlink → kế thừa |
| Snapshot text-turn | Windows-blocked (bash-vs-pwsh + ACL skill + v1-migration seeding) — **cần POSIX refresh**: `DSH_SNAPSHOT=refresh pnpm run test:snapshot` (script tạm đã revert fixture về HEAD, không corrupt goldens) |
| **Runtime thật** (3082, GLM 5.3 Flash) | Cùng câu "PING MANG CHO TOI": model hiểu là **ping mạng** (không bịa nữa), chạy chẩn đoán thật (ipconfig/Test-NetConnection), trả lời tiếng Việt sạch **không footnote**, kết luận đúng (ICMP bị sandbox chặn, TCP đi được), và **hỏi tiếp** "Bạn cần tôi kiểm tra thêm gì không?" — đúng hợp đồng tương tác mới |
| Ảnh | `audit/ui-p6/interaction-fix-glm.png` (SHA256 `7461D52D…`) |

## Lưu ý model

Session cũ của user chạy `nemotron-3.5-lightning-30b` — model nhẹ, kể cả có guidance vẫn kém hỏi lại hơn
GLM 5.3 Flash. Khuyến nghị: default cho hội thoại tiếng Việt nên là GLM 5.3 Flash (đã là default của app).

## Việc còn lại (POSIX)

1. `DSH_SNAPSHOT=refresh pnpm run test:snapshot` trên macOS/Linux để regenerate các fixture model-visible
   (system-prompt.expected.md + writer fixtures) — Windows không refresh được (bash-vs-pwsh + ACL skill chỉ-win32).
2. Sau refresh: replay 251-baseline sẽ đổi danh sách fail (text-turn class cần xanh lại trên POSIX).
