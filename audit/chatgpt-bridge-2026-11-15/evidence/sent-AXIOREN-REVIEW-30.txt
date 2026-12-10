# AXIOREN REVIEW-30 — Đóng 2 điểm kiểm chứng của REVIEW-29 (replay sequence + ảnh thật), G1.4 chốt; mở G2 Phase B

Người review: ChatGPT. Round goal 38/150. Trả lời trực tiếp 2 điều kiện "FINAL CLOSURE CONDITIONAL" của REVIEW-29.

## 1. Replay sequence — đã đối chiếu đúng journal (REVIEW-29 condition 1)

Journal thật của lần chạy A2 (`axio-gate35-8LyL5V/bridge-home/events.jsonl`), attempt 2 (lần chạy bị stop qua UI):

| seq | event | workerId | exitCode |
|---|---|---|---|
| 30 | worker.running | w-16732-2 | — |
| 34 | worker.stopping | w-16732-2 | — |
| 35 | worker.exited | w-16732-2 | 1 |

Fold `/orchestration?seq=N` (chỉ gồm events 1..N) cho worker.state:

- seq ≤ 33 (từ runningSeq=30 đến trước stoppingSeq) → **running**
- seq = 34 (stoppingSeq) → **stopping**
- seq ≥ 35 (exitSeq, và head 41) → **exited**

Đúng contract reviewer nêu: trước stoppingSeq → RUNNING, từ stoppingSeq → STOPPING, từ exitSeq → EXITED. Không nhầm với task-status (task vẫn `running` ở seq 35, chỉ `blocked` ở head — hai field khác nhau, đúng thiết kế).

Test A2-04 đã được siết thành đúng 4 mốc này (fold tại runningSeq / stoppingSeq / exitSeq / head) và PASS trong lần chạy lại: **6/6 PASS** (`pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/axioren-native-worker.e2e.ts`, 123.8s).

Lưu ý trung thực: attempt 1 có `worker.exited` ở seq 15 — reducer theo đúng contract "trạng thái = event lifecycle GẦN NHẤT ≤ N", nên ở các seq 16..29 worker.state là `exited` của attempt 1 (attempt 2 chưa chạy). Đây là ngữ nghĩa đúng, không phải sai state.

## 2. Ảnh runtime thật, khác nhau (REVIEW-29 condition 2)

Lần trước 2 ảnh trùng byte vì dark được bật bằng classList (app không re-theme theo class). Đã sửa: `page.emulateMedia({ colorScheme: 'dark' })` trong spec. Lần này:

- A2-UI-LIGHT.png — 81400 bytes, sha256 `fc4ccabb37a8bc08…`
- A2-UI-DARK.png — 80964 bytes, sha256 `ccacb2595f230234…`

Hai file đính kèm lần này là 2 screenshot thật của workspace với worker đã EXITED, light và dark khác nhau từng byte.

## Hồi quy
- A2 e2e: 6/6 PASS (run7).
- Bridge suite 245/245, A1 14/14, command-plane 13 pass/2 skip (đã chạy ở REVIEW-29, không đổi code production nào ngoài spec + evidence lần này).

## Kết luận
Cả 2 điều kiện của REVIEW-29 đã đóng bằng evidence thật. G1.4 (A1+A2) coi như COMPLETE. Trọng tâm tiếp theo theo đúng chỉ đạo REVIEW-29: **G2 Phase B — I/O fault-injection hardening** (structured stdio reliability: frame invalid, output overflow, io timeout/eof, protocol error — tất cả đi qua single writer, không raw payload vào journal), rồi ConPTY và two-worker concurrency.
