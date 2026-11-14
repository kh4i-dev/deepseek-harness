# AXIOREN — RECOVERY AND VERIFICATION

> **Tài liệu này là MỘT nguồn sự thật cho**: hợp đồng bounded autonomous recovery (trình tự 7 bước, ba cấm) và hợp đồng evidence-before-completion (verify/review/budget/DONE).
> Không lặp: phân loại lỗi đầu vào của recovery → `ADAPTIVE_ROUTING.md` §4; trạng thái capability + budget/permission seams → `CAPABILITY_CONTRACTS.md` §3/§5; gates → `ROADMAP.md`.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. `HUB:` = `E:\Tools\Lealia-HUB`; Vision = evidence `jev-next-assistant-2026-11-14T19-00-1.txt`; Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`.

---

## 1. Bounded autonomous recovery (Directive §2.E)

### 1.1 Trình tự bắt buộc khi worker thất bại — 7 bước, mỗi bước có điều kiện vào/ra và bằng chứng phải ghi

| Bước | Việc | Điều kiện vào/ra | Bằng chứng bắt buộc ghi vào event |
| --- | --- | --- | --- |
| 1 | **Xác định lỗi** | Vào: nhận thất bại (crash, timeout, test đỏ, verdict reject). Ra: đã xếp loại lỗi theo `ADAPTIVE_ROUTING.md` §4 — hoặc `unknown` nếu không xếp được | Loại lỗi + evidence phát hiện (log/exit code/artifact) |
| 2 | **Kiểm tra task state và side effects đã thực hiện** | Ra: danh sách write đã xảy ra (file/commit/network) + trạng thái checkpoint + mức an toàn resume | Liệt kê side-effect + trạng thái state; nếu không kiểm được ⇒ coi là **không an toàn** |
| 3 | **Resume từ checkpoint NẾU an toàn** | An toàn = state nhất quán + không có side-effect mơ hồ (vd: write lửng không rollback được). Mơ hồ ⇒ KHÔNG resume mù, đi bước 4 với state rõ ràng | Điểm checkpoint dùng + lý do an toàn/không an toàn |
| 4 | **Retry CÓ GIỚI HẠN** | Giới hạn: số lần, thời gian, chi phí, quyền — cấu hình per-run. Hết giới hạn ⇒ sang bước 5, không vòng lại | Số lần đã thử + lý do dừng |
| 5 | **Reassign sang executor tương thích khi cần** | Chọn theo routing contract (`ADAPTIVE_ROUTING.md` §2); chỉ khi loại lỗi cho phép (không reassign cho lỗi policy) | Executor mới + lý do reassign |
| 6 | **Re-verify TOÀN BỘ acceptance liên quan** | Không chỉ phần vừa sửa — chạy lại mọi check liên quan subtask (§2) | Kết quả verify mới (kèm danh sách check) |
| 7 | **Escalate nếu không khắc phục an toàn** | Ra: verdict rõ ràng (blocked/rejected) trả caller + blocker ghi lại | Verdict + blocker + evidence đã thử |

Không có trạng thái nào ngoài 7 bước này; "đang thử lại lần thứ N" luôn là bước 4 với N ≤ giới hạn.

### 1.2 Ba cấm tuyệt đối (Directive §2.E — hệ quả châm ngôn 2 của `MANIFESTO.md`)

1. **Không retry vô hạn** — mọi vòng lặp có biên về số lần, thời gian, chi phí và quyền truy cập (Vision:150). Hết biên = escalate (bước 7), không phải "thử thêm một lần nữa".
2. **Không dispatch trùng write** — một side-effect (write file, commit, gọi API đổi state) chỉ có đúng một dispatcher tại một thời điểm; trước khi dispatch lại phải qua bước 2 (biết write cũ ở đâu). Hệ quả: idempotency theo id goal-run (tham chiếu: goal-per-run `HUB:hub/src/application/orchestrator.js:192` — matrix, chưa soát lại dòng); chạy lại sau reload KHÔNG tạo run/write thứ hai.
3. **Không tự vượt quyền để hoàn thành goal** — permission/policy là bất biến trong recovery; không nâng quyền, không bỏ check, không "tạm cho qua". Không vượt được ⇒ escalate.

### 1.3 Mapping thành phần hiện có — tham chiếu và trạng thái trong AXIOREN

| Nhu cầu recovery | Thành phần tham chiếu | Evidence | Status trong AXIOREN |
| --- | --- | --- | --- |
| Retry có tran | `jevRetryBudget` đếm trong lớp quyết định — LUAT 3 | `HUB:hub/src/application/orchestrator.js:1-12` ✓ đã soát (header); :171 (matrix, chưa soát dòng) | PLANNED (port/wire) |
| Vòng điều phối duy nhất có gate verify/review | Trình tự orchestrator | `orchestrator.js:1-12` ✓ đã soát ("ĐÂY LÀ NƠI DUY NHẤT chạy trình tự... Không viết lại ở adapter/CLI/UI") | PLANNED |
| Checkpoint **phiên** | Session persistence JSONL bền | `packages/bundle/base/cordis.patch.yml:138-141` ✓ đã soát | KEPT-AS-IS — recovery KHÔNG đổi persistence |
| Checkpoint **run-level** | — | — | PLANNED (G3) — chưa có |
| Kiểm side-effect | Worktree isolation của run | `HUB:hub/src/application/worktree.js:14-15` (chủ sở hữu `git worktree` duy nhất; strategy `git` :49 — matrix) | PLANNED (A3) |
| Reassign executor | Subagent registry multi-provider | `packages/subagent/subagent/src/index.ts:252-271` ✓ đã soát | Cơ chế KEPT-AS-IS; logic reassign PLANNED |
| Detect lỗi (giám sát) | Event stream + verdict | A8 projection (`CAPABILITY_CONTRACTS.md` §3) | PLANNED |
| Budget như biên dừng | Một ngân sách/run; unknown ≠ 0 | `HUB:hub/src/application/budget.js:1-38` ✓ đã soát | PLANNED (A6) |
| Re-verify sau sửa | Verify engine chạy node | `HUB:hub/src/application/verify.js` ✓ đã soát | PLANNED (A5) |

---

## 2. Evidence before completion (Directive §2.F)

### 2.1 Bốn quy tắc cứng

1. **Worker tự báo PASS không có nghĩa task đã đạt.** Claim của model/worker chỉ là CLAIM; kết luận thuộc verify engine và reviewer độc lập.
2. **Verification = chạy thật, bởi node, không phải model tự khai** — mỗi check đo một đại lượng cụ thể: `file-exists`, `node-syntax`, `contains`, `not-contains`, `size-at-least`, `command`, `http`; plan là dữ liệu (JSON), đường dẫn chỉ nằm trong root, pattern regex hợp lệ mới nhận — `HUB:hub/src/application/verify.js:1-17` ✓ đã soát. Bài học gốc (AGENTS §3 Lealia-HUB): "test xanh là chưa đủ" — assertion phải đo đúng đại lượng cần chứng minh.
3. **Review fail-closed, độc lập với người chạy**: chấp nhận CHỈ KHI verify THẬT đã pass VÀ model review không phản đối VÀ có đủ bằng chứng diff; thiếu bằng chứng diff ⇒ không tự động duyệt dù model nói approved — `HUB:hub/src/application/decision/reviewer.js:476-480` ✓ đã soát (`approved = passed && r.approved === true && !problem`; comment P1.1 FAIL-CLOSED :476). Finding của model reviewer luôn mang nhãn `unverified` — bằng chứng thật vẫn là verify — `reviewer.js:9-10` ✓ đã soát. Bài học "review chết âm thầm" (task báo xong khi reviewer chưa chạy): `reviewer.js:13-16` ✓ đã soát.
4. **Budget là bằng chứng biên**: thiếu usage (null/không phải số) ⇒ `unknown()` = true; caller PHẢI dừng gọi provider tiếp thay vì coi thiếu usage là 0 — `HUB:hub/src/application/budget.js:1-6,19-35` ✓ đã soát.

### 2.2 Ma trận "ai xác nhận gì"

| Cơ sở | Bằng chứng ĐƯỢC tính | KHÔNG được tính |
| --- | --- | --- |
| Verify plan | Kết quả lệnh/artifact/runtime do node chạy | Claim PASS của worker; screenshot không có lệnh; "tôi đã chạy" |
| Reviewer | Findings diff-scoped + quyết định fail-closed | "Tự review rồi"; review của chính người viết code cho chính code đó |
| Budget | Số usage đo được từ provider | ước lượng; usage thiếu coi là 0 (cấm) |
| Route decision | Event ghi tiêu chí + lý do | Trực giác/model tự nói "nên dùng model lớn" không ghi event |
| DONE của goal | Gate tương ứng PASS với evidence (`ROADMAP.md`) | Cộng dồn PASS từng phần thành DONE khi chưa đủ gate |

### 2.3 Nghiệm thu vertical slice recovery (checklist G3 — nguồn: Directive §6)

- [ ] Một goal được tiếp nhận, tách thành hai subtask độc lập.
- [ ] Subtask A chạy qua một CLI adapter **thật**; Subtask B qua một executor/model adapter **khác**.
- [ ] Phân quyền và budget được thực thi (có event + số đo).
- [ ] Một worker được mô phỏng **crash có kiểm soát**.
- [ ] AXIOREN phát hiện crash và phục hồi từ checkpoint.
- [ ] Không thực hiện write trùng (assert trên side-effect đếm được, không assert trên "không thấy lỗi").
- [ ] Verification và review kiểm tra **sản phẩm** (artifact/diff/runtime), không kiểm tra lời nói.
- [ ] UI DSH-based hiển thị đúng state và evidence (projection — không tự tính).
- [ ] Reload/restart không làm mất goal (idempotency run).
- [ ] Kết quả trả về caller với verdict rõ ràng.
- [ ] Có tests VÀ runtime evidence; **không lấy mock thay toàn bộ nghiệm thu** (Directive §6).

Trạng thái checklist: PLANNED — chưa chạy mục nào; chạy ở G3 (`ROADMAP.md` §5).

---

## 3. Trạng thái tổng hợp

- Hợp đồng này: **chốt tại G1** (commit docs này).
- Hệ thống đáp ứng hợp đồng: **PLANNED** — các thành phần tham chiếu tồn tại ở Lealia-HUB (những dòng ✓ đã soát ở trên) và nền DSH (KEPT-AS-IS), nhưng **chưa có gì được nối vào AXIOREN**; cho đến khi G3 PASS, không tuyên bố AXIOREN "tự phục hồi" hoặc "verify độc lập" như capability đã có (`CAPABILITY_CONTRACTS.md` §1.3).

---

*— Bộ 7 docs canonical AXIOREN. Châm ngôn 2 và 3 của `MANIFESTO.md` sống hoặc chết ở tài liệu này.*
