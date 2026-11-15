# AXIOREN Mission Control — User Interface (UI) Specification & Guide

Tài liệu thiết kế, kiến trúc và hướng dẫn vận hành giao diện người dùng **AXIOREN Mission Control**.

---

## 1. Tổng quan & Triết lý Thiết kế

Mission Control là bảng điều khiển và quan sát thời gian thực (read-only runtime observation dashboard) dành cho Supervisor của hệ thống đa agent AXIOREN.

### Nguyên tắc cốt lõi:
1. **Tính trung thực của trạng thái (Process Status Honesty)**:
   - Sự tồn tại của một process trên hệ điều hành (`Win32_Process`) **không** đồng nghĩa với việc agent đó đang làm việc hoặc nhận lệnh.
   - Các trường trạng thái (`Status`, `Model`, `Quota`, `Task / Session`, `Owner`, `Heartbeat`, `Worktree`) nếu thiếu nguồn xác thực authoritative từ runtime adapter bắt buộc phải hiển thị rõ ràng là `UNKNOWN`.
   - Huy hiệu `Process observed` chỉ xác nhận nhị phân tiến trình đang chạy trong OS, không ngụ ý trạng thái khỏe mạnh hay tiến độ task.
2. **Bảo toàn dữ liệu Task Board (No Silent Task Drop)**:
   - Tên task được ưu tiên trích xuất từ projection chuẩn hóa (`t.name || t.title || t.taskId`).
   - Mọi trạng thái task (kể cả trạng thái mới hoặc chưa được ánh xạ trong chuẩn `contract.js`) đều được gom vào cột `Unmapped / Khác`, tuyệt đối không âm thầm loại bỏ khỏi giao diện.
3. **An toàn bảo mật & Vòng đời Token trong bộ nhớ (In-Memory Only)**:
   - Token phiên (`AXIO_MC_TOKEN`) được truyền qua URL hash fragment (`#token=<token>`).
   - Giao diện lập tức đọc và xóa fragment khỏi thanh địa chỉ thông qua `history.replaceState(null, '', location.pathname)`.
   - Token chỉ lưu trong biến private instance của JavaScript trong bộ nhớ trang; tuyệt đối không ghi vào `localStorage`, `sessionStorage`, `document.cookie`, DOM attribute hay `console.log`.
4. **Xử lý ngắt kết nối & mất thẩm quyền (Fail-Closed & Anti-Stale Presentation)**:
   - Khi API trả về HTTP 401 (Unauthorized) hoặc 403 (Forbidden/Origin/Host/CSRF fence), hệ thống **ngay lập tức hủy timer polling** (`clearInterval`), không gửi request vô tận lên server.
   - Giao diện **xoá toàn bộ dữ liệu quan sát của phiên cũ** (`clearObservation`): fleet thay bằng "Không có quan sát runtime mới.", board và receipt rỗng, Integration Queue cùng bảng worktree trở về "Git observation unavailable", registry báo "Registry chưa kết nối".
   - Banner cảnh báo và lớp `.is-stale` vẫn được giữ để nêu rõ phiên không còn hợp lệ, nhưng không bản ghi nào của phiên cũ tiếp tục được trình bày như dữ liệu live.
5. **Nối Command API thật & Xử lý 405 Method Not Allowed**:
   - Mọi lệnh can thiệp (`Assign`, `Pause`, `Resume`, `Stop worker`, `Release desktop`, `Emergency stop`, `Reassign`, `Cancel`) đi qua endpoint `/api/command` khi adapter tồn tại.
   - Các nút can thiệp và textarea Goal/prompt **bị `disabled` cho tới khi backend xác nhận adapter**; chỉ nút `Thử kết nối Command API` (probe) luôn bật vì đó là cách phát hiện adapter. Chỉ phản hồi thành công (khác 405) mới bật lại các nút.
   - Khi backend ở chế độ read-only và chưa có fenced command adapter, server trả về `HTTP 405 { error: "Command adapter unavailable; no action dispatched" }`. Giao diện hiển thị giải thích chi tiết, không văng lỗi unhandled.

---

## 2. Kiến trúc & Tổ chức File

```
extensions/mission-control/
├── src/
│   ├── index.js          # HTTP loopback server (Cordis plugin mount)
│   ├── observe.js        # Fleet process discovery, Git worktree & journal reader
│   ├── panel.html        # Trang HTML tự chứa (self-contained) bao gồm layout, style và controller
│   └── ui/               # Source modules phục vụ phát triển & kiểm thử
│       ├── styles.css    # Hệ thống CSS Design System (Light/Dark, Responsive, Accessibility)
│       ├── api.js        # MissionControlApi client (quản lý token, polling, command probe)
│       ├── components.js # Renderers cho Fleet, Board, Worktrees, Evidence
│       └── app.js        # Controller điều phối toàn bộ vòng đời ứng dụng
├── test/
│   ├── observe.test.js   # Unit test cho parseJournal
│   └── server.test.js    # Integration test cho security fences
├── UI.md                 # Tài liệu này
└── README.md             # Tổng quan extension
```

> **Lưu ý kiến trúc**: Backend `src/index.js` phục vụ file tĩnh duy nhất `panel.html` tại route `GET /` với Content Security Policy nghiêm ngặt (`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`). Do đó, `panel.html` được thiết kế tự chứa toàn bộ CSS và JavaScript runtime để hoạt động độc lập không phụ thuộc vào việc load các file con qua mạng.

---

## 3. Chi tiết Các Khối Chức năng

### 3.1. Header & Điều khiển Toàn cục
- **Brand Title**: `AXIOREN Mission Control` kèm phụ đề vai trò.
- **Connectivity Indicator**:
  - `LIVE` (Xanh lục): Đang kết nối ổn định và nhận dữ liệu trong vòng 8 giây gần nhất.
  - `MẤT KẾT NỐI (STALE)` (Hổ phách): Gặp lỗi mạng hoặc máy chủ không phản hồi; dữ liệu cũ bị làm mờ.
  - `CHƯA XÁC THỰC` (Đỏ): Token không đúng, thiếu token hoặc vi phạm Origin/Host/CSRF. Polling dừng vĩnh viễn.
- **Nút "Cập nhật"**: Gửi request thủ công ngay lập tức; vô hiệu hóa trạng thái nút khi đang trong tiến trình tải.
- **Nút "Giao diện: Sáng / Tối"**:
  - Gắn class `.dark` trực tiếp lên `document.documentElement` (`:root`), bảo đảm scrollbar của trình duyệt đồng bộ theo giao diện tối.
  - Tự động nhận diện thiết lập `prefers-color-scheme` của hệ điều hành khi khởi tạo.
  - Cập nhật thuộc tính trợ năng `aria-pressed="true|false"`.

### 3.2. IDE Fleet (Runtime Processes)
- Hiển thị 4 thẻ cho 4 IDE worker: `Codex`, `Antigravity`, `DSH`, `AutoClaw`.
- **Huy hiệu Availability**:
  - `Process observed`: Nền xanh dương nhạt (`--infobg`), chữ xanh đậm (`--info`).
  - `Process not observed`: Nền xám nhạt (`--neutralbg`), chữ xám viền mờ (`--muted`).
- **Danh sách chỉ số**:
  - `Status`: `UNKNOWN` (chữ nghiêng nhạt nếu không có adapter).
  - `Model`: `UNKNOWN`.
  - `Quota`: `UNKNOWN`.
  - `Task / Session`: `UNKNOWN`.
  - `Owner`: `UNKNOWN`.
  - `Heartbeat`: `UNKNOWN`.
  - `Worktree`: `UNKNOWN`.
  - `Processes`: Danh sách các PID thực tế tìm thấy trên hệ thống Windows.

### 3.3. Task Board (Orchestration Projection)
- Hiển thị trạng thái phân phối task dựa trên projection dựng từ canonical `events.jsonl`.
- **7 Cột trạng thái**:
  1. `Backlog`: Task có trạng thái `accepted`.
  2. `Assigned`: Task có trạng thái `queued`.
  3. `Running`: Task có trạng thái `running` hoặc `recovering`.
  4. `Review`: Task có trạng thái `verifying`.
  5. `Done`: Task có trạng thái `done`.
  6. `Blocked`: Task có trạng thái `blocked`, `failed`, `interrupted`, hoặc `cancelled`.
  7. `Unmapped / Khác`: Mọi task có status chưa từng thấy trước đây hoặc không hợp lệ. Đảm bảo 100% task đều xuất hiện trên màn hình.
- **Thẻ Task**:
  - Tên task chuẩn hóa theo projection (`t.name || t.title || t.taskId`).
  - Huy hiệu trạng thái và ID task.
  - Thông tin executor (`hub-orchestrator`, `dsh-agent-loop`).
  - Nút **Chi tiết**: Mở dialog modal hiển thị toàn bộ JSON projection của task.
  - Nút **Reassign** & **Hủy**: Gửi lệnh thăm dò tới `/api/command`; bị `disabled` cùng lúc với các nút can thiệp khác khi chưa có command adapter.

### 3.4. Supervisor Console & Emergency Control
- **Supervisor Console**:
  - Hộp nhập liệu Goal / Prompt kèm nút `Assign`.
  - Nút `Thử kết nối Command API`: Cho phép kiểm tra trạng thái adapter của backend bất kỳ lúc nào.
- **Emergency Control**:
  - 5 nút can thiệp khẩn cấp: `Pause dispatch`, `Resume dispatch`, `Stop worker`, `Release desktop`, `Emergency stop` — tất cả `disabled` khi chưa có command adapter.
  - Khi người dùng bấm nút (sau khi adapter được xác nhận): Gửi `POST /api/command` kèm Bearer token.
  - Phản hồi HTTP 405 được hiển thị thành thông báo rõ ràng trong hộp notice:
    *"Backend phản hồi (HTTP 405): Command adapter unavailable; no action dispatched. Command adapter với lease fencing chưa sẵn sàng hoặc đang ở chế độ read-only."*

### 3.5. Integration Queue (Git Worktrees)
- Khối `#git-summary` hiển thị checkout đang quan sát, các commit gần nhất, thay đổi chưa xác minh và mức sẵn sàng từ `/api/observe` (`integration`).
- Đọc danh sách worktree từ Git porcelain output.
- Hiển thị bảng gồm: Đường dẫn thư mục worktree, Nhánh Git, Mã commit HEAD.
- Nút **Diff** & **Log**: Thăm dò endpoint `/api/diff` và `/api/logs`; hiển thị giải thích khi backend trả về 404.
- Tùy chọn xem output raw trong thẻ `<details>`.

### 3.6. Runtime Evidence & Projection Raw
- Hiển thị các receipt JSON lưu trữ trong thư mục bằng chứng (`AXIO_MC_EVIDENCE`).
- Cho phép mở rộng / thu gọn từng receipt để kiểm tra tính toàn vẹn dữ liệu.
- Khối Projection Raw hiển thị JSON thô của read model hiện thời để audit.

---

## 4. Hướng dẫn Khởi chạy & Kiểm thử UI

### Khởi chạy môi trường:
```powershell
$env:AXIO_MC_PORT = "31999"
$env:AXIO_MC_TOKEN = "test-token-valid-01234567890123456789"
$env:AXIO_MC_REPO = (Get-Location).Path
$env:AXIO_MC_GIT = "C:\Program Files\Git\bin\git.exe"
$env:AXIO_MC_POWERSHELL = "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
$env:AXIO_MC_JOURNAL = "" # Optional canonical events.jsonl
$env:AXIO_MC_EVIDENCE = "" # Optional evidence directory

# Chạy server
node -e "import('./extensions/mission-control/src/index.js').then(m => m.apply({ logger: console, effect: f => f() }))"
```

### Mở trình duyệt:
Truy cập địa chỉ:
```
http://127.0.0.1:31999/#token=test-token-valid-01234567890123456789
```
Trình duyệt sẽ tự động xóa fragment `#token=...` và giữ token an toàn trong bộ nhớ trang.
