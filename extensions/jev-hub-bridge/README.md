# jev-hub-bridge — experimental AXIOREN orchestration

Bridge Cordis ngoài core DSH: nhận goal qua HTTP, chọn Hub REST hoặc DSH headless, theo dõi task, kiểm chứng và cung cấp Board/Members/Graph/Replay. Xem [roadmap](../../ROADMAP.md) để biết phạm vi nghiệm thu; package không phải nền tảng điều khiển desktop hoàn chỉnh.

## Admission và scheduling

`POST /goal` nhận `text`, `goalId` tùy chọn và `parts[]`. Mỗi part có `name` duy nhất, `complexity`, `spec`, và `dependsOn` tùy chọn. Schema, tên trùng, dependency thiếu và cycle được kiểm trước event hoặc spawn; lỗi trả HTTP 422. GoalId đã có trả 409 qua HTTP, không chạy lại task.

Task chỉ được dispatch khi mọi prerequisite ở trạng thái `done` với verdict `verified`. Prerequisite failed/blocked/cancelled làm downstream blocked. `AXIO_MAX_WORKERS` là số nguyên dương, mặc định 2. Tasks độc lập có thể chạy song song trong giới hạn đó; DSH tasks dùng cùng workspace chạy nối tiếp để inventory có thể quy trách nhiệm thay đổi.

Caller cung cấp parts; bridge chưa có planner tự phân rã text. Hai rule hiện chọn Hub cho multi-step cần verify/DAG và DSH cho focused/trivial. Hub vẫn sở hữu DAG nội bộ, verify/review và budget của run được ủy quyền. Dispatcher/NIM helper không được coi là product integration chỉ vì có source hoặc driver.

## Event log và recovery

`<AXIO_HOME>/events.jsonl` là dữ liệu canonical. `state.json` chỉ là checkpoint và được dựng lại từ log khi boot, kể cả snapshot còn tồn tại hoặc hỏng. Append được fsync trước checkpoint. Event sequence thiếu, JSON hỏng hoặc duplicate sequence xung đột làm recovery dừng với lỗi có cấu trúc; không xóa hoặc bỏ event để tạo PASS.

`writer.sqlite` giữ SQLite write transaction độc quyền trong suốt vòng đời bridge. OS giải phóng lock khi process chết; không suy quyền sở hữu từ PID trong lock file. Không chạy hai bridge trên cùng home. Writer chỉ được giải phóng sau khi monitoring, in-flight operations và owned workers đã dừng.

Admission được ghi nguyên goal/tasks trong một event trước dispatch. Mỗi DSH attempt ghi spawn intent trước launch, rồi ghi PID cùng attempt sau launch. Restart không có định danh attempt khớp, hoặc thấy worker vẫn sống nhưng không thuộc executor mới, sẽ quarantine workspace và BLOCKED, không tự retry. Quarantine được ghi event và giữ qua restart; cần owner kiểm tra worker/effects trước khi chuyển sang workspace sạch, không xóa evidence để mở khóa.

Restart ở `verifying` chạy lại kiểm chứng từ baseline đã ghi mà không chạy lại write. Recovery chỉ retry khi có inventory ban đầu đầy đủ, không có thay đổi ngoài scope, và worker cũ đã không còn sống. Write có hash khớp được reconcile acknowledgment rồi verify; hash không khớp hoặc kết quả chưa rõ làm BLOCKED. Retry và reviewer repair đều có biên.

## Workspace review

Trước launch, bridge inventory toàn bộ file trong DSH workspace, bỏ dữ liệu quản trị `.git`. Sau task, inventory lại để tìm file mới, sửa, xóa và đổi tên, bao gồm tracked/untracked. Reviewer nhận complete change set cùng verification và declared artifact diff. Extra changes, thiếu inventory hoặc link/junction chưa quan sát an toàn đều không được APPROVE.

Task cũ thiếu baseline không được lấy filesystem sau execution làm baseline thay thế. Shared workspace không được có external writers trong run. Inventory là quan sát file, không phải OS sandbox; effects ngoài workspace và descendants không được quan sát vẫn là UNKNOWN.

Reviewer mặc định là deterministic. REJECT do nội dung declared file có thể repair nếu còn biên; REJECT do inventory thiếu hoặc ngoài scope không tự repair. Model claim không phải verification evidence. Manual verify không được chấm worker còn sống hoặc chạy đồng thời hai lần verify của một task.

## CLI execution authority

`src/dispatcher/cli-capability.js` mặc định `executionMode: 'restricted'`, trả `UNSUPPORTED_CONTAINMENT` và không spawn vì chưa có containment provider thực. Cwd hoặc basename allowlist không giới hạn quyền filesystem của chương trình.

Full access là quyền native, `sandboxed: false`. Caller tin cậy phải cấu hình executable absolute path/SHA-256, callback `authorizeFullAccess`, `grantHome` tuyệt đối và callback audit. Grant phải có id, owner, expiry và `commandSha256` khớp command/executable/cwd/environment đã resolve; nó được tiêu thụ bền trước launch và không dùng lại. Model arguments không tự tạo quyền. Environment chỉ nhận các biến cấu hình được phép, không kế thừa toàn process environment. Receipts công khai `accessMode`, `sandboxed` và phần side effects chưa quan sát.

Chưa có Full Access toggle của AXIOREN trên UI. Không quảng bá adapter full access như một flow product hoàn thành. MCP/ACP/browser/GUI/remote dispatcher adapters vẫn trả `NOT_IMPLEMENTED`.

## Cấu hình và transport

| Biến | Nghĩa |
|---|---|
| `AXIO_HOME` | Home bridge riêng: log, checkpoint, token và writer lock |
| `AXIO_BRIDGE_PORT` | Loopback command listener; `0` yêu cầu OS cấp port và port thật được ghi plugin.log |
| `AXIO_HUB_URL` | Hub daemon được cấp riêng; không dùng legacy production cho acceptance |
| `AXIO_WORK_ROOT`, `AXIO_DSH_WORK`, `AXIO_HUB_WORK` | Thư mục runtime và workspaces |
| `AXIO_SCRATCH_ROOT` | Scratch root được cấp; không thay bằng platform TEMP chung |
| `AXIO_DSH_HOME`, `AXIO_AGENTS_HOME` | Homes cô lập cho DSH worker; sai/missing home làm block trước spawn |
| `AXIO_CLI_ENTRY`, `AXIO_PATCH_FILE` | CLI được build và profile overlay của worker |
| `AXIO_MAX_WORKERS` | Worker cap dương, mặc định 2 |
| `AXIO_POLICY_MODE`, `AXIO_POLICY_EXTRA_ROOTS` | Declared-write gate, không phải containment của arbitrary CLI |
| `AXIO_BRIDGE_TOKEN` | Override command token; không in vào logs |

Command endpoint dùng Bearer token riêng theo bridge home, Host/Origin/CSRF fences và không phát wildcard CORS. UI chỉ đọc `/axio-bridge/*` cùng origin qua authentication của host, không đoán port từ localStorage. Các route đọc gồm health, projection, events và orchestration/replay. Same-origin POST bị từ chối; command POST đi qua listener riêng đã xác thực.

Auth được resolve trước engine/timer/writer. Plugin disable ngừng admission, drain operations và owned workers rồi đóng server/writer. Executor chỉ kill child handles nó tạo, không kill một PID tùy ý. Tác động remote admission đã được gửi trước disable vẫn cần reconcile với Hub; shutdown không tuyên bố đã rollback remote effects.

## Tests và phạm vi evidence

Chạy `pnpm test` tại thư mục package. Test entrypoint dùng Node discovery và chạy được trên Windows/Node hiện tại. Tests gồm admission/DAG, canonical journal và crash-process windows, workspace scope, grants, auth, lifecycle, recovery, projection và replay. Real-runtime acceptance và báo cáo JEV-R-008 được giữ ngoài các test fixture.

Faux adapter gọi tool DSH thật nhưng không phải model-live. Saved NIM matrix/T11/T12/T14 là evidence model/tool trước đó, không chứng minh host đã tích hợp NIM reviewer, budget, role registry hay streaming. EXE/Electron/GUI remote control, Tailscale, Telegram và Discord giữ planned đến khi có acceptance riêng.

[Upgrade guide](../../docs/upgrade-guide/v0.2.2-rc.3/axioren-bridge-remediation/guide.md) mô tả các thay đổi admission, log, inventory và CLI authority. Không dùng guide để sửa lịch sử evidence cũ thành PASS.
