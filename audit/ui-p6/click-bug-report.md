# Click bug: nút "New terminal" không bấm được (right sidebar) — đã fix

Ngày: 2026-12-09 · App test: Axioren web (`--profile jev` port 3081 của phiên khác + instance direct 3082 của phiên này)
Tool: ToolOrbit `playwright` (browser thật, click thật) · 0 console error trong toàn bộ phiên click.

## Triệu chứng

Bấm vào card **"New terminal"** ở right sidebar (tab Start) → không có gì xảy ra. Playwright click bị
`TimeoutError: <span class="_7BUV1a_text"> subtree intercepts pointer events` từ nút kề **"Choose shell"**.

## Root cause (đo bằng `elementFromPoint` trên DOM thật)

Card gồm: nút chính `.main` (`position:absolute; inset:0`, phủ toàn card) + `.text` (`pointer-events:none`
để click xuyên xuống nút chính) + trigger "Choose shell" 20×20 nằm **ngay sau tiêu đề ngắn** trong
`.titleRow` → rơi đúng **tâm card**:

- main box `(705, 323, 308×66)` → center `(859, 356)`
- trigger box `(853, 337, 20×20)` chứa đúng center
- `elementFromPoint(859, 356)` = **BUTTON "Choose shell"** → nút chính chết tại tâm, vùng trái card mới bấm được.

## Fix

`packages/client/ui-sidebar-terminal/src/client/TerminalGuide.module.css`:
- `.menu` (Menu wrapper của trigger) thêm `margin-inline-start: auto` → chevron đẩy sát **cạnh phải row**,
  tâm card luôn nằm trên nút chính.
- `.trigger` thêm `pointer-events: auto` (tường minh hoá ý định, chevron phải bấm được).

## Verify (click thật sau khi rebuild `lib/client.js` + restart server)

- Trigger chuyển `x: 852 → 922` (cạnh phải); `elementFromPoint(center)` = **nút "New terminal"** ✓
- Click card → **tab "Terminal" mở thật** (trước fix: click timeout) ✓
- Regression: nút "Choose shell" mở menu shell bình thường từ vị trí mới ✓
- `npx vitest run packages/client/ui-sidebar-terminal` → **8 file / 71 test PASS** ✓
- Ảnh: `audit/ui-p6/click-bug-fixed.png` (SHA256 `FC36ECF1C1F23B81…`)

## Lưu ý cho app đang chạy (port 3081, profile jev)

Server serve module manifest tính lúc boot → instance 3081 **cần restart** để nhận bundle đã fix.
Sau khi restart, click "New terminal" sẽ mở tab Terminal bình thường.

## Phát hiện phụ (không phải click bug)

Terminal mở được nhưng báo `Terminal error: session "…" is already owned by an active write handle`
khi **2 app cùng mở chung 1 session** (instance jev 3081 + instance 3082) — pty chỉ có 1 write-handle.
Đây là giới hạn thiết kế hiện tại khi chạy song song 2 app trên cùng home; Retry không xoá được vì
owner kia còn giữ handle.
