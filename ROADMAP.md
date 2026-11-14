# AXIOREN — ROADMAP

> **Tài liệu này là MỘT nguồn sự thật cho**: thứ tự tiến hành (Directive §9), gates G0-G6, tiêu chí PASS từng gate, bằng chứng cần, và trạng thái tiến độ hiện tại.
> Không lặp: trạng thái capability → `CAPABILITY_CONTRACTS.md` §1.3; điều kiện migration từng nhóm → `MIGRATION_FROM_LEALIA_HUB.md` §3-4; tiêu chí verify/recovery → `RECOVERY_AND_VERIFICATION.md`.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`; research = `AUDIT:JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15.md`.

---

## 0. Cách đọc roadmap

- **Gate** = điểm nghiệm thu: PASS chỉ khi đủ tiêu chí + bằng chứng; thất bại ⇒ ghi blocker, làm lane khác an toàn, không dừng toàn bộ goal (Directive §9).
- Status của gate: `PLANNED` (chưa bắt đầu) · `IN PROGRESS` (đang làm, có việc đã xong) · `PASS` (đã nghiệm thu có bằng chứng) · `BLOCKED` (bị chặn, có lý do ghi rõ).
- **Không tuyên bố VERIFIED khi chưa có bằng chứng runtime**; update trạng thái gate chỉ làm tại tài liệu này.

### Ánh xạ nhãn cũ (để đọc tài liệu audit Lealia-HUB không nhầm)

Research doc dùng nhãn GATE 0-4 theo nghĩa khác. Từ nay AXIOREN dùng nhãn G0-G6 dưới đây:

| Nhãn cũ (research/matrix) | Nghĩa | Gate AXIOREN |
| --- | --- | --- |
| GATE 0 | fork baseline runbook | **G0** |
| GATE 1 | vertical slice seam S1 | **nằm trong G2** |
| GATE 2 | hybrid S2 + quyết owner schedule + migration | **nằm trong G4** |
| GATE 3 | UI redesign | **G5** |
| GATE 4 | parity / retire app-serve | **nằm trong G6** |

---

## 1. Bảng tổng — 7 gates theo Directive §9

| Gate | Tên (Directive §9) | Status hiện tại (2026-11-15 ~02:20 +07) |
| --- | --- | --- |
| G0 | New repository + DSH baseline | **IN PROGRESS** — install DONE; baseline-run verify đang chạy |
| G1 | AXIOREN architectural contracts | **IN PROGRESS** — 7 docs canonical tạo + commit trong phiên này; chờ lead review |
| G2 | Adaptive execution prototype | PLANNED |
| G3 | Crash recovery + verification | PLANNED |
| G4 | Hub capability migration | PLANNED |
| G5 | UI redesign (trên nền UI DSH) | PLANNED |
| G6 | Full acceptance | PLANNED |

---

## 2. G0 — New repository + DSH baseline

**Mục tiêu**: repo AXIOREN độc lập từ DSH hợp lệ, chạy được baseline (build/test/phiên thật) trong môi trường cô lập.

**Đã xong (bằng chứng)**:
- Repo tạo từ clone `--no-hardlinks` của reference `E:\Tools\reference\deepseek-harness` @ `39163dd3...`; remote origin = GitHub upstream + reference local; PROVENANCE ghi nguồn gốc — `PROVENANCE.md` (observed: git HEAD = `39163dd3...`, remotes khớp, kiểm 2026-11-15).
- `pnpm install` DONE 02:03 (+07) — bằng chứng: báo cáo của lead cho phiên này + thư mục `node_modules` tồn tại trong repo (observed 2026-11-15).

**Đang chạy**: baseline-run verify (chạy thật theo runbook research §3) — **kết quả chưa có (chưa đo)**.

**Tiêu chí PASS** (tổng hợp từ runbook research §3.b-3.d):
1. `pnpm run build` xanh — chưa đo.
2. `pnpm run typecheck` xanh — chưa đo.
3. Test baseline tầng chọn (unit gate `check:ci:unit` hoặc theo tầng) xanh, đo thời gian — chưa đo.
4. Một session thật chạy được: 1 turn model NVIDIA NIM qua `pnpm dsh web` scratch (`DSH_HOME` riêng) — chưa đo (chưa gọi model thật qua DSH).
5. Queue/permission/reload giữ nguyên trạng thái (2 message khi bận + permission ask + F5) — chưa đo.
6. Đo baseline CPU/RAM/số process tree (so cấu trúc với Hub daemon baseline 14/11 — chỉ đối chiếu cấu trúc) — chưa đo.
7. Verify không đụng thật: `~/.dsh` không có file mới trước/sau; working tree chỉ untracked `dist/` (expected) — chưa đo.

**Bằng chứng cần để PASS**: log build/typecheck/test; screenshot phiên + turn NIM; số đo CPU/RAM; kết quả so sánh `~/.dsh`; ghi vào results doc do lead chỉ định (kế thừa mẫu `JEV_NEXT_GATE_RESULTS.md`).

**Blocker hiện tại**: không có — đang chờ kết quả verify đang chạy.

---

## 3. G1 — AXIOREN architectural contracts (chính là bộ docs này)

**Mục tiêu**: hợp đồng kiến trúc chốt bằng văn bản trước khi viết code điều phối (Directive §9 bước 2).

**Tiêu chí PASS**:
1. Đủ 7 docs canonical theo Directive §7 — ✓ tạo trong phiên này: `MANIFESTO.md`, `ARCHITECTURE.md`, `CAPABILITY_CONTRACTS.md`, `ADAPTIVE_ROUTING.md`, `RECOVERY_AND_VERIFICATION.md`, `MIGRATION_FROM_LEALIA_HUB.md`, `ROADMAP.md` (này).
2. Mỗi tài liệu một phạm vi duy nhất, không trùng tuyên bố (bản đồ: `MANIFESTO.md` §7) — ✓ thiết kế theo; xác nhận cuối = lead review.
3. Mọi claim capability có status + evidence — ✓ theo `CAPABILITY_CONTRACTS.md` §1.2 (✓ đã soát / matrix-reported / chưa đo được phân biệt rõ).
4. Commit docs-only, không push, không đụng code DSH trong repo — ✓ thực hiện phiên này (commit hash: xem báo cáo worker; giữ nguyên metadata).
5. Lead review chấp nhận — **chưa** (pending).

**Bằng chứng cần**: commit hash + `git show --stat` + phê duyệt lead.

---

## 4. G2 — Adaptive execution prototype (vertical slice)

**Mục tiêu**: chứng minh điều phối thật trên nền mới — seam S1, đúng 11 điểm nghiệm thu Directive §6.

**Tiêu chí PASS**:
1. Goal được tiếp nhận → tách 2 subtask độc lập; Subtask A qua CLI adapter thật, Subtask B qua executor/model adapter khác thật.
2. Phân quyền + budget được thực thi (event + số đo).
3. State + evidence hiển thị đúng trên UI DSH (projection).
4. Reload/restart không mất goal; không tạo run trùng (idempotent).
5. Kết quả trả caller với verdict rõ ràng.
6. Routing contract chạy được ở mức quy tắc deterministic (`ADAPTIVE_ROUTING.md` §2-4) — route decision ghi event đủ tiêu chí.
7. Có tests VÀ runtime evidence; không mock thay toàn bộ nghiệm thu (Directive §6).

**Điều kiện trước**: G0 PASS; audit MCP baseline (OQ-3); chốt event vocabulary (OQ-2).

**Bằng chứng cần**: acceptance run thật (log + event + screenshot + artifact); parity ghi chú hai đường (nếu có).

**Status**: PLANNED.

---

## 5. G3 — Crash recovery + verification

**Mục tiêu**: bounded recovery + evidence-before-completion chạy thật (Directive §2.E-F; §6).

**Tiêu chí PASS**: checklist 11 điểm tại `RECOVERY_AND_VERIFICATION.md` §2.3 — đặc biệt: crash có kiểm soát → phát hiện → resume checkpoint → **không write trùng** (assert trên side-effect đếm được) → re-verify toàn bộ → verdict rõ ràng; verify fail-closed + reviewer fail-closed wire đúng (không nhận claim model).

**Điều kiện trước**: G2 PASS (có run thật để crash).

**Bằng chứng cần**: acceptance crash thật (log trước/sau, diff side-effect, event resume, verify result).

**Status**: PLANNED.

---

## 6. G4 — Hub capability migration

**Mục tiêu**: hybrid S2 + chuyển từng nhóm năng lực theo phase 3 của `MIGRATION_FROM_LEALIA_HUB.md` §3-4.

**Tiêu chí PASS**:
1. Seam S2 (ACP backend "hub") chạy được với shim — task từ DSH subagent registry thực thi qua Hub như backend.
2. Owner schedule chốt bằng văn bản (automations vs DSH schedule) — không còn hai scheduler mờ.
3. Nhóm port đầu tiên (theo `MIGRATION_FROM_LEALIA_HUB.md` §4) parity PASS (cùng input ⇒ cùng output/verdict trên hai đường, không production data).
4. Không vi phạm 5 cấm (`CAPABILITY_CONTRACTS.md` §5) — audit lại trước khi PASS.

**Điều kiện trước**: G3 PASS.

**Bằng chứng cần**: log S2 + parity test result + văn bản owner schedule.

**Status**: PLANNED.

---

## 7. G5 — UI redesign (trên nền UI DSH)

**Mục tiêu**: trải nghiệm AXIOREN trên chính UI DSH (React 18) — redesign, không dựng framework thứ hai (matrix K9/C).

**Tiêu chí PASS**:
1. UI hiển thị đúng state + evidence run (projection — không tự tính lại; matrix A2/A9).
2. Một cửa sổ duyệt permission hợp nhất hai phạm vi (§5.2 cấm — chấm dứt trạng thái "2 dock").
3. Hệ token `--dsh-*` làm gốc, không tạo bộ màu thứ hai (matrix §C OpenDesign).
4. Acceptance theo kỷ luật UI của Lealia-HUB AGENTS §5.3 (áp dụng tương đương): ảnh light + dark, console 0 lỗi, control gốc chưa theme = 0, lint/typecheck sạch.

**Điều kiện trước**: G2 PASS (có dữ liệu thật để hiển thị); có thể song song với G3-G4 ở phần không phụ thuộc run.

**Bằng chứng cần**: ảnh + đo console + lint log.

**Status**: PLANNED.

---

## 8. G6 — Full acceptance

**Mục tiêu**: AXIOREN chứng minh được điều phối + phục hồi thật ở quy mô mục tiêu (Directive FIRST ACTION: "phải chứng minh được trước khi mở rộng toàn bộ sản phẩm").

**Tiêu chí PASS**:
1. Parity tổng các nhóm đã migrate (`MIGRATION_FROM_LEALIA_HUB.md` §3 phase 5).
2. Quyết retire app-serve adapter chỉ khi parity (research §1.b) — có văn bản.
3. Benchmark chi phí (nếu owner duyệt — Directive §8 cấm benchmark tốn phí tự ý).
4. Báo cáo tổng theo Directive FIRST ACTION: files, branch/HEAD, build/tests, DSH modules reused, Hub capabilities selected, routing contract, recovery evidence, blockers.

**Điều kiện trước**: G4, G5 PASS.

**Không thuộc phạm vi tự quyết**: phát hành installer chính thức (Directive §8 — cấm tự), xóa Lealia-HUB (cấm vĩnh viễn theo `MIGRATION_FROM_LEALIA_HUB.md` §1.1).

**Status**: PLANNED.

---

## 9. Unknowns đang mở (chưa đo — trung thực)

- Thời gian `pnpm install`/`build`/test full; CPU/RAM/process của DSH baseline; NIM chạy thật qua DSH — tất cả chờ G0 kết quả đang chạy.
- Effort thật S1/S2 (đều là inferred từ đọc mã).
- MCP support trong baseline `39163dd3` (chưa kiểm).
- Catalog capability model (phụ thuộc dữ liệu G2).

## 10. Quy tắc tiến hành (Directive §9)

- Không dừng toàn bộ goal sau một milestone; tiếp tục việc độc lập, an toàn trong phạm vi đã duyệt.
- Cần quyết kiến trúc/quyền mới ⇒ ghi blocker, làm lane khác nếu có; không tự vượt (`MANIFESTO.md` §5).
- Không: push/force-push, xóa project cũ, ghi đè dữ liệu, benchmark tốn phí, thay desktop production, migrate dữ liệu thật, phát hành installer (Directive §8).

---

*— Bộ 7 docs canonical AXIOREN. Đây là sổ trạng thái tiến độ duy nhất; update sau mỗi gate, kèm bằng chứng.*
