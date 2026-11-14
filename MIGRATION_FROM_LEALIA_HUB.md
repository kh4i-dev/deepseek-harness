# AXIOREN — MIGRATION FROM LEALIA-HUB

> **Tài liệu này là MỘT nguồn sự thật cho**: thứ tự, điều kiện, và giới hạn của việc chuyển năng lực từ Lealia-HUB sang AXIOREN.
> Không lặp: trạng thái từng capability → `CAPABILITY_CONTRACTS.md` §2-3 (bảng gốc: `AUDIT:DSH_HUB_CAPABILITY_MATRIX.md`); kiến trúc seams → `ARCHITECTURE.md` §6; gates → `ROADMAP.md`.
> Quy ước bằng chứng: `CAPABILITY_CONTRACTS.md` §1. Directive = evidence `jev-next-user-2026-11-14T19-00-1.txt`.

---

## 1. Nguyên tắc bất di bất dịch (Directive §5, §8 + Vision:198)

1. **Lealia-HUB (`E:\Tools\Lealia-HUB`) giữ nguyên làm legacy reference và nguồn bằng chứng nghiệm thu. KHÔNG xoá, KHÔNG rename, KHÔNG di chuyển** (`PROVENANCE.md:7`; Directive §5; Vision:198).
2. **Không chuyển production data tự động** (Directive §5; §8: "Migrate dữ liệu thật" là cấm). Không chuyển credentials thật.
3. **Trong prototype, Hub chạy như service bên ngoài** (daemon REST/ACP riêng) — Directive §4 cho phép; kỷ luật cô lập: `LEALIA_HOME` riêng, port riêng, project store riêng (research §4.b bước 1 — kế thừa kỷ luật scratch của Lealia-HUB AGENTS §10).
4. **Không xoá/vô hiệu module Hub cũ trước khi parity được chứng minh** — parity nghĩa là cùng input cho cùng output/verdict qua hai đường, đo bằng test song song (không dùng production data).
5. **Không big-bang rewrite** (Directive FIRST ACTION): "không port cả cụm Hub một lần"; "không nhập schema SQLite Hub vào core/session DSH" (research §1.b).
6. **Không viết lại những gì đã hoạt động tốt nếu không có lợi ích đo được** (Directive §4).

---

## 2. Nền: capability matrix làm bảng gốc

- Bảng phân loại gốc: `AUDIT:DSH_HUB_CAPABILITY_MATRIX.md` — **KEEP DSH (K1-K10)** + **ADAPT FROM HUB (A1-A10)** + design references (AutoClaw/OpenDesign/Qoder — chỉ học pattern, không copy; matrix §C).
- Hợp đồng trạng thái cho AXIOREN: `CAPABILITY_CONTRACTS.md` §2-3 — tài liệu này không lặp bảng, chỉ định nghĩa **thứ tự và điều kiện chuyển**.
- Học nguyên tắc dọn dẹp từ Lealia-HUB (AGENTS §5): một mục đích = một nguồn; xoá phần thừa CHỈ SAU khi kiểm tra người dùng còn lại; không để hai nơi cùng diễn giải một nguồn dữ liệu. Áp dụng cho mọi lần migrate: nhóm nào chuyển xong phải **thu hẹp** đường cũ (Hub không giữ bản copy đã lỗi thời cho cùng mục đích) — nhưng chỉ khi parity đã PASS và owner duyệt.

---

## 3. Thứ tự chuyển an toàn — 6 phase, mỗi phase có điều kiện vào/xong

| Phase | Gate | Làm gì | KHÔNG làm | Điều kiện xong (bằng chứng) |
| --- | --- | --- | --- | --- |
| **0 — hiện tại** | G0-G1 | Không chuyển gì. Hub giữ nguyên tại chỗ; AXIOREN chỉ có docs + baseline DSH | Không đụng Lealia-HUB; không migrate gì | G0 PASS + 7 docs commit (G1) |
| **1 — expose** | G2 | Vertical slice: goal từ DSH UI → chạy task qua Hub orchestrator **như service ngoài** qua seam S1; event projection một chiều | Không port code Hub; không xoá gì ở Hub | Slice 11 điểm nghiệm thu Directive §6 PASS có runtime evidence |
| **2 — recovery wiring** | G3 | Crash có kiểm soát + resume checkpoint + verify/review fail-closed wire qua event | Không tự viết lại verify/review ở phía DSH (cấm đường thứ hai — `CAPABILITY_CONTRACTS.md` §3 A4/A5) | Checklist G3 (`RECOVERY_AND_VERIFICATION.md` §2.3) PASS |
| **3 — hybrid + chọn owner** | G4 | Seam S2 (Hub như subagent backend); quyết định owner schedule bằng văn bản; **bắt đầu port từng nhóm nhỏ** có parity test | Không port nhóm nào trước khi nhóm trước đó parity PASS | S2 shim chạy + parity của nhóm port đầu tiên PASS |
| **4 — UI projection đầy đủ** | G5 | UI DSH hiển thị state/evidence run đầy đủ; một cửa sổ duyệt permission | Không dựng framework UI thứ hai; UI không tự tính lại (matrix A2/A9) | UI acceptance G5 PASS |
| **5 — parity tổng + retire quyết định** | G6 | Parity tổng thể; quyết retire app-serve adapter (chỉ khi parity — research §1.b); quyết định cuối về vai trò Hub | KHÔNG xoá Lealia-HUB kể cả sau G6 (nguyên tắc §1.1 — giữ làm reference mãi) | Full acceptance G6 PASS |

"Port từng nhóm nhỏ" ở phase 3+: mỗi lần port một nhóm ở §4, kèm parity test + rollback path (giữ đường Hub cho nhóm đó cho đến khi parity PASS).

---

## 4. Điều kiện chuyển TỪNG nhóm năng lực

> Trạng thái chi tiết từng capability: `CAPABILITY_CONTRACTS.md` §2-3. Bảng này trả lời câu "nhóm nào chuyển khi nào, với điều kiện gì".

| Nhóm | Capability | Cách chuyển | Điều kiện chuyển | Trạng thái |
| --- | --- | --- | --- | --- |
| **Nền phiên** (K1-K10) | chat, session, queue, tools, plugins, settings, workspace, model, UI host, goal phiên | **Không "chuyển"** — giữ theo DSH baseline (đã có sẵn trong fork) | Chỉ cần G0 xanh (build/test baseline) | KEPT-AS-IS; runtime chưa đo |
| **Run orchestration** (A1-A3) | orchestrator, DAG, worktree | Expose qua S1 (phase 1) → port về control plane sau parity (phase 3+) | S1 chạy thật + parity test: cùng goal ⇒ cùng DAG/waves/verdict trên 2 đường | PLANNED |
| **An toàn** (A6-A7) | budget, permission | Giữ hai phạm vi tách (phiên = DSH token-meter/policy; run = control plane) | Chuyển hiển thị hợp nhất một nguồn; UI một cửa sổ duyệt ở G5 | PLANNED |
| **Evidence** (A4-A5, A8-A9) | verify, review, event, attribution | Giữ Hub làm nguồn sự thật run tới phase 3+; projection một chiều từ phase 1 | Event vocabulary chốt (OQ-2) + projection marker `ignorable` chạy đúng | PLANNED |
| **Mở rộng** (A10 + eval + app-serve) | automations, eval-harness, app-serve adapter | **Không nối ở PoC**; owner schedule quyết trước G4; app-serve chỉ retire khi parity tổng (research §1.b: "Bỏ khỏi đường JEV Next... chỉ bỏ khi GATE 4 parity") | Văn bản quyết owner + parity | PLANNED |

---

## 5. Những gì KHÔNG chuyển / KHÔNG làm (danh sách cấm migration)

- Production data, credentials thật, installer chính thức, desktop production, benchmark tốn phí (Directive §8).
- Không tự xoá/rename/di chuyển Lealia-HUB (`PROVENANCE.md:7`) — kể cả file rác; dọn dẹp Lealia-HUB là việc của project Lealia-HUB, không phải của AXIOREN.
- Không migrate schema SQLite của Hub vào core/session DSH (research §1.b).
- Không giữ hai đường cùng tuyên bố một mục đích sau khi parity PASS — phải thu hẹp đường cũ có owner duyệt (nguyên tắc một nguồn; ngược lại trước parity thì giữ nguyên đường cũ).
- Không migrate dữ liệu thật kể cả khi parity PASS — chuyển data là quyết định của owner, riêng biệt với migration code.

---

## 6. Rủi ro migration đã biết + cách giảm thiểu

| Rủi ro | Bằng chứng | Giảm thiểu |
| --- | --- | --- |
| **Release treadmill**: DSH lên rc mới ⇒ projection/patch vỡ | research §4.c (rủi ro lớn nhất S1) | Giữ event ngoài catalog mang `ignorable`; đo chi phí giữ chân S1 khi DSH cập nhật (research §5.2b) trước khi port sâu |
| **Event shape mismatch**: từ vựng event Hub ≠ session DSH | `contracts/events.js` 792 l vs `known-event-types.ts` (matrix A8) | Projection một chiều + marker `ignorable`; chốt vocabulary ở G2 (OQ-2) |
| **Permission hai cửa sổ gây nhầm** | research §5.2d | Phase PoC: tách rõ hai phạm vi; hợp nhất UX ở G5 |
| **Ước lượng effort S1/S2 sai** | "inferred từ đọc mã, chưa đo bằng prototype" (research §4.c) | Đo thật ở G2/G4 trước khi cam kết port hàng loạt |
| **Big-bang port làm vỡ cả hai phía** | Directive FIRST ACTION; research §1.b | Port từng nhóm nhỏ + parity test + rollback path (§3 phase 3+) |

---

## 7. Trạng thái tổng hợp

- Toàn bộ migration: **PLANNED** — chưa chuyển gì (phase 0).
- Lealia-HUB: **KEPT-AS-IS as reference** — không đụng từ phase 0 trở đi; mọi lần cần đọc/tham chiếu là read-only.
- Câu hỏi mở: vai trò dài hạn của Hub sau G6 (daemon ngoài song song, hay thu về chỉ reference) — quyết của owner ở G6, không tự quyết.

---

*— Bộ 7 docs canonical AXIOREN. Nếu một claim nào nói "đã migrate X" mà không ở phase tương ứng với parity PASS, claim đó sai theo tài liệu này.*
