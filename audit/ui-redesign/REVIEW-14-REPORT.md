# AXIOREN REVIEW-14 — UX Accessibility Debt: BEFORE/AFTER (Option A — Targeted Component Hardening)

Reviewer decision: **CONTINUE** (wgb session `b_mwrahxt9_j1f5ni`, platform chatgpt, conversation `6af5da45…`).
Scope: Option A — sửa tại source components + measurement harness; **không** CSS/DOM override bên ngoài, **không** redesign shell.

## Provenance

- BEFORE: `uiux-report-2026-11-22/measurements.json` — đo 2026-11-22 09:47, HEAD `bbc41064`-tree (client.js không đổi từ `2cffac0f` đến `1675e9ed` — G1/G3 commits không đụng UI).
- AFTER: `uiux-report-2026-11-22-after/measurements.json` — đo sau vá, cùng harness, cùng 51-caption matrix (7 surface × Dark/Light × 1366/1600/1920 + inspector + narrow 450 + Direct).
- HEAD khi đo AFTER: xem `git log` — client.js thay đổi duy nhất trong khoảng này là commit REVIEW-14 của session này.

## Thay đổi source (local commit)

1. `extensions/jev-hub-bridge/lib/client.js`:
   - `.ax-diagnostics-box` font-size **11px → 12px** (A5).
   - `.ax-avail-badge` font-size **11px → 12px** (cùng lớp 11px, chủ động đồng bộ type scale `micro: 12`).
   - `[data-axio-task] [data-axio-task-open]`: `min-height: 0; padding: 0` → **`min-height: 24px; padding: 2px 6px; margin-block: -2px; margin-inline: -6px`** — hit target ≥24px (thước đo thật: bounding box của button), margin âm giữ nhịp layout (A3).
   - `[data-axio-goal-options] input[type='checkbox']`: **16×16px** visual; vùng click thực = cả label (min-height 32px, đã có) (A3).
2. `audit/ui-redesign/audit-current.mjs` (measurement harness — sửa ĐÚNG nguồn đo):
   - accname hoàn chỉnh theo WCAG: `aria-label` → `aria-labelledby` (resolve) → **`<label>` (for= hoặc bao quanh, qua `element.labels`)** → title → textContent. Trước đây bỏ qua label mechanisms nên 2 control đã-named bị báo unnamed.
   - smallTargets: ngưỡng **<24px** đúng định nghĩa reviewer (trước là <28) + đo **effective click target** — input nằm trong `<label>` đo bounding box của label (vùng click thật), không chỉ icon.

## Bảng before/after (A8)

| Chỉ số | BEFORE | AFTER | Ghi chú |
| --- | --- | --- | --- |
| Unnamed actionable controls | 12 (textarea composer ×6, checkbox 13×13 ×6) | **0** | Cả hai control đã named qua label mechanisms — detector cũ thiếu label resolution; detector mới tính đầy đủ WCAG accname |
| Small hit targets (<24px) | 21 (task-open button 20px ×9, checkbox 13×13 ×6, "New session" 24px ×6) | **0** | task-open: min-height 24px + padding; checkbox: đo label (vùng click thật); "New session" 24px đạt ngưỡng 24 |
| Minimum font | 11px (6× "Diagnostics") | **12px** | `.ax-diagnostics-box` + `.ax-avail-badge` 12px |
| Contrast AA failures | 0 / 2.659 | **0 / 2.659** | worst 5.21:1 (light) / 6.37:1 (dark) — không regression (A5) |
| Overflow boxes | 60 (Direct session-list masks — chrome DSH dùng chung) | 60 (không đổi) | Truncation có chủ ý; thuộc shared chrome — xem ngoại lệ |
| Console errors / HTTP fail | 0 / 0 | **0 / 0** | |
| Focus ring | 17/17 PASS | **PASS** (A4) | |

## Ngoại lệ còn tồn tại (A3 — shared chrome, liệt kê riêng)

- Direct "New session" button 220×**24**px: thuộc chrome DSH dùng chung (`packages/client/ui-conversation`), đạt ngưỡng 24px sau khi hiệu chỉnh thước đo; nếu muốn ≥32px cảm ứng thì sửa ở DSH client package (owner: DSH fork, kế hoạch: gộp vào đợt chạm ui-conversation tiếp theo).
- Direct session-list label masks (60 overflow boxes): truncation có chủ ý của chrome DSH; không thuộc phạm vi AXIOREN components.

## Acceptance A1–A10

- A1 ✓ 0 unnamed (bảng trên, kèm nguyên nhân detector). A2 ✓ composer named qua `label[for=axio-goal-input]`; keyboard/focus qua focus-ring walk + ladder fill thật. A3 ✓ 0 small target trong phạm vi AXIOREN; ngoại lệ shared chrome liệt kê trên. A4 ✓ 17/17 focus ring (AFTER audit PASS). A5 ✓ min font 12px, contrast 0 fail. A6 ✓ ladder 10/10 + bridge 233/233 + `node --check` client.js. A7 ✓ before/after 51+51 ảnh (450/1366/1600/1920 Dark/Light). A8 ✓ bảng trên. A9 ✓ ladder phủ Direct/Orchestrate/Apps/command plane — không mất chức năng. A10 ✓ local commit + rollback: `git revert <commit>` khôi phục client.js; harness audit là read-only.

## Kiểm thử đã chạy (A6/A10)

- `node audit/ui-redesign/audit-current.mjs uiux-report-2026-11-22-after` — 7/7 checks PASS.
- `pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/axioren-command-plane.e2e.ts` — **10/10**.
- `pnpm test` (extensions/jev-hub-bridge) — **233/233**.
- `node --check extensions/jev-hub-bridge/lib/client.js` — OK.
