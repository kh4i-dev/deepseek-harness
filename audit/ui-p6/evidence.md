# R1 runtime E2E — danh tính trên UI chạy thật (audit/ui-p6)

Ngày: 2026-12-09 · Cổng: `node scripts/start-axioren.mjs --mode direct --port 3081`
Tool: ToolOrbit `playwright` backend (browser headless) — không dùng MCP `browse` (chặn loopback).

## Chạy

1. Launcher in: `{"event":"axioren.launch","mode":"direct","webPort":3081,...,"nimKeyConfigured":true}`
   → app tại `http://127.0.0.1:3081/?token=...`.
2. `browser_navigate` → tiêu đề trang: **`Axioren`** (URL `http://127.0.0.1:3081/`).
3. Gõ vào composer: `Tra loi bang 1 cau: ban la gi?` → bấm `Send message`.
4. Chờ tới `Completed` (3s, 10.3K tok, 108 tok/s).

## Assert danh tính trên transcript (evaluate trên DOM)

```json
{ "hasDeepSeekHarness": false, "hasDshWord": false }
```

Câu trả lời của model (nguyên văn):

> Tôi là một agent lập trình AI chạy trên nền tảng Axioren, được vận hành bởi mô hình GLM của Z.ai,
> sẵn sàng giúp bạn viết code, xử lý tệp và tự động hóa công việc.

Không còn "DeepSeek Harness" trong hệ thống prompt (R1a) nên model tự nhận diện bằng Axioren.

## Ảnh (light/dark, hash khác nhau)

- `audit/ui-p6/p6-light.png` — SHA256 `484CC0DE27ED5475…` (14,654 bytes)
- `audit/ui-p6/p6-dark.png`  — SHA256 `F972C5277AF92AE6…` (14,990 bytes)

Dark bật qua UI Settings (theme `Dark` → `body[data-ds-dark-theme]`, nền `rgb(21, 21, 23)`);
light bật lại bằng UI (theme `Light`). Hai ảnh hash khác nhau → state đã đổi thật.
