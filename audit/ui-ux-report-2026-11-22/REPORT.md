# AXIOREN UI/UX Report — 2026-11-22

Phạm vi: toàn bộ workspace AXIOREN sau G1 (single loop, live acceptance) + G2 (Apps Center functional) + G3 (Observability runtime).
Nguồn số liệu: `measurements.json` (chạy `audit/ui-redesign/audit-current.mjs` lúc 2026-11-22T02:47Z, boot profile thật, replay journal có goal VERIFIED) — **51 ảnh chụp** (7 surface × Dark/Light × 3 viewport 1366/1600/1920 + inspector + narrow 450px), **2.659 text node đo**. Ảnh trong thư mục này.

## 1. Bảng đo được (toàn app)

| Chỉ số đo | Kết quả | Ngưỡng |
| --- | --- | --- |
| Contrast AA fails | **0 / 2.659 text** | WCAG AA 4.5:1 |
| Worst contrast ratio | **5.21:1** (light) · **6.37:1** (dark) | ≥ 4.5:1 |
| Smallest font | **11px** — 6 chỗ, tất cả là nhãn "Diagnostics" (Apps) | mục tiêu ≥ 12px |
| Overflow boxes | 60 — **toàn bộ ở Direct** (session-list label mask `_newSessionLabelMask` 230/159px + `_scrollRegion` 6px — truncation có chủ ý của chrome DSH dùng chung) | 0 ngoài chỗ có chủ ý |
| Small hit targets (<24px) | 21 (Direct "New session" 24px; Work: 1 input 13×13) | 0 |
| Unnamed controls (a11y) | 12 — Work composer: `textarea` không accessible name + 1 input 13×13 | 0 |
| Focus ring | **17/17 control** có focus ring visible | 100% |
| Console errors / HTTP fail | **0 / 0** | 0 |
| Narrow 450px | Inspector xếp xuống dưới main column — PASS | PASS |
| Inline-styled text nodes | 924 / 13.017 (~7%) | giảm dần |

## 2. Bảng surface-by-surface (điểm functional + trạng thái)

| Surface | Nội dung hiện tại | Functional depth | Ảnh (1600×900) |
| --- | --- | --- | --- |
| Work | Composer goal + command plane thật; RecentRun | tạo goal → journal → projection (E2E ladder PASS) | `work-dark-1600x900.png` |
| Board | Goal cards + single dispatch toggle (pause/resume đúng 1 nút theo `dispatchState`) | pause/resume qua reload (E2E PASS) | `board-dark-1600x900.png` |
| Board + Inspector | Inspector 4 route: GoalSummary / TaskDetail (timeline transitions) / ExecutorDetail | click-through 26/26 PASS | `board-inspector-dark-1600x900.png` |
| Direct | Chat với composer, session picker (chrome DSH dùng chung) | composer reachable; model picker hiển thị identity sau reload | `direct-dark-1600x900.png` |
| Graph | Graph goal có nhãn executor đúng (không gắn dsh cho mọi node) | labelled nodes từ goal thật (E2E PASS) | `graph-dark-1600x900.png` |
| Replay | Journal replay transport, glyph→text+aria | replay giữ nguyên số đo usage | `replay-dark-1600x900.png` |
| Review | Task rows + verdict + evidence diff | reviewer fail-closed | `review-dark-1600x900.png` |
| Apps / Extensions | **Adapter registry thật**: mỗi adapter có badge ENABLED/DISABLED (state journal, khác runtime health), disabledReason, nút **Test connection / Enable / Disable** post qua `/command` chuẩn (receipt durable); Diagnostics tách khỏi metadata; **không nút giả** cho configure/add/reconnect (surface-driven) | G2-A09 click-through PASS trong ladder 10/10 | `apps-dark-1600x900.png` |
| Agents | Executor catalog + model identity | 3 executors: hub/dsh/dispatcher | `agents-dark-1600x900.png` |
| Observability (sidebar-right tab) | Panel 5 tab (trace/cost/errors/performance/export), **parent/child hierarchy thật** từ SQLite spans, bounded polling; bật/tắt theo lifecycle | G3: Loader composition + correlation đã land | (tab phải) |

## 3. G1 — single loop: UI phản ánh đúng execution state

- Loop-owner trace (`axio.task.loop.owner` open/close) có trong journal thật — live run 15/15 (G1-A01+A02).
- Cancel tới đúng owner: `task.cancel` → dispatcher loop dừng ở ranh giới, task **blocked 'cancelled by operator'** — UI hiển thị trạng thái terminal trung thực (E2E PASS).
- Apps Center hiển thị executor với capability metadata tự tuyên bố (8 mục, supported/unsupported + lý do) — **UNKNOWN ≠ OFFLINE ≠ UNSUPPORTED ≠ HEALTHY**.

## 4. UX còn nợ (trung thực — chưa đạt)

1. **11px** ở nhãn Diagnostics (Apps) — 6 chỗ, cần ≥12px.
2. **12 unnamed controls** ở Work (textarea không aria-label, input 13×13) — a11y.
3. **21 small hit targets** (Direct/Work/Board/narrow).
4. Direct session-list **overflow masks** (chrome DSH dùng chung — truncation có chủ ý, nhưng cần review).
5. Replay/Graph còn density cao; copy **EN/VI lẫn nhau** ở một số màn (G2/G3 thêm text mới).
6. Apps Diagnostics vẫn thiên bảng kỹ thuật (raw counters đã tách nhưng chưa được "dịch" sang ngôn ngữ người dùng).

## 5. Ảnh kèm (Dark + Light đồng nhất)

`work`, `board`, `board-inspector`, `direct`, `graph`, `replay`, `review`, `apps`, `agents` — mỗi cặp `-dark`/`-light` 1600×900 + `narrow-450-dark.png`. Toàn bộ 51 ảnh trong thư mục này (không crop, full màn 1366/1600/1920).
