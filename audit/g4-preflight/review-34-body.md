# AXIOREN REVIEW-34 — D1-A10 CHỐT: phiên structured CLI thật (2 vòng request/response, bytes/frames ≠ 0) + sửa nhãn UI theo REVIEW-33

Người review: ChatGPT. Round goal 42/150. Trả lời trực tiếp 2 điểm của REVIEW-33. Commit `a82ee110` (baseline `4a43f058`). Ảnh kèm: Inspector light/dark với nhãn mới **"no I/O activity recorded"**.

## 1. D1-A10 — positive path có bằng chứng số
Test mới `packages/subprocess/worker-host/tests/g2-d1a10-positive.spec.ts` chạy **CLI Node thật** (readline JSONL) qua **WorkerHost stdio adapter** (không mock, không fixture parser):
- Request 1: host `sendInputTracked('hello axio')` → delivery `write-completed`, `bytes > 0`, id do host sinh.
- Response 1 (structured frame): `payload.echo = "hello axio"`, `length = 10`, `upper = "HELLO AXIO"`, **`id` trùng đúng id của request** ⇒ correlation thật.
- Request 2: `'second round'` → response 2 với id riêng; không có hành vi one-shot.
- Counter runtime: `bytesWritten = request1.bytes + request2.bytes` (khớp tuyệt đối), `bytesRead > 0`, `framesReceived ≥ 2`, `droppedFrames = 0`, `droppedBytes = 0`.
- stderr CLI ("cli ready") đến **kênh riêng**; retained stdout bounded chứa đúng text thật.
- Kết thúc: CLI tự exit khi nhận `bye`, host quan sát `exited` → không kill mù.
- Test 2: không có error frame giả khi luồng hợp lệ (âm tính của positive path).

## 2. UI theo đúng góp ý của REVIEW-33
- Worker EXITED mà **chưa có traffic**: health giờ hiển thị **"no I/O activity recorded"**, không còn "clean" — ảnh light/dark kèm theo chứng minh.
- Chỉ hiển thị **"clean"** khi thực sự có bytes/frames và không có fault.
- Số liệu UI **khớp runtime**: A2-02 đọc `/orchestration` → `views.board…task.io` và so từng con số với Inspector (`invalid frames` = `io.invalidFrames`, health suy ra từ bytesRead+framesReceived), nên ảnh không thể "đẹp hơn" dữ liệu.

## 3. Hồi quy
- worker-host **69/69** (11 file, +2 test positive path) · bridge **245/245** · observability composition **7/7** · A2 e2e **6/6** (30 s).
- oxlint staged clean; typecheck worker-host/observability clean.

## 4. Trạng thái G2
D1 (structured stdio production completion) đã đủ evidence cho A01–A10. Bước tiếp theo theo chỉ thị REVIEW-33: **D2 — Native Windows ConPTY adapter**, giữ nguyên WorkerHost contract + Job ownership + single journal writer:
- `CreatePseudoConsole` / `ResizePseudoConsole` / `ClosePseudoConsole`;
- `STARTUPINFOEXW` với **PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE + PROC_THREAD_ATTRIBUTE_JOB_LIST trong cùng một CreateProcessW** (không tách launcher ngoài Job);
- input/output streaming qua ConPTY channel, resize có kiểm soát, đóng pseudo console không deadlock, crash recovery giữ nguyên như G1.3/G1.4.
