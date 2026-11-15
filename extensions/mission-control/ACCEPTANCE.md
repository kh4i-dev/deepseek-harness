# Mission Control — Acceptance & Regression

Bộ acceptance chạy trên **sản phẩm thật** (`src/index.js` mount qua Cordis `apply(ctx)`, HTTP listener thật, process con thật, browser thật), không dùng mock để lấy PASS.

## 1. Phạm vi và mức tin cậy

Mission Control hiện tại là **panel quan sát read-only** có auth loopback: `GET /api/observe` trả fleet/git/journal/evidence; mọi method khác `GET` đều bị chặn. Nó **chưa** có command plane (dispatch, owner lease, fencing token, handoff).

Vì vậy bộ test tách làm hai loại, và loại nào cũng ghi rõ trong evidence:

- `kind: "runtime"` — dựng app thật trong process con, gọi HTTP thật, đo side effect bằng hash cây scratch, đóng/mở lại process thật.
- `kind: "runtime-gui"` — Chrome/Edge headless thật qua CDP, đọc DOM của `panel.html` và so với JSON API thật.

`status` của mỗi case: `PASS` (mọi check quan sát được đều đúng) · `FAIL` (có check sai, kèm expected/actual) · `PARTIAL` (phần chạy được đã PASS, phần còn lại BLOCKED) · `BLOCKED` (backend chưa có capability) · `SKIP` (môi trường không chạy được, kèm lý do).

Quy ước bắt buộc: **không** thay capability thiếu bằng mock rồi tuyên bố đạt. Capability thiếu phải là `BLOCKED` kèm bằng chứng runtime về việc thiếu.

## 2. Cách chạy

```sh
# Toàn bộ suite (khoảng 20–25s trên Windows, gồm GUI thật)
node extensions/mission-control/test/acceptance/run-acceptance.mjs

# Chỉ các case cần thiết
node extensions/mission-control/test/acceptance/run-acceptance.mjs --only=01-auth-fences,10-gui-panel

# Chỉ định nơi ghi evidence
node extensions/mission-control/test/acceptance/run-acceptance.mjs --out=".artifacts/manual-run"
```

Runner exit `1` khi có bất kỳ check `FAIL`; `BLOCKED` không làm đỏ nhưng hiện trong tổng kết.

Test hiện hữu của extension (không thuộc acceptance):

```sh
node --test extensions/mission-control/test/observe.test.js extensions/mission-control/test/server.test.js
```

Yêu cầu môi trường: Node ≥ 24 (dùng `WebSocket` toàn cục cho CDP), `git` và `pwsh` có trên PATH (plugin bắt buộc đường dẫn tuyệt đối), Chrome/Edge cho case GUI (đặt `AXIOREN_ACCEPTANCE_CHROME` để chỉ định; thiếu browser ⇒ case GUI `SKIP` có lý do, không giả PASS).

Môi trường của mỗi case là scratch riêng trong `os.tmpdir()`: repo Git mới, journal canonical, thư mục receipt, thư mục artifact, profile browser. Port do OS cấp (`listen 0`), token sinh mới mỗi lần chạy (`crypto.randomBytes`), và **không** đọc token hay cấu hình từ app/IDE nào khác. Scratch luôn được dọn trong `finally`, kể cả khi case ném lỗi.

## 3. Ma trận coverage

| Hạng mục yêu cầu | Case | Mức | Trạng thái |
| --- | --- | --- | --- |
| Auth thiếu/sai, Origin/Host lạ, command không được phép bị chặn **trước** side effect | `01-auth-fences` | runtime | **PASS** (27 check) |
| RequestId trùng không dispatch hai lần | `02-command-plane-absent` | runtime | **BLOCKED** |
| Hai owner tranh cùng task: writer thứ hai bị từ chối | `02-command-plane-absent` | runtime | **BLOCKED** |
| Fencing token cũ không được ghi hoặc chuyển trạng thái | `02-command-plane-absent` | runtime | **BLOCKED** |
| Worker mất heartbeat/stop: handoff bị chặn tới khi xác minh ngừng ghi | `02-command-plane-absent` | runtime | **BLOCKED** |
| Restart/reconnect không tạo task hoặc dispatch trùng | `06-restart-no-duplicate` | runtime | **PARTIAL** — không tạo task: PASS; dispatch trùng: BLOCKED |
| Một receipt JSON hỏng không làm mất các receipt hợp lệ | `07-corrupt-receipt` | runtime | **PASS** (10 check) |
| Unload khi đang observe: chờ child process và listener đóng, không process mồ côi | `08-unload-observe` | runtime | **PASS** (12 check) |
| GUI hiển thị đúng dữ liệu API; mất auth không giữ dữ liệu cũ như live; Light/Dark; disabled controls | `10-gui-panel` | runtime-gui | **PASS** (46 check) |
| (bổ sung) Journal thiếu dòng cuối / lệch seq / JSON hỏng ⇒ registry fail-closed | `09-journal-ambiguous` | runtime | **PASS** (27 check) |

## 4. Từng case kiểm gì

**`01-auth-fences`** — gửi request thô bằng `node:http` để đặt được `Host`/`Origin` tuỳ ý: thiếu token, token sai, thiếu scheme `Bearer`, `Origin` lạ, `Sec-Fetch-Site: cross-site`, `Host` không loopback ⇒ `401/403` đúng rule; `POST`/`PUT` khi có token ⇒ `405` kèm `Command adapter unavailable; no action dispatched`; panel không phục vụ cho Host lạ, không nhúng token, có CSP `frame-ancestors 'none'`. Sau loạt request đó, **hash toàn bộ** repo + evidence + journal không đổi và `git status` vẫn sạch ⇒ chặn trước side effect, không phải chặn sau khi đã ghi.

**`06-restart-no-duplicate`** — dừng host rồi mở lại trên cùng scratch: listener cũ đóng hẳn (không còn cổng mồ côi), tập `taskId` trùng khít, `eventSeq` không tăng, journal giữ **nguyên byte**. Không có task/dispatch nào được tạo bởi restart.

**`07-corrupt-receipt`** — thư mục receipt có 2 file hợp lệ, 1 file JSON hỏng, 1 file sai pattern tên, 1 file `.txt`: API vẫn trả 2 receipt hợp lệ nguyên nội dung, lỗi được báo riêng theo `evidence/broken.json`, file không khớp filter không sinh nhiễu.

**`08-unload-observe`** — hai mức: (A) `runObservationCommand` với process con thật, abort giữa lúc chạy ⇒ promise chỉ kết thúc khi child đã chết, PID không còn sống; (B) dispose đúng lúc `/api/observe` đang chạy ⇒ `dispose` không kết thúc khi descendant `pwsh` còn sống, sau đó không còn descendant nào, listener đóng (request mới bị từ chối kết nối), host thoát `code 0`.

**`09-journal-ambiguous`** — journal thiếu `\n` cuối, lệch `seq`, trùng `seq`, hoặc JSON hỏng ⇒ `registry: null` + lỗi `registry` tường minh, **không** trả task đoán mò; nguồn độc lập (fleet) vẫn hiển thị.

**`10-gui-panel`** — Chrome headless thật: số/tên worker kèm huy hiệu availability, danh sách task và trạng thái, receipt, checkout + commit và bảng worktree, nguồn canonical đều khớp JSON API; token bị xoá khỏi URL và không có trong DOM/localStorage; 6 nút điều phối (Assign, Pause/Resume dispatch, Stop worker, Release desktop, Emergency stop) cùng nút Reassign/Hủy trên task card và textarea `disabled`, nút Cập nhật/đổi giao diện vẫn dùng được; tương phản chữ ≥ 4.5:1 ở cả Light và Dark (ảnh chụp lưu làm artifact); sau khi server đổi token (trang còn token cũ) ⇒ `HTTP 401`, fleet chuyển thành "Không có quan sát runtime mới.", board và receipt bị xoá, Integration Queue + bảng worktree thành "Git observation unavailable", registry báo "Registry chưa kết nối", control vẫn `disabled` — **không** giữ dữ liệu cũ như dữ liệu live.

## 5. Chưa đạt / BLOCKED

Đây là danh sách acceptance **chưa đạt**, không phải "đã xong":

1. **RequestId trùng không dispatch hai lần** — không tồn tại endpoint dispatch: `POST /api/dispatch`, `/api/command`, `/api/tasks` đều `405` với `Command adapter unavailable; no action dispatched`. Không có bề mặt để đo dedupe.
2. **Hai owner tranh cùng task** — không có endpoint assign/claim/owner; task projection không có trường `owner`.
3. **Fencing token cũ** — không có đường ghi trạng thái (mọi method khác `GET` đều `405`), payload không có `fencingToken`.
4. **Handoff khi worker mất heartbeat/stop** — `heartbeat` luôn `null`, trạng thái worker luôn `UNKNOWN` (process tồn tại ≠ heartbeat), và không có endpoint handoff.

Bốn mục này sẽ chỉ chuyển sang PASS khi backend có command plane thật; khi đó thêm case mới dùng chính endpoint đó, không sửa case hiện có thành mock.

## 6. Bằng chứng

Mỗi lần chạy ghi một file JSON (`evidence.json`) trong thư mục `--out` (mặc định `test/acceptance/.artifacts/run-<timestamp>/`, đã gitignore), gồm:

- `target`: branch, commit, worktree của lần chạy;
- `environment`: Node, platform, OS, CPU;
- `limitations`: giới hạn đã biết của chính lần chạy đó;
- `cases[]`: `id`, `kind`, `status`, `counts`, từng `check` với `status` + `detail`, `evidence` có cấu trúc (status code, hash journal, PID con, số đo thời gian…);
- `artifacts[]`: ảnh chụp GUI đã copy ra `--out/artifacts/`;
- `summary`: tổng `pass/fail/blocked/skip` và `verdict`.

Không có token, cookie hay credential nào trong evidence: chỉ có độ dài/số lượng và status code.

## 7. Giới hạn đã biết

- Chưa boot toàn bộ DSH host: worktree này không có `node_modules`/`build:artifacts`, nên plugin được mount qua đúng seam sản phẩm (`apply(ctx)` trong process con). Đây là đường sản phẩm dùng, nhưng chưa phải bằng chứng boot host.
- `API.md` của Integrator chưa có trong worktree tại thời điểm viết; hợp đồng được đọc từ `src/index.js`, `src/observe.js`, `src/panel.html`. Khi `API.md` xuất hiện, đối chiếu lại tên endpoint/field và cập nhật case tương ứng.
- Chrome tự gọi `/favicon.ico` (không có token) nên log trình duyệt có một dòng `401`; đây là nhiễu của browser, không phải lỗi panel.
- `git status` do chính observation chạy có thể làm Git refresh stat-cache của `.git/index`; vì vậy phép so side effect bỏ qua thư mục `.git` và kiểm trạng thái Git riêng (`HEAD` + `git status --porcelain`).

## 8. Thêm case mới

Đặt file trong `test/acceptance/cases/<số>-<tên>.mjs`, export `meta = { id, title, kind, covers }` và `run(t)`. Dùng `t.ok/t.eq/t.eqStrict/t.skip/t.blocked` để ghi từng phát biểu; `t.record(key, value)` cho bằng chứng có cấu trúc; `t.artifact(name, path)` cho ảnh/log. Scratch và cleanup do runner lo; case chỉ cần dùng `t.scratch`. Không đặt logic sản phẩm trong `test/fixtures/**` — fixture chỉ là dữ liệu vào (event JSONL, receipt, process con).
