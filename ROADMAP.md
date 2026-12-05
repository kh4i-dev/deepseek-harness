# AXIOREN — ROADMAP

> **Tài liệu này là MỘT nguồn sự thật cho**: thứ tự tiến hành (Directive §9), gates G0-G6, tiêu chí PASS từng gate, bằng chứng cần, và trạng thái tiến độ hiện tại.
> Không lặp: trạng thái capability → `CAPABILITY_CONTRACTS.md` §1.3; điều kiện migration từng nhóm → `MIGRATION_FROM_LEALIA_HUB.md` §3-4; tiêu chí verify/recovery → `RECOVERY_AND_VERIFICATION.md`.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`; research = `AUDIT:JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15.md`.

---

## 0. Cách đọc roadmap

- **Gate** = điểm nghiệm thu: PASS chỉ khi đủ tiêu chí + bằng chứng; thất bại ⇒ ghi blocker, làm lane khác an toàn, không dừng toàn bộ goal (Directive §9).
- Status của gate: `PLANNED` (chưa bắt đầu) · `IN PROGRESS` (đang làm, có việc đã xong) · `PASS` (đã nghiệm thu có bằng chứng) · `BLOCKED` (bị chặn, có lý do ghi rõ) · `PARTIAL` (đã kiểm một phần) · `VERIFIED` (đã có evidence đúng phạm vi).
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

| Gate | Tên (Directive §9) | Status hiện tại (cập nhật G0 2026-12-06; các gate khác theo R-008) |
| --- | --- | --- |
| G0 | New repository + DSH baseline | **PARTIAL** — đã sync baseline `dsh-v0.2.3-alpha.3` (`841f76d3c5`); `build` (10/10) và `typecheck` (5/5) PASS; direct model-live UI chưa nghiệm thu |
| G1 | AXIOREN architectural contracts | **PARTIAL** — canonical contracts có; trạng thái thực và phần chưa tích hợp xem R-008 |
| G2 | Adaptive execution prototype | **PARTIAL** — scheduling/dependency có runtime proof; budget và role routing chưa tích hợp |
| G3 | Crash recovery + verification | **PARTIAL** — recovery/inventory có nghiệm thu; kết quả chưa rõ bị BLOCKED |
| G4 | Hub capability migration | PLANNED |
| G5 | UI redesign (trên nền UI DSH) | **PARTIAL** — workspace Orchestrate đã redesign trọn hệ "Quiet Workspace" đo được (0 lỗi AA, ảnh light/dark 51 màn, E2E 9/9); còn hợp nhất quyền duyệt và nghiệm thu bản phân phối Desktop |
| G6 | Full acceptance | PLANNED |

---

### Trạng thái độc lập và nhãn triển khai

Báo cáo hiện hành: JEV-R-008 (`C:/Users/My PC/.codex/outputs/axioren-r008-20261115-170013/REPORT.md`). Báo cáo và evidence cũ được giữ nguyên; trạng thái dưới đây không chuyển faux thành model-live hoặc desktop-live.

| Nhãn triển khai | Ánh xạ canonical | Trạng thái |
|---|---|---|
| Legacy Gate 0 | G0 baseline | PARTIAL: focused baseline/build/runtime, chưa direct NIM UI mới |
| Legacy Gate 1/1.5 | Một phần G2/G3 | VERIFIED cho slice faux; exactly-once chỉ trong các điều kiện đã kiểm |
| Legacy Gate 2/2.1 | Một phần G3/G4 | VERIFIED cho declared-write, inventory/review và bounded recovery đã kiểm; migration còn PARTIAL |
| Legacy Gate 3 | Observation UI của G5 | VERIFIED prototype event-fed views/replay; full UI redesign chưa làm |
| Gate 3.5R | Remediation các điều kiện nền của G2/G3 | VERIFIED cho năm P1 / CONDITIONAL GO: 148 tests và 19 runtime checks; xem giới hạn R-008 |
| Gate 3.6 | Một phần G4 migration | PLANNED: worktree/merge ownership, adapter registration |
| Product Gate 4 | Phần product flows thuộc G2/G5/G6 | PARTIAL: có Direct/Orchestrate và goal composer. Còn desktop lifecycle và benchmark |
| Product Gate 5 | G5 UI/UX | PARTIAL: hệ thiết kế "Quiet Workspace" đã đo được trên Orchestrate + Direct (0 lỗi tương phản AA, font sàn 12px, focus ring đầy đủ — `audit/ui-redesign/`); còn desktop acceptance và dock quyền duyệt |

GUI EXE/Electron, Tailscale, Telegram và Discord vẫn PLANNED. NIM dispatcher/reviewer helper có tests và saved MODEL-LIVE evidence nhưng chưa được host engine sử dụng như product flow; không gọi đây là integration hoàn thành. Gate tiếp theo chỉ mở khi Gate 3.5R có verdict theo đúng phạm vi nghiệm thu.


## 2. G0 — New repository + DSH baseline

**Mục tiêu**: repo AXIOREN độc lập từ DSH hợp lệ, chạy được baseline (build/test/phiên thật) trong môi trường cô lập.

**Đã xong (bằng chứng)**:
- Repo ban đầu tạo từ clone `--no-hardlinks` của reference `E:\Tools\reference\deepseek-harness` @ `39163dd3...`; remote origin = GitHub upstream + reference local; Metadata ghi nguồn gốc — `PROVENANCE.md` (observed 2026-11-15).
- Đã đồng bộ baseline upstream lên tag `dsh-v0.2.3-alpha.3` (`841f76d3c5`) trên nhánh `sync/dsh-v0.2.3-alpha.3`: merge commit `8bc4bbf23d` và bản vá tương thích client `1d2e9b6437` (`ui-brand-official`, `ui-chat`, `ui-tool`, `axioren-observability`) (observed 2026-12-06).
- `pnpm install` DONE trong `.worktrees/dsh-sync` (454 workspace projects, cập nhật `pnpm-lock.yaml`, exit 0, observed 2026-12-06).

**Kết quả current**: trên baseline `dsh-v0.2.3-alpha.3`, `pnpm run build` (10/10 gates) và `pnpm run typecheck` (5/5 gates) đều PASS; direct model-live UI chưa được nghiệm thu mới. Các checklist chưa đủ dưới đây không tự trở thành PASS.

**Tiêu chí PASS** (tổng hợp từ runbook research §3.b-3.d):
1. `pnpm run build` xanh — **PASS** trên `dsh-v0.2.3-alpha.3` (`10 passed, 0 failed, 0 skipped` trong `283.11s`; 410 client artifacts, 3 public values; observed 2026-12-06).
2. `pnpm run typecheck` xanh — **PASS** trên `dsh-v0.2.3-alpha.3` (`5 passed, 0 failed, 0 skipped` trong `28.18s`: `Host Typert`, `host compiler`, `client compiler`, `client aggregate check`, `host aggregate check`; observed 2026-12-06).
3. Focused baseline tests: trước sync đã VERIFIED 32 tests home-paths/startup và 148 tests package bridge (R-008); sau sync `dsh-v0.2.3-alpha.3` đã chạy focused unit tests cho các package client vừa sửa (`axioren-observability`, `ui-brand-official`, `ui-chat/ToolActivityView`, `ui-tool/chat-ptc-subcalls`: 6 files, 41/41 tests PASS; đang chờ thêm kết quả bridge/E2E từ swarm). Không thay bằng claim full-suite PASS.
4. Một session thật chạy được: 1 turn model NVIDIA NIM qua `pnpm dsh web` scratch (`DSH_HOME` riêng) — chưa đo (chưa gọi model thật qua DSH).
5. Queue/permission/reload giữ nguyên trạng thái (2 message khi bận + permission ask + F5) — chưa đo.
6. Đo baseline CPU/RAM/số process tree (so cấu trúc với Hub daemon baseline 14/11 — chỉ đối chiếu cấu trúc) — chưa đo.
7. Verify không đụng thật: `~/.dsh` không có file mới trước/sau; working tree chỉ untracked `dist/` (expected) — chưa đo.

**Bằng chứng cần để PASS**: log build/typecheck/test; screenshot phiên + turn NIM; số đo CPU/RAM; kết quả so sánh `~/.dsh`; ghi vào results doc do lead chỉ định (kế thừa mẫu `JEV_NEXT_GATE_RESULTS.md`).

**Blocker hiện tại**: direct model-live UI và các tiêu chí G0 còn thiếu vẫn chưa nghiệm thu; xem R-008.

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

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

---

## 5. G3 — Crash recovery + verification

**Mục tiêu**: bounded recovery + evidence-before-completion chạy thật (Directive §2.E-F; §6).

**Tiêu chí PASS**: checklist 11 điểm tại `RECOVERY_AND_VERIFICATION.md` §2.3 — đặc biệt: crash có kiểm soát → phát hiện → resume checkpoint → **không write trùng** (assert trên side-effect đếm được) → re-verify toàn bộ → verdict rõ ràng; verify fail-closed + reviewer fail-closed wire đúng (không nhận claim model).

**Điều kiện trước**: G2 PASS (có run thật để crash).

**Bằng chứng cần**: acceptance crash thật (log trước/sau, diff side-effect, event resume, verify result).

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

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

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

---

## 7. G5 — UI redesign (trên nền UI DSH)

[Kế hoạch giao diện Axioren](AXIOREN_UI_PLAN.md) mô tả thứ tự triển khai và nghiệm thu các luồng Direct và Orchestrate.

**Mục tiêu**: trải nghiệm AXIOREN trên chính UI DSH (React 18) — redesign, không dựng framework thứ hai (matrix K9/C).

**Tiêu chí PASS**:
1. UI hiển thị đúng state + evidence run (projection — không tự tính lại; matrix A2/A9).
2. Một cửa sổ duyệt permission hợp nhất hai phạm vi (§5.2 cấm — chấm dứt trạng thái "2 dock").
3. Hệ token `--dsh-*` làm gốc, không tạo bộ màu thứ hai (matrix §C OpenDesign).
4. Acceptance theo kỷ luật UI của Lealia-HUB AGENTS §5.3 (áp dụng tương đương): ảnh light + dark, console 0 lỗi, control gốc chưa theme = 0, lint/typecheck sạch.

**Điều kiện trước**: G2 PASS (có dữ liệu thật để hiển thị); có thể song song với G3-G4 ở phần không phụ thuộc run.

**Bằng chứng cần**: ảnh + đo console + lint log.

**Evidence 21/11 (Quiet Workspace redesign)**: hệ token `--dsw-*`-alias trọn vẹn trong bundle (`extensions/jev-hub-bridge/lib/client.js`), đo trên app thật — 51 màn light/dark × 1366/1600/1920 + Direct + narrow: 0 lỗi tương phản AA (worst 5.21:1), font sàn 12px, focus ring qua Tab thật, console 0 lỗi, HTTP 0 lỗi (`audit/ui-redesign/baseline-measured/` → `after-final/`); E2E command-plane 9/9, bridge units 174+30+5, build:check 2/2. Tiêu chí 2 (dock quyền duyệt hợp nhất) và nghiệm thu Desktop vẫn mở.

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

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

**Status**: xem bảng current và R-008; các tiêu chí chưa có evidence vẫn PLANNED/PARTIAL.

---

## 9. Unknowns đang mở (chưa đo — trung thực)

- R-008 đã đo build và focused tests; full-suite, CPU/RAM baseline và direct NIM UI mới vẫn chưa đo.
- Effort thật S1/S2 (đều là inferred từ đọc mã).
- MCP support trong baseline `39163dd3` (chưa kiểm).
- Catalog capability model (phụ thuộc dữ liệu G2).

## 10. Quy tắc tiến hành (Directive §9)

- Không dừng toàn bộ goal sau một milestone; tiếp tục việc độc lập, an toàn trong phạm vi đã duyệt.
- Cần quyết kiến trúc/quyền mới ⇒ ghi blocker, làm lane khác nếu có; không tự vượt (`MANIFESTO.md` §5).
- Không: push/force-push, xóa project cũ, ghi đè dữ liệu, benchmark tốn phí, thay desktop production, migrate dữ liệu thật, phát hành installer (Directive §8).

---

*— Bộ 7 docs canonical AXIOREN. Đây là sổ trạng thái tiến độ duy nhất; update sau mỗi gate, kèm bằng chứng.*
