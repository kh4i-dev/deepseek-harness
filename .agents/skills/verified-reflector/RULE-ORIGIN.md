# RULE GỐC — Review Gate & Optimal Stopping framework

> **Provenance**: nguyên văn chỉ thị của user (NeNeOwner), 17/12/2026, phiên OpenCode trong workspace Axioren. Bản ghi chứng từ (authoritative copy) — các bản áp dụng: Khối 1 → cuối `SKILL.md` cùng thư mục (DSH + OpenCode project sessions) và `E:\Workspace\Tools\Plugin\verified-hindsight-loop\skills\verified-reflector\SKILL.md` (Antigravity plugin-bundled); Khối 2 + Mục 3 → `review-gate-template.md` cùng hai nơi trên. Additionally ingested vào Hindsight (bank `coding-agent::Axioren`, tài liệu "Rule gốc: Review Gate & Optimal Stopping framework"). Không tự ý sửa nội dung rule này; muốn đổi phải do user chỉ thị.

---

Khung này gồm hai khối tách biệt: khối đầu ghim thẳng vào .agents/skills/verified-reflector/SKILL.md để ngăn hệ thống tự đẻ bản vá thừa sau mỗi phiên, khối sau dùng trực tiếp mỗi khi bạn nhờ AI review code sản phẩm cá nhân.

## 1. Khối ghim vào .agents/skills/verified-reflector/SKILL.md

Dán khối này vào cuối file SKILL.md hiện có để đóng vai trò cổng dừng cho Outer Loop:

## Review Gate & Optimal Stopping (Bắt buộc)

### 1. Phân loại bằng chứng (Chỉ được đề xuất sửa nhóm P0)

Mọi vấn đề tìm thấy từ session trace hoặc Hindsight `recall` PHẢI xếp vào đúng 1 trong 3 nhóm kèm trích dẫn `file:line` hoặc `error_signature`:

- **P0 — Blocker (Được phép xuất `git diff`):**
  - Lỗi thực sự làm fail kiểm chứng cứng (test/lint/typecheck/build) hoặc vi phạm guardrail (lộ secret, chạm core, ghi bank sai).
  - Lỗi lặp lại có hệ thống: cùng một `error_signature` đã xuất hiện ở **>= 2 phiên khác nhau** (xác nhận qua Hindsight `recall`) hoặc từng kích hoạt Circuit Breaker trong phiên hiện tại.
- **P1 — Unverified Risk (CHỈ ghi nhận, CẤM tạo patch):**
  - Giả định về hiệu năng, khả năng mở rộng, hoặc edge case chưa có bằng chứng lỗi thực tế trong trace.
- **P2 — Style / Preference (BỎ QUA hoàn toàn):**
  - Đổi tên, viết lại cú pháp theo gu model, thêm/bớt tầng trừu tượng hoặc refactor khi hệ thống đang chạy đúng.

### 2. Điều kiện dừng cứng (Stop Condition)

- Kết quả **`VERDICT: NO-OP (Không cần vá)`** là một kết quả **thành công và được khuyến khích** nếu không có mục nào đạt chuẩn P0. Không được tự bới thêm lỗi để lấp đầy báo cáo.
- **Tối đa 1 bản vá gọn cho mỗi phiên phản tư** (chọn đúng 1 tầng sửa ưu tiên: `Hard Hook` > `Tool Wrapper` > `Rule/Skill`). Không sửa dàn trải nhiều tầng cùng lúc.
- Không đề xuất sửa ngược lại một quyết định thiết kế đã pass kiểm chứng ở phiên trước nếu không có lỗi mới phát sinh (chống dao động kiến trúc).

### 3. Định dạng đầu ra bắt buộc

- `VERDICT`: `PATCH_PROPOSED` hoặc `NO-OP`
- `EVIDENCE`: Danh sách P0 (nếu có) kèm `error_signature` / `file:line` + số lần lặp.
- `DEFERRED (P1)`: Tối đa 3 gạch đầu dòng ghi nhận rủi ro chưa kiểm chứng (không kèm code sửa).
- `PROPOSED DIFF`: Chỉ xuất khi `VERDICT == PATCH_PROPOSED`.

## 2. Prompt Review Gate cho sản phẩm cá nhân (Chống gõ continue vô hạn)

Mỗi khi bạn làm xong một tính năng nhỏ bằng AI và muốn nhờ AI (hoặc model thứ hai) kiểm tra lại, dán nguyên mẫu này thay cho câu "hãy review và tìm tất cả lỗi còn tồn tại":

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

## 3. Ba chốt kỷ luật cho người cầm lái

Khóa trần 2 vòng review cho mỗi thay đổi: Vòng 1 để bắt lỗi logic/bảo mật rõ ràng, sửa xong chạy lại vòng 2 chỉ để xác nhận lỗi vòng 1 đã hết và không làm gãy thứ khác. Hết vòng 2 mà test/chạy thử đã xanh thì dừng ngay và commit, dù AI có gợi ý thêm gì ở mục [NOTE].

Tách hẳn lượt "sửa lỗi" với lượt "làm đẹp": Không bao giờ cho AI vừa vá bug vừa refactor trong cùng một lượt diff — đây là nguyên nhân hàng đầu khiến công thức số lỗi mới sinh > số lỗi sửa được xảy ra.

Dùng câu hỏi đóng khi gọi model thứ hai: Nếu đã code bằng model A và muốn dùng model B soi lại, bắt buộc đưa kèm đúng mục 0. Phạm vi đã khóa ở trên để model B chỉ kiểm tra đúng 3 tiêu chí đó thay vì đẩy bạn sang một kiến trúc khác hoàn toàn.

---

Bạn chỉ cần chép Khối 1 vào cuối .agents/skills/verified-reflector/SKILL.md trước khi tự tay commit nhánh feat/verified-hindsight-loop là khóa gọn luôn cả Inner Loop lẫn Outer Loop.
