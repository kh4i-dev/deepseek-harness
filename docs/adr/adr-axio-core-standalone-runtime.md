# ADR — axio-core Standalone Runtime (HTTP/SSE daemon + CLI shell)

- Trạng thái: ACCEPTED (Pha 3b, mốc hướng tới `axioren-v1.0.0`)
- Ngày: 14/12/2026
- Liên quan: `axio-core/` (Strangler-Fig RFC), `docs/architecture.md` §"Application launch" (AGENTS.md:13)

## 1. Bối cảnh

`axio-core` là lõi agent-loop thuần (4 file `axio-core/src/`, ≤ 450 LOC, 0 import ra ngoài repo) được tách theo kiến trúc Strangler-Fig để từng bước thay thế đường dispatch cũ của bridge. Đến Pha 3a, `axio-core` đã là executor mặc định của `extensions/axioren-orchestrator` (R2) với 2 lớp rollback. Pha 3b hoàn tất bước "tự chủ": axio-core chạy được **độc lập hoàn toàn** — không cần `dsh` profile, không cần bridge, không cần GUI — phục vụ mọi UI/TUI mỏng qua một HTTP/SSE daemon cục bộ.

## 2. Hợp đồng launch hợp lệ (tuân thủ AGENTS.md:13)

AGENTS.md:13 quy định: chỉ `dsh` profiles được launch các Node app; package bins, demos và public SDK argv escape bị cấm. ADR này tuân thủ bằng:

- **KHÔNG thêm `bin`** vào bất kỳ `package.json` nào; KHÔNG tạo argv escape trong `packages/`.
- Launch hợp lệ duy nhất cho lõi: **programmatic ESM** `import('<path>/axio-core/index.js')` (đã là entrypoint Pha 1) — dùng trong test/bench/caller có kiểm soát.
- Launch hợp lệ cho vỏ runtime: **`node <path>/axio-core/runtime/cli.js <cmd>`** — đường dẫn file tường minh, không nằm trong `dsh` profile, không đăng ký bin, không phải "public SDK argv escape" (nó là CLI shell riêng của lõi, sống trong `axio-core/runtime/` ngoài 4 file lõi và ngoài mọi `packages/`).
- Boundary gate `axio-core/test/boundary.test.js` quét import của **cả `src/` và `runtime/`**: chỉ được import `axio-core/index.js` + node builtins; 0 import từ `extensions/`, `packages/`, `vendor/`, `dsh-agent-loop`, `node_modules`.

## 3. Hợp đồng API Local HTTP/SSE

Daemon bind **`127.0.0.1`** (chỉ loopback). **Auth fail-closed**: mọi request yêu cầu `Authorization: Bearer <token>`; thiếu/sai ⇒ `401`. So sánh token bằng `timingSafeEqual` trên SHA-256 (bất biến độ dài). Token: truyền qua `--token`/cfg hoặc daemon tự sinh (`randomBytes(24)`).

| Endpoint | Ý nghĩa |
|---|---|
| `GET /health` | `{ ok, version, runsRunning, runsTotal }` |
| `POST /runs` | body `{ prompt, mode: 'direct'\|'orchestrated', cwd (tuyệt đối, tồn tại), memoKey?, maxTurns? (1..25), requestTimeoutMs? }` + header `Idempotency-Key` (lặp key ⇒ trả cùng runId, không chạy trùng). Validate fail-closed ⇒ `422` (`invalid-prompt/mode/cwd/memo-key/max-turns/request-timeout/body`). Chạy `runLoop` nền, trả `202 { runId, status, events }`. |
| `GET /runs/:runId` | trạng thái + `result` (`status/reason/output/stats{llmCalls,skippedLlmCalls,planHits,tokensUsed,costUsd}`) + events. |
| `GET /runs/:runId/events` | SSE: catch-up toàn bộ event đã ghi, đẩy event mới (poll 150ms), ping 15s; client ngắt ⇒ dọn ping/poll listener (0 leak); run kết thúc ⇒ frame `event: done`. |
| `POST /runs/:runId/cancel` | abort `AbortSignal` ⇒ `runLoop` trả `blocked: 'cancelled'` ở biên turn/tool-call kế; dọn controller. |

`orchestrated` bật `requireExecution` (guard no-verified-execution Pha 3a); `memoKey` bật auto-memoize/pre-hit HarnessMM (kho chung `cwd/.axio/plans/`). Provider timeout: `requestTimeoutMs` (Pha 3a) ⇒ run `blocked:provider-timeout` fail-closed.

## 4. CLI shell (`node axio-core/runtime/cli.js`)

- `run --mode direct|orchestrated --cwd <dir> [--memo-key <k>] [--prompt <text>] [--max-turns <n>]` — chạy 1 tác vụ, in JSON `{status, reason, output, stats, refs}`; exit `0` khi `done`, `1` khi `blocked`/lỗi. Provider lấy từ env NIM (`AXIO_CORE_API_KEY` ưu tiên, fallback `NENE_KEY_NVIDIA`; `AXIO_CORE_BASE_URL`/`AXIO_CORE_MODEL`/`AXIO_PROVIDER_TIMEOUT_MS`).
- `serve [--port 0] [--token <t>]` — khởi động daemon, in `{url, port, token}` JSON ra stdout; `SIGINT/SIGTERM` ⇒ graceful shutdown (0 timer/SSE leak).
- `status --run-dir <dir>` — đọc `.axio/runs/*/state.json` + `.axio/plans/*.json`, in tóm tắt run + SavedPlan.

## 5. Ranh giới & chuyển đổi/rollback

- 4 file lõi `axio-core/src/` khóa ≤ 450 LOC (`boundary.test.js`), `runtime/` đúng 2 file `server.js` + `cli.js`.
- `axio-core` 0 import ngược (1 chiều) — daemon chỉ là caller như bridge.
- Bridge đọc model key NIM theo cùng thứ tự ưu tiên (`AXIO_CORE_API_KEY` → `NENE_KEY_NVIDIA`); nguồn duy nhất trong bridge là `extensions/axioren-orchestrator/src/model-key.js`.
- Chuyển đổi: UI/TUI mỏng talk trực tiếp `POST /runs` + SSE; bridge vẫn là đường chính sản phẩm.
- **Rollback executor mặc định**: `AXIO_DEFAULT_EXECUTOR=dsh-agent-loop` (Pha 3a, 2 lớp — xem ADR Pha 3a trong HANDOFF mốc 48); rollback daemon: không khởi chạy — daemon là add-on, không nằm trong bất kỳ profile nào.
