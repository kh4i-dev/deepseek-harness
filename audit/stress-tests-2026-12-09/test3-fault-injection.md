# Test 3 — Fault Injection: llm-retry → llm-failover (live model, không replay)

Ngày: 2026-12-09 · Model thật: GLM 5.3 Flash qua NVIDIA NIM (`NENE_KEY_NVIDIA`)
Phương pháp: reverse proxy cục bộ (`fault-proxy.mjs`) trả **503 synthetic** cho mọi request model GLM, passthrough thật cho model khác. Không replay, không mock adapter — request thật tới `integrate.api.nvidia.com` cho model dự phòng.

## Thiết lập

- Headless: `node apps/cli/lib/bin.js --profile headless --patch fault-nim.patch.yml [--patch fault-nim-pathfailover.patch.yml] -- --json "<task>"`
- Patch NIM: baseURL `http://127.0.0.1:4599/v1` (proxy), 3 model NIM thật
- Proxy log từng request: `{event, n, model, status, reason}`

## Bằng chứng

### Pha 1 — llm-retry sống trên live model (run t3, KHÔNG failover mounted-active)

Proxy log (`t3-proxy.log`):
```json
{"event":"listening","port":4599,"failFirst":2}
{"event":"inject-503","n":1,"path":"/v1/chat/completions"}
{"event":"inject-503","n":2,"path":"/v1/chat/completions"}
{"event":"proxy","n":3,"status":200,"path":"/v1/chat/completions"}
```
- Request 1, 2 → 503. Request 3 → passthrough NIM thật → 200 → model trả `PONG`, exit 0.
- **Kết luận: llm-retry retry trên 503 thật và khôi phục thành công không mất tool call.** `[PASS]`

### Pha 2 — budget retry: GLM chết hẳn (run t3e-A, failover mounted)

Proxy log (`t3-proxy2.log`, n=22..28): **7 request GLM → toàn 503** (1 initial + 6 retries), sau đó:
```json
{"type":"status","phase":"turn_end","turn":1,"reason":{"kind":"error","error":{"message":"503: ...code\":\"overloaded\"}","code":"SERVER"}}}
{"type":"final","sessionId":"session-bd842717-5dd7-4d53-af66-21ec7d6ad69f","reason":{"kind":"error"},"text":""}
```
- Retry budget = 6 retries rồi give up (consistent 7 request/run trên 4 run độc lập).
- **Kết luận: budget retry hoạt động, give-up fail loud.** `[PASS]`

### Pha 3 — failover KHÔNG cứu turn hiện tại, KHÔNG sống qua resume

- Run t3e-A (GLM 503 vĩnh viễn): step 1 fail → turn end error. **Không có request nào tới model khác** (proxy chỉ thấy model GLM) → `agent.model.select()` của failover chỉ hiệu lực cho step kế — nhưng turn đã kết thúc. `[FAIL]`
- Run t3e-B (resume `--session-id session-bd842717…`): turn 2 tiếp tục đi **GLM** (proxy n=29..34 toàn 503) → selection failover **không persist qua session resume**.
- Bằng chứng projection: `dsh-home-t3e/storages/session_projcache/sessions/session-bd842717….json`:
  ```json
  "modelSelection": {"ver":3,"seq":58,"val":{"lastUsed":{"provider":"nvidia-nim","model":"z-ai/glm-5.3-flash"},"pending":null}}
  ```
  `pending: null` sau khi failover đã select → `agent.model.select()` không ghi durable projection. `[FAIL]`

## Lưu ý môi trường (đáng ghi vào HANDOFF)

- Profile headless template thiếu node_modules link cho package mới `@deepseek-ai/dsh-llm-failover` → `did not activate: ModuleNotFoundError` khi chạy profile sạch (base patch mount bare name). Trên profile jev/web đã link sẵn hoạt động bình thường (bundle test 14/14 dùng testkit). Đây là một hiện tượng của plugin mới + profile cache, không phải lỗi plugin logic.

## Kết luận Test 3

| Hành vi | Kết quả |
|---|---|
| llm-retry: 503 → retry → khôi phục | **PASS** (live, 200 thật từ NIM) |
| llm-retry: budget 6 retries → give up loud | **PASS** |
| llm-failover: chọn model dự phòng trong-process | PASS ở unit (14/14); **không chứng minh được trên live 1-turn** |
| llm-failover: cứu turn hiện tại | **FAIL** — select chỉ hiệu lực step kế, turn đã chết |
| llm-failover: selection bền qua crash/resume | **FAIL** — `pending: null`, resume quay lại GLM |

**Tổng: [PASS 2/5 hành vi, FAIL 2/5, không xác định 1/5]** — khớp dự đoán rủi ro "waterfall seam đúng chỗ nhưng vùng giao nhau chưa hoàn thiện": failover cần cơ chế select-at-turn-recovery hoặc durable selection để hữu dụng khi primary chết từ đầu phiên.
