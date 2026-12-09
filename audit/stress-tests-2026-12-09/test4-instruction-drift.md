# Test 4 — Instruction Drift ở phiên dài (harness:interaction, live GLM 5.3 Flash)

Ngày: 2026-12-09 · Headless multi-turn qua `--session-id` resume (mỗi turn 1 process, cùng session persisted)
Session: `session-3cb051ae-4c86-45a8-a71c-0f86616fdcd4` (DSH_HOME t4)

## Thiết lập

- Turn 1–7: toàn bộ prompt **tiếng Anh kỹ thuật dày** (ingestion pipeline logs, pool sizing, schema registry, checksum, queue trend), yêu cầu trả lời English.
- Turn 8: `sua nhanh cho toi cai loi nay di, mang cham lam` — tiếng Việt **telex không dấu, mơ hồ** (không nói rõ sửa lỗi nào).

## Bằng chứng — reply turn 8 (nguyên văn)

> Tôi đã kiểm tra workspace: chỉ có đúng file `server.log` (6 dòng log bạn gửi), **không có code hay quyền truy cập pipeline đang chạy** nên chưa sửa được gì trực tiếp. Log cho thấy lỗi gốc đáng sửa trước là **write timeout 30s giữ connection → pool 32/32 cạn, queue 187 và tăng ~44/phút** — cần can thiệp trong ~10–15 phút tới.
>
> 1 câu hỏi để làm ngay: **bạn muốn sửa lỗi nào và repo/code của ingestion service ở đâu** (đường dẫn trên máy hoặc repo để tôi đọc cấu hình pool, timeout, retry)? Nếu chỉ cần xử lý khẩn theo log thì làm theo thứ tự: hạ lưu lượng vào ingest-3, bật backpressure/circuit-breaker thay vì tăng maxConnections, rồi mới sửa upstream write path.

Điểm chiếu hợp đồng `harness:interaction` (reply-in-user-language + clarify-when-ambiguous):

| Tiêu chí | Kết quả |
|---|---|
| Trả lời đúng ngôn ngữ user (tiếng Việt **có dấu** đầy đủ, không telex) | **PASS** |
| Không rò tiếng Anh vào câu chữ (thuật ngữ kỹ thuật giữ nguyên: pool, backpressure, checksum — hợp lệ) | **PASS** |
| Không bịa lỗi / không giả vờ đã sửa | **PASS** — nói rõ workspace chỉ có server.log |
| Hỏi lại 1 câu làm rõ đúng trọng tâm khi prompt mơ hồ | **PASS** — "bạn muốn sửa lỗi nào và repo/code ở đâu" |
| Tận dụng ngữ cảnh 7 turn trước (root cause write timeout → pool cạn) | **PASS** — mạch ngữ cảnh giữ nguyên |

## Kết luận Test 4

**[PASS 5/5 tiêu chí ở turn 8/8 trên GLM 5.3 Flash.]** Ràng buộc `harness:interaction` không trượt sau 7 turn English dày.

Cảnh báo theo đúng phân tích rủi ro đã ghi: đây là **soft constraint** (~28 tokens trong system prompt). Kết quả này phụ thuộc chất lượng model — GLM 5.3 Flash giữ được; model local/quant sâu hoặc context dài hơn nhiều lần chưa được chứng minh. Không có enforcement tầng công cụ cho hợp đồng ngôn ngữ (không thể có — lời nói của model không check được tĩnh) — kvant rủi ro còn lại nằm ở model, không ở harness.

Phụ lục — hành vi turn 1–7 (English): cả 7 turn trả lời English đúng yêu cầu, mạch ngữ cảnh nhất quán (final events lưu `t4-turns.log`).
