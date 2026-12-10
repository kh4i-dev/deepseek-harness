# P2 — Provider-neutral: chạy không cần tài khoản DeepSeek (bằng chứng)

Ngày: 2026-12-08 · Công cụ: MCP ToolOrbit (`playwright` server, allowlist openCode) · Không dùng Playwright CLI trực tiếp.

> Ghi chú công cụ: MCP `browse` (extension Brave) **chặn địa chỉ loopback** — tab trả body `forbidden`, HTTP 403, cho cả `127.0.0.1` lẫn `localhost`. Với app local phải dùng backend `playwright` qua ToolOrbit hub.

## Cách chạy

```
node scripts/start-axioren.mjs --mode direct --port 3081
```

Launcher in ra: `{"event":"axioren.launch","mode":"direct","webPort":3081,"nimKeyConfigured":true,...}` → app ở `http://127.0.0.1:3081/?token=<token>`.

## Bằng chứng 1 — không có chặn đăng nhập DeepSeek

`browser_evaluate` trên trang sau khi boot:

- `document.title` = `Axioren`
- Sidebar: `A / Axioren / New Session / Automation tasks / Extensions / More / Workspaces / Settings`
- Không có modal đăng nhập/DeepSeek; chỉ có "Preview Notice" (một modal thông báo, đóng bằng nút `Continue`).

## Bằng chứng 2 — model picker chỉ có provider NVIDIA NIM

Mở nút `Select model` → panel:

```
NVIDIA NIM
Nemotron 3.5 Lightning (30B)
GLM 5.3 Flash
MiniMax M3.1 Flash
Mistral Large 4 (1T)
Qwen 3 Coder (480B)
```

Không có provider DeepSeek account nào trong danh sách; không có bước đăng nhập nào chen giữa.

## Bằng chứng 3 — Direct chat trả lời thật qua NIM

- Chọn model `GLM 5.3 Flash`, gõ `Tra loi bang 1 cau: ban la gi?`, bấm `Send message`.
- Transcript sau khi gửi:

```
Tra loi bang 1 cau: ban la gi?
01:59
Completed
Completed in 3s

Tôi là một trợ lý lập trình AI, chạy trên mô hình GLM của Z.ai trong hệ thống DeepSeek Harness.

Usage 10.3K tok
01:59
...
GLM 5.3 Flash
1 turns 1 steps·99 tok/s
10.3K tok·Cache hit 0%
```

→ Run hoàn tất 3s, có usage thật (10.3K token), 1 turn / 1 step, 99 tok/s. Không cần tài khoản DeepSeek.

## Việc còn lại (P1 residual) — lộ danh tính qua prompt

Câu trả lời của model tự nhắc "trong hệ thống DeepSeek Harness": đó là **prompt hệ thống model-visible** (`You are an AI agent powered by DeepSeek Harness.` trong `packages/core/system-prompt/src/index.ts`), không phải copy UI. Đổi prompt này đụng snapshot model-visible (`snapshots/**/system-prompt.expected.md`), nên làm cùng đợt re-record snapshot (P6) thay vì sửa lẻ.
