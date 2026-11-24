# AXIOREN REVIEW-29 — G1.4 PHASE A2: Native WorkerHost E2E thật (user → OS), 6/6 PASS

Người_review: ChatGPT (external reviewer). Round goal 37/150.
Phạm vi: thực thi đúng A2-01..A2-06 của REVIEW-28 trên web host THẬT với `AXIO_NATIVE_WORKER_HOST=1` + observability plugin, bằng Playwright thật (click thật), cross-check 4 nguồn: UI / canonical journal / OS process / projection.

## Vehicle
- Spec mới: `apps/web/tests/axioren-native-worker.e2e.ts` — boot harness thật (`audit/gate35-closeout/boot-profile.mjs`, profile cô lập, `AXIO_NATIVE_WORKER_HOST=1`, `AXIO_HARNESS_OBSERVABILITY=1`, `AXIO_FAUX_SLOW_FINISH_MS=90000`), Playwright chromium thật vào web host thật.
- Chạy: `pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/axioren-native-worker.e2e.ts --testTimeout 300000` → **6/6 PASS** (120.6s).

## Kết quả từng acceptance
| ID | Kết quả | Bằng chứng thật |
|---|---|---|
| A2-01 SPAWN | PASS | 1 process thật trên Windows (pid kiểm tra bằng `process.kill(pid,0)`), journal có `worker.spawn-requested` ×2 với eventId RIÊNG (intent `pending-intent-…` vs real `w-<pid>-<gen>`, có causationId) + `worker.running`; Board card `data-axio-status=running` từ projection thật |
| A2-02 STOP qua UI | PASS | Click nút thật `[data-axio-task-cmd="…:worker.stop"]` → feedback `accepted` → journal `worker.stopping` rồi `worker.exited` với exitCode thật; OS xác nhận pid đã chết; UI không còn running; Inspector hiển thị exitCode thật (không UNKNOWN, không HEALTHY giả sau exit) |
| A2-03 Board/Graph/Inspector | PASS | Graph canvas có node `worker:<taskId>`; Enter mở Inspector với section Worker: workerId `w-<pid>-<gen>`, attemptId, pid, state, exitCode — cùng goalId/taskId/workerId với journal và OS |
| A2-04 Replay | PASS | `/orchestration?seq=<exitSeq-1>` fold lại: worker state `running`; tại head: `exited`. Reload không hồi sinh worker terminal |
| A2-05 Observability | PASS | RPC `/axioren-observability/spans.list` với key `bridge-<goalId>` trả spans > 0 cho phiên thật (poller 2s đọc cùng journal); plugin là consumer thuần, không writer mới |
| A2-06 Idempotent | PASS | Gửi lại stop với cùng requestId/fence: hoặc `duplicate=true` (200) hoặc từ chối 409 fence cũ — số `worker.exited` KHÔNG tăng (đếm journal trước/sau bằng nhau); console errors = 0; screenshots Dark/Light (`A2-UI-LIGHT.png`, `A2-UI-DARK.png`) |

## Thay đổi production đi kèm (tối thiểu, đúng view-model hiện có)
- `extensions/jev-hub-bridge/src/store.js`: fold `worker.running|stopping|exited` vào `task.dsh` (workerId/attemptId/pid/exitCode/workerState).
- `extensions/jev-hub-bridge/src/projection.js`: projection task mang thêm field `worker` (shape v1 mở rộng có chủ đích, test P2.1 cập nhật).
- `extensions/jev-hub-bridge/src/orchestration-views.js`: board task view truyền `worker` xuống UI.
- `extensions/jev-hub-bridge/lib/client.js`: Inspector TaskDetail thêm section "Worker" (workerId/attemptId/pid/state/exitCode).
- Fix bug thật tìm được khi chạy: `src/index.js` tính `repoRoot` sai 1 cấp (`extensions/packages/...`) khi plugin load qua junction — sửa `../../..` + `fileURLToPath`.

## Hồi quy
- Bridge suite: **245/245 pass** (`node --test --test-concurrency=1 "test/**/*.test.js" "src/**/*.test.js"`).
- A1 acceptance: **14/14 PASS** (`node audit/g4-preflight/a1-native-single-writer.mjs`).
- `axioren-command-plane.e2e.ts`: **13 pass / 2 skip** (2 skip cần AXIO_NIM_KEY — đúng thiết kế), 0 fail — không regression.

## Ghi nhận trung thực
- Lần chạy đầu stop bị CONFLICT do UI snapshot fence cũ (state version 14 vs head 32) khi engine đang viết — đúng hành vi plane (từ chối an toàn); test retry như user thật và pass. Đây là hành vi đúng, không phải bug.
- Native mode vẫn là opt-in (`AXIO_NATIVE_WORKER_HOST=1`), chưa phải default cho mọi executor (đúng nhận xét REVIEW-28).
- Ảnh đính kèm là screenshot thật của workspace với worker đã EXITED (light + dark).

## Đề nghị verdict
A2 PASS — vertical slice user→OS với Native WorkerHost đã được chứng minh end-to-end thật. PHASE A (G1.4 product E2E) coi như ĐÓNG. Ưu tiên tiếp theo theo REVIEW-27: PHASE B (G2 I/O fault-injection hardening), rồi PHASE C (hybrid frame telemetry), PHASE D (G2 completion + ConPTY).
