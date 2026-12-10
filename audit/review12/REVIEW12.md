# AXIOREN REVIEW-12 — kết quả thực nghiệm ngày 20/11/2026

Gate 3.5R vẫn PASS tại `3d117ae6` / `55ff24cb25b9`. Không mở lại gate đó. Báo cáo này dành cho phần sản phẩm tiếp theo, trên HEAD `f0b9e6c0` cùng working tree chưa commit; xem `source-manifest.json` để đối chiếu chính xác file.

## Kết quả đã quan sát

- ProductBrand đi từ cấu hình Host qua kênh Settings hiện có tới browser: tên/mark sidebar, tên/mark màn Direct trống và browser title dùng cùng identity. Có slot `shell.document.title` và `conversation.hero.brand.name`; không sửa DOM để che giao diện.
- NavigationContribution cho profile đổi nhãn, thứ tự và ẩn launcher theo panel id. Panel, action và backend vẫn được đăng ký. Profile Axioren ưu tiên Orchestrate và đưa mục Plugins về nhãn Extensions.
- Đã sửa đường gửi của workspace chính: lựa chọn Model và công cụ thực sự gửi `spec.dispatcher`, thay vì chỉ có form/option nhưng request thiếu routing metadata. Dispatcher cũng yêu cầu đường dẫn artifact khi giao việc.
- Model/usage/error được ghi vào journal và dựng lại trong projection, Board detail, Members và Replay. Graph không còn gắn nhãn dsh cho mọi executor khác Hub. Thiếu usage trả về UNKNOWN; không biến thành số 0 đã đo.
- Ngân sách có trường nhập gửi tới backend. Runtime dừng trước lượt model tiếp theo khi hết ngân sách hoặc khi không đo được usage; `hardCap=false` vì request đang chạy chưa được giữ chỗ input tokens. Không quảng cáo giới hạn tuyệt đối.

## NIM live — PASS chức năng

14/14 kiểm tra PASS từ thao tác Playwright thật trên app. Provider `nvidia-nim`, model `z-ai/glm-5.3-flash`; 2 lượt, 1 tool call, 1204 tokens do provider trả. Goal `axio-goal-1795169380084-huysxe` đạt VERIFIED. File thật được kiểm tra từ đĩa; reviewer `deterministic-diff-v1` approved. Policy/schema/adapter/tool-result đều có receipt. Một dispatch, không dùng model giả cho bài này. Reload vẫn hiện model; 0 console error và 0 HTTP response lỗi.

Bằng chứng: `live-ui-results.json`, `live-events.jsonl`. Lần chụp lại sau sửa nhãn Graph chỉ mở journal của bài NIM đã chạy, không dispatch lại và không cấp key: `replay-ui-results.json`. Không tính lần replay thành một lượt chạy model mới.

## Trạng thái nghiệm thu

| Phần | Kết luận |
| --- | --- |
| P1 browser branding/navigation | Có source và kiểm tra Host→browser thật. Native Desktop welcome/app metadata chưa được nghiệm thu với contract này. |
| P2 live vertical slice | PASS chức năng model→tool→policy→verify/review→VERIFIED. |
| P2 yêu cầu một agent loop | CHƯA ĐẠT. DispatcherExecutor vẫn gọi ToolDispatcher.runLoop bên cạnh DSH agent-loop. Reviewer độc lập xác nhận đây là lặp trách nhiệm model requests, transcript và termination. Không đánh đồng live PASS với đạt kiến trúc. |
| P2 provider reuse | Không thêm registry đa-provider mới. Cấu hình NIM trực tiếp vẫn tách khỏi provider/model mechanism của DSH; cần hợp nhất trong bước một loop. |
| P3 Apps/Settings | Catalogue executor và Settings→Models hiện có dùng backend thật. Quản lý provider/CLI/MCP/ACP/capabilities/skills và enable/config thống nhất chưa hoàn tất. |

## So sánh chọn lọc với Lealia-HUB

Đã đọc source `E:/Tools/Lealia-HUB/hub/src/llm/index.js`, `openai-compatible.js`, `models.js`, `retry.js`; không sửa repo đó và không đọc memory của nó. Lealia-HUB sở hữu registry, chuẩn hóa messages/tools, SSE/tool-call deltas, model discovery và retry classification. AXIOREN hiện giữ NimClient transport có timeout/retry/circuit breaker và dùng response model identity trong journal. Chưa port streaming/model discovery; không copy cả registry hay tuyên bố đã hợp nhất provider layer.

Bước bắt buộc kế tiếp: dùng DSH session/agent-loop và provider/model registry hiện có cho task NIM; đưa dispatcher vào tool execution extension point, không dùng runLoop riêng trên production path. Model/usage/Replay sau đó đọc DSH Session events. Không tạo engine mới.

## Dấu vết shell đã loại bỏ hoặc thay thế

- Sidebar bỏ version/commit/dirty badge khi ProductBrand đang sở hữu tên sản phẩm.
- Browser title và hero Direct dùng Axioren từ cấu hình sản phẩm.
- Plugins launcher đổi thành Extensions, Orchestrate được ưu tiên qua contribution; không xóa plugin manager/service.
- Mark sidebar và hero dùng cùng monogram; không phụ thuộc đổi chữ bằng selector DOM.

Không tuyên bố đã xóa mọi chuỗi DSH: tên service/adapter trong bằng chứng kỹ thuật, một số Settings/extension metadata và các màn native chưa được audit toàn bộ.

## UX còn chưa đạt

- Replay và Apps còn thiên về bảng chẩn đoán; còn raw event names, ids, font nhỏ và tiếng Anh/Việt lẫn nhau.
- Graph còn nhiều khoảng trắng, các nhãn dài bị rút gọn và trước đó gắn nhầm executor; bản ảnh chụp lại đã sửa nhãn.
- Inspector có thể hiện write chưa acknowledge dù verifier/reviewer đã chấp nhận theo acceptance criteria; cần thống nhất cách giải thích trạng thái này.
- Direct mới smoke composer/model picker/Settings; chưa chứng minh Direct dùng cùng cấu hình NIM với dispatcher.
- Native Desktop, mọi empty state khác, và mọi trạng thái Settings chưa được kiểm tra toàn diện.

**Không tuyên bố UI DONE, P2 DONE hoặc sản phẩm production-ready.** Source được giữ trong working tree; không push và không reset công việc kế thừa.

## Kiểm tra

- Build: xem `build.txt` (10 gates; gồm artifact build và aggregate checks).
- UI unit: `ui-unit-tests.txt` — 73/73 PASS.
- Bridge suite: `bridge-tests.txt` — 205/205 PASS.
- Web command plane + Direct: `web-e2e.txt` — 9/9 PASS trên source cuối sau build.
- Export JSDoc và client locale checks PASS; bốn cặp tài liệu đã kiểm tra pairing.
- Một bài packed license bị lỗi khi gọi Vitest trực tiếp thiếu npm_execpath; chạy lại đúng qua pnpm PASS 1/1, không sửa code để bỏ kiểm tra.
- Reviewer độc lập chỉ đọc, không có owner code thứ hai. Finding usage UNKNOWN đã sửa và có regression test.

## Ảnh toàn ứng dụng

Mỗi ảnh 1680×1000; không crop panel/sidebar. Mở `index.html` để xem gallery Dark/Light cho Work, Board, Direct, Graph, Replay, Agents, Apps và Before/After. Before được chụp trước khi sửa source ở phiên này; không dựng lại ảnh cũ.
