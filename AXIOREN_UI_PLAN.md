# Kế hoạch giao diện Axioren

Axioren ưu tiên điều phối công việc theo goal. Người dùng mở Orchestrate để giao việc, theo dõi task và kiểm tra kết quả. Direct dùng phiên chat của dự án cho công việc cần tương tác với một trợ lý.

| Bước | Thay đổi | Tiêu chí nghiệm thu |
| --- | --- | --- |
| 1. Vào app | Nhận diện Axioren trên sidebar, tiêu đề và màn chat. Chuyển cấu hình provider về Settings → Models. | Mở app không cần tài khoản DeepSeek. Mở được Models và vào phiên Direct. |
| 2. Giao việc | Ưu tiên Orchestrate trong điều hướng. Work mở form tạo goal, có lựa chọn xác minh và đường dẫn đầu ra theo loại tác vụ. | Gửi goal nhận phản hồi từ host. Chuyển tab giữ bản nháp. Người dùng có thể về Direct qua một nút. |
| 3. Theo dõi và kiểm tra | Board, Graph, Review, Agents, Replay và Apps hiển thị projection của bridge. Tóm tắt runtime dùng cùng nguồn dữ liệu. | Kiểm tra goal và task theo lifecycle thật, thao tác Pause/Resume và đọc kết quả qua reload. Khi mất kết nối, app hiển thị lỗi và khóa gửi mới. |
| 4. Vận hành dài hạn | Hoàn thiện cấu hình bridge cho phân phối Desktop, hợp nhất yêu cầu duyệt và nối danh mục adapter theo capability. | Cài mới, mở lại và chạy goal qua profile thật trên Desktop. Kiểm tra cả luồng provider trực tiếp và luồng điều phối, cùng chủ sở hữu quyền duyệt. |

Giữ shell, session, quyền và theme của Harness. Chạy các kiểm tra build, smoke trình duyệt và nghiệm thu thêm trên Desktop cho phần đóng gói. Trình kiểm tra điều phối đọc trạng thái đã ghi của host. Các adapter tiếp tục do runtime chọn qua cấu hình và capability.

Graph dùng thanh điều khiển zoom và vừa khung theo [React Flow](https://github.com/xyflow/xyflow), cùng thao tác kéo vùng trống để di chuyển sơ đồ theo [Cytoscape.js Panzoom](https://github.com/cytoscape/cytoscape.js-panzoom). Node worker mở chi tiết bằng Enter hoặc Space.

Xem [G5 trong roadmap](ROADMAP.md#7-g5--ui-redesign-trên-nền-ui-dsh) và [cấu hình bridge](extensions/jev-hub-bridge/README.md#configuration-and-transport).
