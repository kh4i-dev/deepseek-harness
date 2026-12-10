# AXIOREN — Legacy Lealia-HUB audit: đối chiếu năng lực và port có chọn lọc

Ngày: 16/11/2026. Phạm vi: **read-only** đối chiếu `E:\Tools\Lealia-HUB\hub\src` (221 file JS, ~2,25 MB, không tính vendor) với backend AXIOREN hiện tại (commit `833212af`). Không sửa, không xoá, không di chuyển anything ở Lealia-HUB (nguyên tắc §1.1 Migration doc). Không chạy code legacy.

## 1. Inventory năng lực legacy (theo nhóm thư mục)

| Nhóm | Quy mô | Nội dung chính |
|---|---|---|
| `acp/` | 4 file, ~110 KB | ACP server (76 KB), bridge, client, stdio — giao thức agent-agent |
| `app-serve/` | 8 file, ~164 KB | Adapter phục vụ desktop app (95 KB), pty, websocket, catalog |
| `application/decision/` | 7 file, ~126 KB | router (16 KB), llm-planner, reviewer (27 KB), doers, synthesizer, contextBuilder, modelRoute |
| `application/` | ~95 file | orchestrator, automations (19 KB), budget, permission-requests, policy, verify, memory, knowledge-graph, eval-harness, computer-use, agents/subagent, MCP tools/config, devices, notifications, plugins, roles, snapshots, vcs… |
| `tools/` | 27 file | edit, glob, grep, read, write, shell, terminal, ocr, web-search, skill… |
| `cli/` | 63 file | Daemon CLI: agent, board, bridge, decide, device, diff, doctor, eval, events… |
| `llm/` | 9 file | openai-compatible, retry, sse, models, ollama, faux, systemone |
| `loop/`, `domain/`, `contracts/`, `backends/`, `skills/` | 18 file | Vòng lặp, domain model, hợp đồng event, backend sources, skills |

## 2. Backend AXIOREN hiện tại — những gì ĐÃ có một nguồn

| Năng lực | Owner mới | Bằng chứng |
|---|---|---|
| Goal admission → dispatch → verify → verdict | `jev-hub-bridge/src/engine.js` | 190/190 tests; runtime acceptance hai executor |
| Event journal + single writer | `store.js` (JSONL + SQLite writer lock) | journal tests; restart giữ nguyên byte |
| Command plane (lease/fence/handoff/requestId) | `src/command-plane/` (moved 16/11) | host-runtime + command-http acceptance |
| Declared-write policy + workspace inventory | `policy.js`, `workspace-inventory.js` | P1-03/P1-04 closed, negative probes |
| Deterministic reviewer + bounded repair | `reviewer.js`, `engine.js` | review-repair tests |
| NIM helper | `nim-client.js` | matrix đã lưu (123 records) |
| UI quan sát + command | panel.html (MC, read-only), lib/client.js (bridge, Goal Center + command) | GUI acceptance Light/Dark hôm nay |

## 3. Quyết định port TỪNG nhóm (chọn lọc — đúng chỉ thị owner)

**Port CÓ ĐIỀU KIỆN (đề xuất, theo thứ tự):**

1. **`llm/` — provider layer chung** (openai-compatible + retry + sse, ~tổng 40 KB không tính faux/ollama).
   - Lý do: `nim-client.js` hiện là helper đơn cho NIM; dispatcher/reviewer-LLM cần provider đúng nghĩa (streaming, retry, catalog) và legacy đã chạy thực.
   - Điều kiện: chỉ port sau khi dispatcher được nối vào application path (hiện `dispatcher.js` vẫn là thư viện chưa import vào host — audit độc lập 15/11 mục D); parity test một call qua hai đường; vẫn tôn trọng free-quota-only.
2. **`application/decision/llm-planner` — pattern phân rã parts** (không port nguyên file).
   - Lý do: hiện caller tự đưa `parts[]`; G4 cần planner tự phân rã. Legacy có implementation chạy thật.
   - Điều kiện: sau provider layer; planner chỉ ĐỀ XUẤT parts — admission + routing vẫn qua contract R1/R2 hiện có (không zweiten router).
3. **`acp/` bridge pattern** — chỉ khi G4 yêu cầu agent-agent; hiện `dispatcher/adapters.js` ACP = `NOT_IMPLEMENTED`, giữ nguyên cho đến khi có acceptance riêng.

**KHÔNG port (trùng owner / cấm theo migration doc):**

| Nhóm legacy | Lý do không port |
|---|---|
| `store.js`/`db.js` (SQLite event store) | Cấm research §1.b; AXIOREN journal JSONL + writer lock là MỘT nguồn đã nghiệm thu restart/fail-closed |
| `application/automations.js` + `notification-worker.js` | Owner cấm tạo scheduler trùng lặp; quyết định owner schedule chỉ ở G4 |
| `application/policy.js` + `permission-requests.js` | AXIOREN `policy.js` + command-plane authorize là permission owner duy nhất — hai owner = tranh quyền |
| `tools/*` | DSH baseline giữ nguyên (K1–K10); port = trùng lặp cả nhóm K |
| `decision/reviewer.js` (27 KB) | AXIOREN reviewer (deterministic + inventory) đã đóng P1-04 fail-closed; port thêm = đường review thứ hai |
| `app-serve/` | Desktop production — ngoài phạm vi prototype, cấm đụng production |
| `memory/`, `knowledge-graph` | Chưa có yêu cầu nghiệm thu; giữ planned |

**Nguyên tắc khi port (bắt buộc mỗi lần):** một nhóm/lần → parity test cùng input/cùng verdict qua hai đường → rollback path giữ đường cũ → owner duyệt trước khi thu hẹp đường legacy. Không big-bang.

## 4. Kết luận

- Legacy Lealia-HUB giữ nguyên làm reference; không đụng.
- Hai nhóm đáng port nhất cho lộ trình hiện tại: **llm provider layer** (điều kiện: dispatcher vào app path) và **llm-planner pattern** (điều kiện: G4). Cả hai đều KHÔNG chặn milestone hiện tại.
- Không nhóm nào trong "KHÔNG port" được phép tạo owner thứ hai cho scheduler/event store/permission — đúng chữ chỉ thị owner.

*Nguồn: đếm file trực tiếp từ `E:\Tools\Lealia-HUB\hub\src` (16/11/2026); trạng thái AXIOREN từ tests + commits trong checkout này.*
