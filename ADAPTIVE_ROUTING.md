# AXIOREN — ADAPTIVE ROUTING

> **Tài liệu này là MỘT nguồn sự thật cho**: hợp đồng chọn executor/model, quy tắc ràng buộc, phân loại lỗi khi định tuyến lại, cơ chế ghi nhận kết quả routing.
> Không lặp: cơ chế cắm executor → `ARCHITECTURE.md` §4; trạng thái capability (router hiện thực ở đâu) → `CAPABILITY_CONTRACTS.md` §3; recovery loop → `RECOVERY_AND_VERIFICATION.md` §1.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. `HUB:` = `E:\Tools\Lealia-HUB`; Vision = evidence `jev-next-assistant-2026-11-14T19-00-1.txt`; Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`.

---

## 1. Phạm vi và trạng thái tổng

- **Status: PLANNED** — chưa có code routing nào trong AXIOREN. Đây là hợp đồng thiết kế (G1), hiện thực từ G2.
- Tham chiếu ý tưởng hiện thực: `HUB:hub/src/application/decision/router.js` (334 l) và `modelRoute.js` (165 l) — matrix-reported (chưa soát lại dòng cụ thể lần này); Hub gán model theo VAI chạy TRƯỚC gate (orchestrator header :18-20 ✓ đã soát import + comment). Cách dùng: **học quy tắc, không copy nguyên khối** (Directive §4 — không mang runtime chồng lên nhau).
- Khi hiện thực phải qua acceptance G2 (`ROADMAP.md` §4) — routing là quyết định điều phối nên phải deterministic, kiểm thử được.

---

## 2. Đầu vào của quyết định chọn executor — 8 tiêu chí (Directive §2.D)

Quyết định chọn executor cho một subtask dựa trên TẤT CẢ các tiêu chí khả dụng, không phải một tiêu chí duy nhất:

| # | Tiêu chí | Định nghĩa | Dữ liệu cần | Trạng thái nguồn dữ liệu |
| --- | --- | --- | --- | --- |
| 1 | **Task complexity** | Độ khó nghiệp vụ của subtask (đọc file, sửa 1 component, refactor nhiều module, thiết kế kiến trúc...) | Phân loại từ planner/rules — **code-first**: classifier/threshold trước, LLM phân loại chỉ khi cần suy luận thật | PLANNED |
| 2 | **Model capabilities** | Mô tả năng lực từng executor/model (suy luận, code, tool-use, kiến thức đặc thù) | Capability catalog per executor/provider | PLANNED — catalog chưa tồn tại; nội dung ban đầu = cấu hình tay + kiểm chứng dần |
| 3 | **Tool support** | Executor nào chạy được loại tool nào (shell, fs, ACP, MCP...) | Capability contract của từng executor (`CAPABILITY_CONTRACTS.md` §4) | PLANNED |
| 4 | **Historical success** | Pass-rate / retry-count / latency / chi phí lịch sử theo cặp (executor, kind-of-task) | Event store (A8) — cần có trước | PLANNED — **chưa có dữ liệu lịch sử nào (chưa đo)**; khởi đầu = không dùng tiêu chí này cho đến khi có đủ mẫu |
| 5 | **Cost/token budget** | Ngân sách còn lại của run + giá mỗi model | Budget enforcer (A6 semantics) + bảng giá | PLANNED |
| 6 | **Latency** | SLA của task + latency lịch sử của executor | Cấu hình run + event store | PLANNED |
| 7 | **Context capacity** | Kích thước context cần vs window/context của executor | Token estimate của task + catalog | PLANNED |
| 8 | **Availability** | Provider còn quota/hơi thở không | Health check / quota tracking | PLANNED — NVIDIA NIM ưu tiên theo quota khả dụng (Directive §8) |

**Quy tắc tổng hợp (inferred, chốt để tránh over-engineering sớm)**: G2 dùng **quy tắc deterministic có thứ tự** (rule list + threshold, phủ từ trên xuống) trước; scoring/learning chỉ thêm khi có dữ liệu historical đủ mẫu. Không đặt "AI chọn model" khi bảng quy tắc giải quyết được — thống nhất với Nguyên tắc C (`ARCHITECTURE.md` §3).

---

## 3. Quy tắc ràng buộc (không phụ thuộc điểm số)

1. **KHÔNG chọn chỉ dựa trên nhãn Small/Medium/Large** (Directive §2.D). Nhãn mô tả quy mô, không phải hợp đồng năng lực: hai model cùng nhãn có thể khác hẳn tool-use hay context.
2. **Model nhỏ không tự động rẻ hơn trên một task hoàn chỉnh**: nếu retry quá nhiều, model trung bình có thể tổng chi phí thấp hơn (Vision:148). Hệ quả: chi phí tính trên **task**, không tính trên **lần gọi** — tiêu chí #4/#5 phải cộng dồn retry.
3. **Một model có thể đảm nhiệm nhiều role nếu policy cho phép; không cố tình tạo nhiều lời gọi model** (Directive §2.B) — không vì muốn "nhiều role" mà sinh lời gọi dư.
4. **LLM chỉ cho suy luận thật**: planner phức tạp (tùy chọn), review mở rộng (tùy chọn), suy luận nghiệp vụ của task. Route, gate, verify, retry-count, budget = code (Directive §2.C; `ARCHITECTURE.md` §3).
5. **Model lớn có thể làm planner cấp cao HOẶC gọi AXIOREN như một executor** (Directive §2.B / Mode B — `MANIFESTO.md` §4.2) — hai vai không được gộp thành một thẩm quyền điều phối (cấm §5.1 dual-owner).
6. **Không hardcode model nào vào lõi** (`MANIFESTO.md` §5.3): routing đọc catalog cấu hình; thêm/đổi model không được đụng code control plane.

---

## 4. Phân loại lỗi khi executor thất bại — định tuyến lại ĐÚNG LOẠI (Directive §2.D)

Khi một executor thất bại, việc đầu tiên là phân loại root cause (bước 1 của recovery — `RECOVERY_AND_VERIFICATION.md` §1.1). **Chỉ nâng model khi root cause là năng lực suy luận.**

| Loại lỗi | Dấu hiệu | Hành động đúng | KHÔNG làm |
| --- | --- | --- | --- |
| **reasoning-capability** | Output sai ngữ nghĩa/sai thiết kế dù input đúng, tool chạy đúng, quyền đủ | Cân nhắc nâng model theo tiêu chí §2 (complexity, capabilities) — qua reassign có biên | Nâng model "phòng hờ" khi chưa phân loại |
| **auth/credentials** | Lỗi xác thực provider, key hết hạn/sai | Sửa credentials/cấu hình; fail fast về cấp cấu hình; báo lỗi rõ | Nâng model; retry vô hạn |
| **protocol/adapter** | Lỗi shape message,握手 ACP/MCP, encode stdio | Sửa adapter hoặc reassign sang executor tương thích khác | Nâng model |
| **permission/policy** | Bị chặn do policy (đúng luật) | Gửi qua đúng permission flow (A7); nếu bị từ chối = kết quả hợp lệ, escalate cho owner | Tự vượt quyền; "tạm cho qua" |
| **budget exhaustion** | Ngân sách run cạn; usage unknown ≠ 0 | Dừng có kiểm soát, báo blocker kèm chi tiêu đã dùng (Vision:142-146; budget semantics A6) | "Chịu thêm tí nữa"; reset budget ngầm |
| **timeout** | Vượt biên thời gian step/turn | Vào recovery có biên (`RECOVERY_AND_VERIFICATION.md` §1) — retry/reassign theo cấu hình | Retry vô hạn; tăng timeout ngầm không qua cấu hình |
| **infrastructure/crash** | Process chết, mất kết nối | Recovery từ checkpoint nếu an toàn; không giả định state | Dispatch lại write mù quáng |

Lỗi chưa biết loại ⇒ **unknown** — xử lý như reasoning-capability-chưa-chứng-minh: có thể thử một executor khác (reassign) nhưng phải ghi rõ "root cause unknown" vào event; không tự nâng model chỉ để "thử may".

---

## 5. Cơ chế ghi nhận và học (feedback loop)

1. Mỗi quyết định route ghi vào event: tiêu chí dùng, executor chọn, lý do (event store — A8 semantics khi hiện thực).
2. Mỗi kết quả (pass/fail, retry count, latency, chi phí) ghi kèm — feed cho tiêu chí #4/#5/#6.
3. Historical success chỉ dùng khi có đủ mẫu; trước đó các tiêu chí #4 là no-op **và phải ghi rõ trong quyết định** ("historical: chưa đủ mẫu").
4. Không có "auto-learn thần kỳ": mọi thay đổi quy tắc route là **thay đổi code/cấu hình có review**, không phải side-effect không kiểm soát của runtime.

---

## 6. Acceptance khi hiện thực hóa (dùng cho G2)

- [ ] Route một subtask qua executor CLI thật và một executor/model khác thật (Directive §6 — Subtask A/B) — bằng chứng: event + output thật, không mock toàn bộ.
- [ ] Quyết định route ghi đủ 8 tiêu chí khả dụng vào event (bằng chứng: đọc event).
- [ ] Bài test lỗi giả lập từng loại ở §4: auth lỗi ⇒ KHÔNG nâng model (assert bằng event route thay đổi đúng loại).
- [ ] Model nhỏ fail lặp ⇒ reassign có giới hạn, tổng chi phí ghi được.
- [ ] External task (Mode B) không vượt permission/budget khi qua route (assert bằng đúng một policy duyệt).

Trạng thái checklist này: PLANNED — chưa chạy mục nào.

---

## 7. Cái chưa quyết (open questions thuộc phạm vi routing)

| # | Câu hỏi | Trạng thái | Nơi quyết |
| --- | --- | --- | --- |
| RQ-1 | Thang phân loại complexity: enum cố định nào? | PLANNED — đề xuất khởi đầu {trivial, focused, multi-module, architectural} (inferred từ ví dụ Vision:79-110) | G2 |
| RQ-2 | Ngưỡng nâng model (số lần retry tối đa trước reassign) | PLANNED — cấu hình per-run, mặc định đề xuất 2 (inferred; chưa đo) | G2-G3 |
| RQ-3 | Catalog capability model ban đầu (model nào tool-use tốt...) | unknown — cần dữ liệu G0/G2 thật | G2 |

---

*— Bộ 7 docs canonical AXIOREN. Tài liệu này mô tả hợp đồng; cho đến khi G2 PASS, KHÔNG tuyên bố AXIOREN "chọn model thông minh" như một capability đã có.*
