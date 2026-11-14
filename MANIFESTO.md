# AXIOREN — MANIFESTO

> **Tài liệu này là MỘT nguồn sự thật cho**: danh tính sản phẩm, ba châm ngôn, hai mode vận hành, ranh giới chủ quyền (authority) không thỏa hiệp, và bản đồ bộ tài liệu canonical.
> Không lặp lại: trạng thái capability → `CAPABILITY_CONTRACTS.md`; kiến trúc → `ARCHITECTURE.md`; chọn executor → `ADAPTIVE_ROUTING.md`; recovery/verify → `RECOVERY_AND_VERIFICATION.md`; chuyển từ Lealia-HUB → `MIGRATION_FROM_LEALIA_HUB.md`; tiến độ/gates → `ROADMAP.md`.
> Tạo 2026-11-15 (~02:10 +07) theo directive Product Owner "AXIOREN — PROJECT FOUNDATION DIRECTIVE" — evidence: `E:\Tools\Lealia-HUB\.claude\goal\chatgpt-bridge\evidence\jev-next-user-2026-11-14T19-00-1.txt` (dưới đây gọi là **Directive**). Từ vựng trạng thái và quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1.

---

## 1. Định danh

| Mục | Giá trị | Nguồn |
| --- | --- | --- |
| Tên | **AXIOREN** | Directive §PRODUCT IDENTITY; vision ChatGPT `E:\Tools\Lealia-HUB\.claude\goal\chatgpt-bridge\evidence\jev-next-assistant-2026-11-14T19-00-1.txt` (dưới đây gọi là **Vision**) |
| Category | Adaptive AI Orchestration & Execution Platform | Directive |
| Tagline | **One Goal. The Right Intelligence. Verified Outcomes.** — Một mục tiêu. Đúng trí tuệ. Kết quả có kiểm chứng. | Directive |
| Cội nguồn tên | gợi axiom (nguyên lý) + orchestration (điều phối) + adaptive. Chỉ tra cứu sơ bộ, **chưa xác minh nhãn hiệu / tên miền**. | Vision (tự ghi nhận); mức: inferred |
| Tên nội bộ cũ | "JEV / JEV NEXT" trong tài liệu audit của Lealia-HUB ≡ AXIOREN — đổi tên theo Vision 14/11. Đọc tài liệu audit cũ phải hiểu "JEV Next" = AXIOREN. | Vision:526 ("Mình chọn AXIOREN thay cho Lealia-HUB/JEV như tên sản phẩm mới") |
| Kế nhiệm | Lealia-HUB (`E:\Tools\Lealia-HUB`) — **giữ nguyên làm reference, KHÔNG xoá / KHÔNG rename** | Directive §5; `PROVENANCE.md:7` |
| Nền kỹ thuật ban đầu | fork DeepSeek Harness (DSH), verified checkout `39163dd30f703a79079e2d2446545cff3c453738`, MIT | `PROVENANCE.md:3-8` |
| Workspace | `E:\Workspace\Projects\Axioren` | Directive §5; repo hiện hữu (observed, git HEAD = `39163dd3...` tại thời điểm tạo docs này) |

**AXIOREN là gì / không phải gì** (Directive §1):

- **Là**: nền tảng điều phối AI (orchestration) hoạt động độc lập; nhận goal từ user hoặc nhiệm vụ từ model lớn / agent / hệ thống bên ngoài; chia thành DAG/subtask; chọn executor theo độ khó; điều khiển CLI, ACP, MCP, process stdin/stdout, model API, GUI backend; giám sát, resume/retry/reassign/repair; verify/review độc lập; giữ checkpoint, memory, audit evidence; chỉ công nhận DONE khi acceptance đạt.
- **Không phải**: chỉ một AI Coding IDE; một DSH fork thuần không thêm gì; một hệ hardcode vào DSH, NVIDIA, Codex, OpenCode hay bất kỳ model nào; một chồng nhiều runtime lên nhau.

---

## 2. Ba châm ngôn

Ba nguyên tắc chi phối toàn bộ thiết kế (Directive §PRODUCT IDENTITY). Mỗi châm ngôn có đúng một tài liệu hiện thực hoá chi tiết:

1. **Không dùng model lớn cho mọi việc.**
   Executor/model được chọn theo hợp đồng routing 8 tiêu chí — không theo thói quen, không theo nhãn S/M/L đơn thuần.
   → Chi tiết và hợp đồng: `ADAPTIVE_ROUTING.md`.
2. **Không để agent thất bại trong im lặng.**
   Mọi thất bại phải được phát hiện, phân loại, ghi event, và có một trong: phục hồi có biên, reassign, hoặc escalate với verdict rõ ràng. Không có trạng thái "đang treo vô định".
   → Chi tiết: `RECOVERY_AND_VERIFICATION.md` §1.
3. **Không công nhận hoàn thành khi chưa có bằng chứng.**
   Worker tự báo PASS không tạo ra kết luận; chỉ bằng chứng chạy thật (test/diff/artifact/runtime) + review độc lập fail-closed mới tạo ra.
   → Chi tiết: `RECOVERY_AND_VERIFICATION.md` §2.

---

## 3. Thước đo thành công

AXIOREN không được đo bằng số agent hay số dòng code, mà bằng **số nhiệm vụ hoàn thành đúng, có bằng chứng, với chi phí và rủi ro được kiểm soát** (Vision:528). Hệ quả: mọi gate trong `ROADMAP.md` yêu cầu bằng chứng nghiệm thu, không yêu cầu "nhiều tính năng".

---

## 4. Hai mode vận hành (Directive §3)

### 4.1 Mode A — AXIOREN as Leader

```
User → AXIOREN (planner/rules) → selected executors → verification → result
```

AXIOREN đứng đầu: nhận mục tiêu trực tiếp từ user, tự lập kế hoạch, tự chọn và điều phối executor, tự verify trước khi trả kết quả.

### 4.2 Mode B — AXIOREN as Delegated Executor

```
External LLM/agent → AXIOREN task contract → internal orchestration → verified result → external caller
```

AXIOREN đứng dưới: nhận nhiệm vụ ủy thác từ một model lớn hoặc hệ thống AI khác, tự chia nhỏ và thực thi bên trong, rồi báo kết quả **đã verify** về cho hệ thống giao việc. External caller là người đề xuất nhiệm vụ, không phải người điều phối bên trong AXIOREN.

### 4.3 Điều kiện của Mode B

- Delegation qua **interface chuẩn**, có **xác thực** và **capability contract** — status: PLANNED (chưa có interface nào được hiện thực; xem `ARCHITECTURE.md` §7, `CAPABILITY_CONTRACTS.md` §4).
- Kết quả trả về caller phải kèm **verdict rõ ràng** (verified / rejected / blocked) và evidence tham chiếu (Directive §6).

---

## 5. Ranh giới không thỏa hiệp

Đây là các nguyên tắc chủ quyền. Vi phạm bất kỳ dòng nào = sai kiến trúc, không phải "tối ưu".

1. **Một run — một chủ sở hữu thẩm quyền.** Không tạo hai chủ sở hữu có thẩm quyền cho cùng một run (Directive §3; §2.E). Bản kỹ thuật hoá của ranh giới này là "năm cấm dual-owner" — một nguồn duy nhất tại `CAPABILITY_CONTRACTS.md` §5.
2. **External caller không tự vượt qua local permission, budget hoặc owner policy** (Directive §3). Mọi nhiệm vụ ủy thác đi qua đúng policy engine của run; không có đường tắt "vì caller lớn tuổi hơn".
3. **Không hardcode vào DSH, NVIDIA, Codex, OpenCode hay bất kỳ model nào** (Directive §1). Model và executor là thứ được cắm vào, không phải nền móng của bản sắc.
4. **Không retry vô hạn, không dispatch trùng write, không tự vượt quyền để hoàn thành goal** (Directive §2.E) — chi tiết vận hành tại `RECOVERY_AND_VERIFICATION.md` §1.2.

---

## 6. Hai mode áp lên cùng một lõi

Mode A và Mode B không phải hai sản phẩm: cùng một control plane, cùng hợp đồng verify, cùng policy — chỉ khác **ai giao goal** (user hay hệ thống bên ngoài) và **ai nhận kết quả**. Điều này là hậu quả trực tiếp của ranh giới §5.1: dù mode nào, quyền điều phối trong run luôn thuộc một owner duy nhất (AXIOREN control plane), và thẩm quyền gốc luôn thuộc owner policy của máy.

---

## 7. Bản đồ bộ tài liệu canonical (Directive §7)

Bảy tài liệu + PROVENANCE, mỗi tài liệu một phạm vi duy nhất; **không có hai tài liệu nào cùng tuyên bố một nguồn sự thật**:

| Tài liệu | MỘT nguồn sự thật cho |
| --- | --- |
| `MANIFESTO.md` (này) | danh tính, châm ngôn, mode, ranh giới thẩm quyền, bản đồ tài liệu |
| `ARCHITECTURE.md` | kiến trúc: control plane độc lập, deterministic control, universal executors, nền DSH fork, tổng quan seams, dòng dữ liệu Mode A/B |
| `CAPABILITY_CONTRACTS.md` | trạng thái từng capability (KEEP DSH / ADAPT FROM HUB), hợp đồng seams S1-S3, năm cấm dual-owner, từ vựng status + quy ước bằng chứng |
| `ADAPTIVE_ROUTING.md` | hợp đồng chọn executor/model, phân loại lỗi định tuyến lại |
| `RECOVERY_AND_VERIFICATION.md` | hợp đồng recovery có biên + hợp đồng evidence-before-completion |
| `MIGRATION_FROM_LEALIA_HUB.md` | thứ tự, điều kiện, giới hạn chuyển năng lực từ Lealia-HUB |
| `ROADMAP.md` | gates G0-G6 (thứ tự Directive §9), tiêu chí PASS, bằng chứng cần, trạng thái tiến độ |
| `PROVENANCE.md` | nguồn gốc repo, license, upstream tracking (tài liệu provenance, không tuyên bố capability) |

Khi hai tài liệu có vẻ mâu thuẫn: tài liệu sở hữu phạm vi đó (bảng trên) thắng; chỗ còn lại phải sửa cho khớp — không giữ hai cách nói.

---

*— Bộ 7 docs canonical AXIOREN, tạo theo Directive §7. Mọi thay đổi danh tính/châm ngôn/mode phải bắt đầu từ tài liệu này.*
