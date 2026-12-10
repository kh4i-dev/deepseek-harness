# Independent review — 20/11/2026

Reviewer chỉ đọc source, không sửa file hoặc gọi model API. Root là coding owner duy nhất.

Finding P2: usage thiếu bị hiện thành 0 đã đo. Đã sửa: thiếu/invalid usage trả null; UI hiện UNKNOWN; ngân sách khai báo chặn lượt gọi tiếp theo khi usage không đo được. Reviewer kiểm tra lại và xác nhận finding resolved. Regression test dispatcher-executor.test.js PASS.

Yêu cầu một agent loop vẫn CHƯA ĐẠT. DispatcherExecutor xây messages và gọi ToolDispatcher.runLoop; vòng đó sở hữu model requests, tool-call detection, transcript mutation, termination và turn limits bên cạnh DSH agent-loop. Functional live PASS không thay cho architectural acceptance. Chưa thấy registry đa-provider mới trong phạm vi đã đọc.

Bước sửa tối thiểu: tái dùng DSH provider/model mechanism và session/agent execution; đưa dispatcher/adapters vào tool extension point; lấy usage/model/replay từ Session events. Không dựng engine khác.
