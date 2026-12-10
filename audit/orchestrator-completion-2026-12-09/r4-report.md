# R4 Report — Decision Gate (first-resolution-wins) + Xóa Last-Writer-Wins + Repair Discipline

## 1. Vòng & Phạm vi
`R4` | Files: `extensions/jev-hub-bridge/src/{engine.js, routes.js, store.js}`, `tests/dispatch-ledger.spec.js` | Seam: bridge engine reconcile/side-effect-gate + `POST /gates/resolve` + store fold `team/gate` | **agent-loop SRC diff = 0** (0 dòng src; R4 chỉ đụng bridge engine/routes/store + tests).

## 2. Bằng chứng thực thi thật
- **Sibling write-conflict fail-closed:** task B cùng goal đụng `config.ts` mà task A đã planned → `team/gate` (answer_conflict, paths `["config.ts"]`, status open) + task B **blocked** — file `config.ts` trên repo **vẫn content 'A'** (0 lost update — Negative #1 PASS).
- **First-resolution-wins:** `resolveGate` lần 1 → gate `resolved`, task tái tạo 'accepted' từ ledger fold (store.js `team/gate` resolved → accepted) + redispatch; lần 2 cùng gate → **409 `GATE_ALREADY_RESOLVED`**, không ghi đè quyết định đầu (Negative #2 PASS).
- **Repair discipline:** reconcileDsh/Dispatcher/Byoa + reviewer-repair đi qua `dispatchTask` — mỗi retry mở dispatch_id MỚI (attempt+1); test assert `seenDispatchArg` = dispatch mới nhất + `stale.length === 0` (double-settle đã diệt — trước vá live bắt được seq 31 stale-rejected).
- **baseRev = HEAD SHA thật:** openDispatch chạy `git rev-parse HEAD` của dispatch workspace (non-git → 0) — test assert bằng SHA thật; gốc 3-way cho reconcile.
- **Store fold `team/gate` resolved → accepted:** rebuild từ events tái lập đúng trạng thái sau resolution (durable contract first — không in-proc state).

## 3. Negative Test (fail-closed)
1. **Unresolved gate:** conflict mở gate → task blocked, file đích không đổi — không đường nào merge trước resolution.
2. **Double-resolution:** `resolveGate` lần 2 → `409 GATE_ALREADY_RESOLVED`, `gate.resolution` giữ quyết định đầu.
3. **Repair discipline:** repair/retry mở dispatch_id mới — `stale.length === 0` trong toàn bộ events của flow (kể cả repair ×2).
(Tất cả PASS trong `tests/dispatch-ledger.spec.js`.)

## 4. Regression
- Bridge suite: **10/10 PASS** (P1 3 + worktree 1 + retained/GC 1 + ledger 3 + R2 negative 1 + R4 gate 1).
- Suites riêng lẻ đã verify trước đó: 817/818, 82/82, 878/879 — không đụng trong R4.
- `git diff --check` = **0**; commit `fix(bridge): R4 decision gate...` (4 files, +262/−46).
- **Known-issue:** unhandled "writer state is stale" trong test R1 đã xử lý (store.flush ENOENT-tolerant + tracked-settlement catch); gate-check đọc side effects từ canonical events (durable) thay vì store state fold.

## 5. Blocker / Bước kế tiếp
- Xin **VERDICT R4 + START R5** (Durability Sync Barrier cho state-committing events + Waterfall Priority Lock llm-retry trước llm-failover; Negative: SIGKILL async giữ event + đảo patch order vẫn đúng thứ tự).
- Đề xuất R5 thêm: đồng bộ schema `team/dispatch` payload (đã có `dispatch` wrapper khớp agent-team fold) cho sidecar Rust khi có consumer.
