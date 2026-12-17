# REVIEW GATE — mẫu prompt review ngoài + kỷ luật người cầm lái

> Nguồn: framework người dùng chốt 17/12/2026. **Khối 2**: dán NGUYÊN MẪU này thay cho câu "hãy review và tìm tất cả lỗi còn tồn tại" khi nhờ AI (hoặc model thứ hai) review code sản phẩm cá nhân. **Mục 3**: ba chốt kỷ luật cho người cầm lái. Khối 1 (Review Gate & Optimal Stopping) đã ghim vào cuối `SKILL.md` cùng thư mục — cổng dừng cho Outer Loop.

## Khối 2 — Prompt Review Gate (dán nguyên mẫu khi nhờ review)

```markdown
# REVIEW GATE — KIỂM CHỨNG CÓ ĐIỀU KIỆN DỪNG

## 0. Phạm vi đã khóa (Acceptance Criteria)
- Mục tiêu tính năng: [Mô tả 1–2 câu chức năng cần chạy đúng]
- 3 tiêu chí nghiệm thu bắt buộc:
  1. [Ví dụ: Nhập sai định dạng không crash, trả thông báo rõ]
  2. [Ví dụ: Không lộ API key / token ra log hoặc mã nguồn]
  3. [Ví dụ: Mất mạng / API timeout thì retry 2 lần rồi báo lỗi sạch]
- Kết quả chạy thực tế hiện tại: [Ví dụ: build xanh, đã chạy thử 3 case chính OK]
- Diff cần soi: [Dán `git diff` hoặc chỉ định 1–2 file vừa sửa]

## 1. Luật chấm điểm (Cấm Overcorrection)
Bạn là cổng kiểm duyệt phát hành, KHÔNG phải người thiết kế lại kiến trúc.
- Chỉ báo lỗi khi có bằng chứng cụ thể tại `file:line`.
- Phân loại rõ:
  - **[BLOCKER]:** Vi phạm trực tiếp tiêu chí nghiệm thu ở mục 0, gây crash, sai logic dữ liệu, hoặc lỗ hổng bảo mật thật.
  - **[NOTE]:** Rủi ro lý thuyết chưa xảy ra (chỉ liệt kê tối đa 3 dòng, KHÔNG viết code sửa).
- **CẤM** đề xuất: đổi tên biến, tách thêm class/layer, thêm cache/queue cho tương lai, hoặc tối ưu hiệu năng khi chưa có số đo chậm thật.
- Nếu không tìm thấy `[BLOCKER]` nào, trả lời ngắn gọn đúng 1 dòng: **`VERDICT: SHIP`** và dừng ngay. Không cố tìm lỗi cho có.

## 2. Giới hạn đầu ra
- `VERDICT`: `FIX_REQUIRED` hoặc `SHIP`
- `BLOCKERS`: Danh sách lỗi `[BLOCKER]` + hướng sửa tối thiểu (chạm ít dòng nhất, không refactor xung quanh).
- `NOTES`: Tối đa 3 dòng (không bắt buộc sửa).
```

## Mục 3 — Ba chốt kỷ luật cho người cầm lái

1. **Khóa trần 2 vòng review cho mỗi thay đổi:** Vòng 1 để bắt lỗi logic/bảo mật rõ ràng, sửa xong chạy lại vòng 2 chỉ để xác nhận lỗi vòng 1 đã hết và không làm gãy thứ khác. Hết vòng 2 mà test/chạy thử đã xanh thì dừng ngay và commit, dù AI có gợi ý thêm gì ở mục [NOTE].
2. **Tách hẳn lượt "sửa lỗi" với lượt "làm đẹp":** Không bao giờ cho AI vừa vá bug vừa refactor trong cùng một lượt diff — đây là nguyên nhân hàng đầu khiến công thức số lỗi mới sinh > số lỗi sửa được xảy ra.
3. **Dùng câu hỏi đóng khi gọi model thứ hai:** Nếu đã code bằng model A và muốn dùng model B soi lại, bắt buộc đưa kèm đúng mục 0 (phạm vi đã khóa) để model B chỉ kiểm tra đúng 3 tiêu chí đó thay vì đẩy bạn sang một kiến trúc khác hoàn toàn.
