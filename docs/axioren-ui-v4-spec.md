# AXIOREN UI v4 — Kiến trúc & Quy chuẩn Thiết kế Hợp nhất

> Tài liệu đặc tả triển khai cho giai đoạn tái cấu trúc toàn bộ UI của AXIOREN trên nền DeepSeek Harness (DSH), tổng hợp thực chiến từ **T3 Code (`pingdotgg/t3code`)**, **Orca (`stablyai/orca`)**, **OpenCode (`opencode-ai/opencode`)**, và **LangGraph Studio (`@xyflow/react` + `@dagrejs/dagre`)**.

---

## 1. Hệ thống Thị giác & Design Tokens (Chuẩn `dsh-client-ui-ux`)

- **Nguyên tắc tuyệt đối:** Không tạo bảng màu/font riêng rời rạc; 100% kế thừa CSS custom properties của DSH để tự động khớp **Light & Dark theme**.
- **Spacing scale:** Chỉ dùng bội số `4px` (`4 / 8 / 12 / 16 / 20px`). Padding nội dung thẻ `10px 12px`, gap control ngang `6px`, gap section `12px`.
- **Typography:**
  - `font-weight <= 500` cho mọi heading, label, badge, button (nhấn mạnh bằng kích thước & độ tương phản màu chữ, không dùng `600/700`).
  - Scale cố định 3 cấp: `13px` (nội dung, hàng danh sách, prompt), `12px` (metadata, pill, nút, tên nhánh), `11px` (badge trạng thái, diff counters).
- **Token ánh xạ chuẩn:**
  - Surface tầng 0/1/2: `--dsw-alias-bg-layer-0`, `--dsw-alias-bg-layer-1`, `--dsw-alias-bg-layer-2`, hover `--dsw-alias-bg-hover-primary`.
  - Viền hairline `1px`: `--dsw-alias-border-l2`, `--dsw-alias-border-l3`, `--dsw-alias-border-l4`.
  - Chữ chính / phụ: `--dsw-alias-label-primary`, `--dsw-alias-label-secondary`.
  - Ngữ nghĩa trạng thái: `ok` (`--dsw-alias-state-success-primary`), `accent` (`--dsw-alias-link`), `warn` (`--dsw-alias-state-warn-label`), `bad` (`--dsw-alias-state-error-primary`).
- **Hình học & Overlays:** Bo góc chuẩn `8px` (button/pill), `12px` (popover/node card), `14px` (composer/dock). Mọi popover/dropdown bắt buộc render qua `ReactDOM.createPortal(..., document.body)`, tự lật chiều ở mép viewport, đóng bằng `Escape` và click ngoài.

---

## 2. Single Unified Composer (1B — Học T3 Code, Xóa Hộp Chồng Hộp)

- **Vấn đề đã chốt bỏ:** Không gắn thêm hộp điều khiển viền xanh nằm đè lên trên `InputBar`, không tồn tại 2 nút gửi song song (`Run Swarm ↑` và `↑`).
- **Kiến trúc đúng 1 hộp Composer + 1 nút Gửi `↑` duy nhất:**
  - **Thanh đáy của chính `InputBar.tsx`:**
    - `conversation.input.left`: nút chuyển chế độ **`Direct` | `Orchestrate`** (pill gọn cùng hàng với `Workspace Write`).
    - Khi bật `Orchestrate`: các pill cấu hình động (**`Leader ▾`**, **`Pool ▾`**, **`Worktree ▾`**) hiện **ngay bên trong thanh đáy của `InputBar`** (qua `conversation.input.left` / `conversation.input.right`), không đẻ thêm hộp rời bên ngoài.
    - Nút phụ **`Plan`** (xem trước DAG) đặt cạnh nút gửi; khi bật `Orchestrate`, **chính nút Gửi `↑` gốc** (và phím `Enter` trong `InputBar.tsx`) định tuyến prompt (`input.draft`) sang handler `orchestrateSubmit` (`POST /axio-bridge/goal` gắn `cwd` từ `useSessions(s => s.byId[sessionId]?.cwd)` + `sessionId`), tự xóa draft qua `inputActions.setDraft('')` và tự mở Right Sidebar tab `axio-graph`.
  - **Cơ chế hook tối thiểu trong `packages/client/ui-conversation`:**
    - Thêm 1 đăng ký submit interceptor nhẹ theo `sessionId` trên `uiConversation` (hoặc slot callback optional) để `InputBar.onPrimary` kiểm tra: nếu `Orchestrate` đang bật → gọi `onOrchestrateSubmit(draft)` và return; nếu `Direct` → giữ nguyên 100% luồng gửi chat DSH gốc.
  - **`conversation.input.dock` (`ActiveMissionStrip.tsx`):**
    - **Ẩn hoàn toàn khi rỗng/idle.**
    - Chỉ hiện thẻ 1–2 dòng nhỏ gọn phía trên `InputBar` khi Workspace/Session đang có **Mission chạy hoặc chờ duyệt** (`Leader · X/Y workers · Graph · Stop`) hoặc khi đang xem trước **DAG Plan Preview**.

---

## 3. Hệ thống Trạng thái, Tin nhắn & Thông báo Thống nhất (Học OpenCode + Event-Sourced Swarm)

### A. Chế độ 1-Agent (Học OpenCode / OpenCode Rust)
- **Phân cấp dòng hội thoại sạch, không rối mắt:**
  1. `User Message` (nền nhẹ, gắn rõ file `@ref` và workspace).
  2. `Thinking / Reasoning` (thu gọn mặc định 1 dòng kèm thời gian, bấm mở khi cần).
  3. `Tool Call Card` (1 hàng gọn: status dot + tên tool + đường dẫn file/lệnh + kết quả `+add -del` hoặc exit code; mở ra xem diff/output).
  4. `Assistant Final Response` (markdown sạch, code block copy 1 click).
- **Trạng thái phiên 1-agent:** `idle` → `thinking` → `tool_running` → `awaiting_approval` → `completed` / `error`.

### B. Chế độ Multi-Agent Swarm (SSE + Dual-Mode Store)
- **Nguồn dữ liệu:** 1 kết nối SSE duy nhất `GET /axio-bridge/stream?since=<seq>` (frame `init` + `journal` + heartbeat 15s), coalescing 150ms cho `/axio-bridge/orchestration`, tự fallback polling nếu mất SSE.
- **2 trạng thái Store:**
  - `LIVE`: nhận event mới tức thì, cập nhật cục bộ từng node/worker/message.
  - `REPLAY (seq = N)`: đóng băng live stream, dựng trạng thái đồng bộ cho **Graph + Swarm Board + Worker Status** tại đúng mốc `seq = N`, kèm nút 1 click `Resume Live`.
- **Model Catalog sống 0% hardcode:** Đọc trực tiếp từ `GET /axio-bridge/models` (tổng hợp từ Host `ctx.llm.listProviders()` + `listModels()` + BYOA CLI probes). Nếu chưa có provider nào, hiện notice hướng dẫn mở `Settings → Models`.

### C. Ma trận Thông báo & Lỗi (Không làm nhảy layout)
| Loại sự kiện | Bề mặt hiển thị | Hành vi bắt buộc |
|---|---|---|
| Thành công ngắn (Dispatched, Merged, Copied) | App-wide Toast (`shell.overlay`, tự tắt sau 4s) | Không toast trạng thái pending; không mất khi đóng panel. |
| Cần can thiệp (Approval, Merge conflict, Blocked) | Inline banner ngay trong `ActiveMissionStrip` & Node Card | Giữ nguyên cho tới khi xử lý; có nút hành động trực tiếp (`Approve`, `Diff`, `Retry`). |
| Lỗi API / Mất kết nối SSE | Inline compact notice + nút `Retry` | Giữ nguyên dữ liệu gần nhất đang hiển thị; không xóa trắng màn hình. |
| Đang tải lần đầu | Skeleton cùng chiều cao hàng thật | 1 kiểu loading trên 1 vùng, không chồng nhiều spinner. |

---

## 4. Live Topology Graph (`@xyflow/react` + `@dagrejs/dagre`) & Project Studio (Học Orca + LangGraph Studio)

### A. 4 loại Custom Node chuẩn cho React Flow
1. **`RepoLiveNode` (Khi chưa có mission — học Orca "không bao giờ để màn đen trống"):**
   - Hiển thị sơ đồ sống của Project đang chọn: Node gốc **Repo + Git Branch** nối tới các **Worktrees hiện có** và nhóm **Ready Providers / BYOA CLIs**, kèm nút `Open in Chat →` để phát động mission đầu tiên.
2. **`LeaderNode` (Tầng 0 — đứng đầu đồ thị):**
   - Tên role `Leader · Planner`, model badge (lấy động từ DSH), số task đã rã, trạng thái (`planning / orchestrating / verified`).
3. **`WorkerNode` (Tầng 1..K — xếp wave theo `dependencies` bằng Dagre):**
   - Tối đa 4 thông tin cốt lõi: *Task title + status dot*, *Model / BYOA CLI badge*, *Worktree branch + `+add -del`*, *1 dòng live snippet* (lệnh/file đang sửa). Click mở `NodeInspector`.
4. **`VerifyGateNode` (Tầng cuối):**
   - Kết quả kiểm chứng độc lập (`deterministic + LLM`), tỷ lệ `X/Y verified`, nhánh đích hợp nhất (`git branch`) và nút `Merge` khi đạt `VERIFIED`.

### B. Edges, Controls & 2 Bề mặt Đồ thị
- **3 Layer bật/tắt độc lập:** `DAG` (delegation nét liền chạy animation nhẹ khi active; dependency đang block nét đứt màu `warn`), `Swarm` (đường nối tin nhắn `contract`/`handoff`/`blocker` giữa các worker), `Diff` (nhãn thay đổi file & nhánh merge).
- **Right Sidebar Tab (`axio-graph` qua `sidebarRightTabs.register` + `sidebar.right.pane.tab`):**
  - 3 sub-tab gọn: **`Graph`** (trên ~60% `TopologyFlow` mini + dưới ~40% `Swarm Board` + `TimeTravelScrubber`), **`Swarm`** (lọc theo worker/topic + ô nhắn Operator Inject), **`Worktrees`** (danh sách worktree + `SplitDiff` + `Merge` / `Rollback`).
- **Màn hình `AXIOREN Orchestrate` trên Sidebar trái (`ProjectGraphStudio` — 3 cột ngang, 0 ô chat trùng):**
  - Cột trái (`235px`, full-height): Cây **Projects & Missions** + 2 nút đáy mở Portal Popover cho **`Providers (Live)`** & **`Sandbox Policy`**.
  - Vùng giữa (`flex: 1`): Header mỏng (`Project · git branch`, `DAG/Swarm/Diff`, `TB/LR`, **`Open in Chat →`**) + Full-Canvas `TopologyFlow` (`Minimap`, `+ / − / Fit`) + `TimeTravelScrubber` luôn neo sát đáy.
  - Cột phải (`320px`, thu gọn mặc định): `NodeInspector` trượt mở khi click vào bất kỳ node nào trên đồ thị.

---

## 5. Cấu trúc File Mục tiêu & 10 Tiêu chí Kiểm chứng Chống Lệch UI

### A. Cấu trúc thư mục (`extensions/axioren-orchestrator/src/client/`)
```text
extensions/axioren-orchestrator/src/client/
├── index.ts                          # Plugin apply(ctx): đăng ký slots & sidebarRightTabs
├── styles/
│   ├── tokens.css                    # Ánh xạ biến --dsw-* / --dsh-*, font-weight <= 500
│   └── studio.module.css             # Scoped CSS cho Composer controls, Canvas, Studio
├── state/
│   ├── swarm-store.ts                # EventSource SSE + LIVE/REPLAY store
│   ├── session-mode-store.ts         # Direct/Orchestrate mode + Leader/Pool per sessionId
│   └── notifications.ts              # Toast + inline error state
├── components/
│   ├── primitives/                   # Button, StatusDot, Badge, PortalPopover, SplitDiff, Scrubber
│   ├── composer/                     # OrchestrateControls.tsx, ActiveMissionStrip.tsx
│   ├── graph/                        # layout-dagre.ts, TopologyFlow.tsx, nodes/*, NodeInspector.tsx
│   ├── right-sidebar/                # OrchestrateSidebarTab.tsx
│   └── studio/                       # ProjectGraphStudio.tsx
└── build.ts                          # tsdown -> lib/client.js (IIFE wrap window.__ModuleLoader__.load)
```
- **Ràng buộc bundle `window.__ModuleLoader__`:** `external: ['react', 'react-dom', '@deepseek-ai/dsh-client-store']`; bundle nội bộ `@xyflow/react` và `@dagrejs/dagre` vào `lib/client.js` (kèm CSS React Flow được inject scoped 1 lần).

### B. 10 Cổng Kiểm chứng UI (Bắt buộc Pass trên Trình duyệt thật)
1. **Single Composer Gate:** Chỉ tồn tại **1** hộp nhập và **1** nút Gửi `↑` khi bật `Orchestrate` (0 `<textarea>` phụ, 0 hộp đè trên `InputBar`).
2. **Dynamic Model Gate:** 0 chuỗi hardcode `RECOMMENDED_NIM_MODELS`, `FALLBACK_NIM_MODELS`, `"3 Fast NIM"` trong toàn bộ `lib/client.js`.
3. **Zero Blank Canvas Gate:** Mở `AXIOREN Orchestrate` trên repo chưa có mission vẫn vẽ `RepoLiveNode` sống với nhánh Git và danh sách Executors/Providers.
4. **Horizontal Studio Gate:** `.ax-studio` luôn dàn hàng ngang `flex-direction: row` ở `>= 1024px` (`Projects rail` full-height bên trái, `Canvas` giữa, `Scrubber` sát đáy).
5. **Portal Popover Gate:** Mọi dropdown (`Leader`, `Pool`, `Providers`, `Sandbox`) render ngoài `overflow: hidden`, `clipped === false`, đóng bằng `Escape` và click ngoài.
6. **Light & Dark Theme Gate:** Kiểm tra tương phản chữ/nền/viền/trạng thái trên cả 2 theme không bị chói hoặc chìm chữ.
7. **Typography Gate:** Không có phần tử feature CSS nào dùng `font-weight > 500`.
8. **SSE Single-Stream Gate:** DevTools Network chỉ giữ 1 kết nối `GET /axio-bridge/stream`, không spam polling 2s; kéo `TimeTravelScrubber` đổi đồng bộ Graph & Swarm Board.
9. **Narrow Right Sidebar Gate:** Kéo Right Sidebar hẹp xuống `320px` không cắt nút tab, không tràn ngang, chuyển `Fullscreen` mượt qua `ui-dockkit`.
10. **Zero Runtime Fault Gate:** 0 `console.error`, 0 `pageerror`, 0 request 4xx/5xx sau khi đăng nhập trên cả 2 màn hình + `npm test` pass 100%.
