# jev-hub-bridge — AXIOREN GATE 1 vertical slice (out-of-tree cordis plugin)

> Plugin THỬ NGHIỆM cô lập cho GATE 1 của AXIOREN (JEV-R-003 Q1/Q2/Q3): **1 goal →
> 2 task độc lập qua CÙNG task/routing contract** — Task A qua Hub orchestrator thật
> (service ngoài), Task B qua DSH agent-loop thật. **KHÔNG sửa 1 dòng core DSH** —
> rollback = gỡ row patch khỏi profile.
>
> Ngôn ngữ tài liệu: tiếng Việt; mã/định danh: tiếng Anh (AGENTS §8 của Lealia-HUB,
> áp dụng tương đương cho repo AXIOREN).

---

## 1. Quyết định kiến trúc Q1 — PROJECTION RIÊNG (KHÔNG ghi `axio/hub-task.*` vào session log DSH)

**Quyết định: dùng projection riêng** (`<AXIO_HOME>/events.jsonl` + `state.json`,
append-only, eventSeq đơn điệu tăng) — **KHÔNG** phát event `axio/hub-task.*` vào
session log DSH.

**Lý do (đọc mã, chưa chứng minh runtime an toàn cho replay):**

1. JEV-R-003 Q1 đặt điều kiện: *"Không ghi trực tiếp jev/hub-task.* vào session log
   DSH nếu chưa chứng minh extension API hỗ trợ an toàn và không ảnh hưởng replay."*
   Việc chứng minh đòi hỏi một vòng nghiệm thu riêng (emit từ host plugin vào session
   log đang chạy → reload → kiểm replay không vỡ) — ngoài ngân sách slice này.
2. Research doc (JEV_NEXT_DSH_BASE_FORK_RESEARCH_2026-11-15 §4.a) đã cảnh báo rủi ro
   số 1 của đường ghi session log: *shape event Hub ≠ từ vựng session DSH — mọi event
   ngoài catalog phải `ignorable`; nếu DSH release đổi cơ chế catalog thì projection
   vỡ (release treadmill)*. Projection riêng không dính rủi ro này.
3. Năm cấm dual-owner (CAPABILITY_CONTRACTS §5.5): *"event vào session log mang marker
   ignorable; không ghi ngược; sự thật nghiệp vụ run = evidence store, luôn"* —
   projection riêng thỏa ranh giới này một cách chắc chắn nhất: nguồn sự thật của
   bridge tách bạch hoàn toàn khỏi session log.
4. OQ-2 (tên namespace `jev/hub-task.*` → `axio/hub-task.*`): các event type của
   projection dùng prefix **`axio.*`** (`axio.goal.accepted`, `axio.route.decided`,
   `axio.task.*`, `axio.verdict.issued`) — chốt theo đề xuất `axio/` cho AXIOREN.

**Hệ quả trung thực**: UI slot panel đọc projection qua HTTP riêng của bridge (không
phải qua session log); DSH session không chứa dữ liệu run — đúng ranh giới "phiên
sở hữu DSH, run sở hữu control plane" (CAPABILITY_CONTRACTS §6.1-2).

## 2. Kiến trúc

```
Driver/UI (caller)
   │ POST /goal {text, parts[]}          GET /projection · GET /events?since
   ▼
jev-hub-bridge (host plugin trong process `dsh --profile jev`)
   ├─ contract.js   — MOT NGUON: envelope task + routing 8 tiêu chí (rules có thứ
   │                  tự, deterministic) + state machine + idempotency key + verdict
   ├─ engine.js     — dispatch (A/B) + reconcile-on-boot + verify + goal verdict
   ├─ hub-executor  — Task A: POST /v1/orchestrator/run (idempotencyKey) → poll
   │                  admission/status → ĐỌC verdict Hub (không chấm lại)
   ├─ dsh-executor  — Task B: spawn `node apps/cli/lib/bin.js --profile headless
   │                  --patch <faux-nim> ... "<prompt>"` (agent-loop DSH thật)
   ├─ store.js      — projection JSONL + state.json atomic + side-effect inspect
   ├─ net-http.js   — mini HTTP/1.1 trên node:net (lý do: §3 dưới)
   └─ faux-llm.js   — adapter "faux-nim" (StreamChunk protocol, 0 model thật)
UI slot (client bundle `lib/client.js`, factory format thuần)
   └─ slot `sidebar.footer.action` — poll /projection 2s, hiển thị trạng thái THẬT
```

**Tách chủ quyền (đúng 5 cấm, CAPABILITY_CONTRACTS §5):**

| Domain | Chủ | Thực hiện trong slice |
| --- | --- | --- |
| Phiên chat/queue/transcript | DSH | không đụng — bridge không ghi session log |
| Run/task/verify/review/budget-run | control plane | Task A toàn bộ thuộc Hub daemon |
| Permission | theo phạm vi tool-call | bridge KHÔNG trả lời permission nào; Task B dùng preset workspace-write + `--approval-policy never` của chính CLI DSH (tool phiên do DSH duyệt) |
| Schedule | tắt một phía | không cấu hình lịch nào |
| Event | evidence store = nguồn sự thật run | projection JSONL của bridge; session log DSH nguyên vẹn |

## 3. Bẫy đã gặp (observed, 15/11) — ghi để lần sau không trả giá lần 2

1. **`http.createServer().listen()` BỊ NOOP trong process DSH web** — callback không
   chạy, socket không bind, không error event; `net.createServer().listen()` bind
   bình thường (probe trong `bridge-home/plugin.log`). Bridge dùng mini-HTTP/1.1
   trên `node:net` (`src/net-http.js`). **Cập nhật GATE 1.5 (15/11): root cause
   KHÔNG TÁI HIỆN được** — probe plugin chạy trong chính profile `jev` (cả built CLI
   lẫn đường source `--import tsx/esm`, Node 24.22.1): `http` là module thật của
   Node, `listen()` bind thành công + `listening` event bắn (2/2 lần boot). Shim
   `FakeServer` nghi vấn duy nhất tìm thấy nằm ở
   `packages/experimental/webworker-runtime` (worker web-preview của BROWSER — nơi
   cả `node:net` cũng bị mock, mâu thuẫn với việc net bind được ở slice1 ⇒ plugin
   KHÔNG chạy ở đó). Kết luận: noop 15/11 là bất thường của phiên đó (probe cũ
   không giữ lại mã nguồn, chỉ còn 5 dòng log) — **unknown, có bằng chứng đã tra**
   (đọc `apps/cli` boot + `packages/host/webserver` + `packages/boot/hmr` + loader
   cordis + `webworker-runtime/module-proxies.ts`). Mini-HTTP GIỮ nguyên cho slice
   này (đã đo: 2 request song song 2 connection OK; 1 request/connection; KHÔNG có
   server-side timeout; handler throw ⇒ 500 — `test/net-http.test.js`); chuyển sang
   `node:http` chuẩn là việc của GATE 2 khi transport production.
2. **`ctx.effect(fn)` gọi `fn` NGAY để LẤY disposer** — viết `ctx.effect(() => {
   cleanup })` làm cleanup chạy ngay lúc apply (server vừa listen đã bị close,
   timer vừa đặt bị clearTimeout). Đúng: `ctx.effect(() => () => { cleanup })`
   (observed qua log `plugin.log`: "DISPOSER chạy" ngay sau "đặt setTimeout").
3. **`--patch` là launcher flag** — phải đứng trước app flags (`--json`...);
   đặt sau bị headless chối `unknown option '--patch'`.
4. **`--import tsx/esm` bare chết khi cwd ≠ repo root** (`ERR_MODULE_NOT_FOUND`);
   dùng built CLI `apps/cli/lib/bin.js` (không tsx) cho process con là sạch nhất.
5. **Adapter duck-typing phải có `providerRetryPolicy` + `prepareCall`/`resolveModel`**
   — `LlmRuntime.prepareRoutes`/`prepareCall` gọi trực tiếp (không có default trên
   plain object; chỉ `LlmAdapter` class có default).
6. **Tool `write` của DSH nhận `file_path`** (không phải `path`).
7. **Hub orchestrator cần đủ 3 điều**: mode `proceed` (`hub config set mode proceed`
   — mode `ask` chặn vòng điều phối), project đăng ký bảng điều phối
   (`hub projects add --name ... --root ... --key-env ...`), và description chứa từ
   khóa phức tạp (vd "PHU THUOC") để thoát rule short-circuit — khi đó planner LLM
   mới chạy (mock) và DAG 2 cấp mới giữ được.
8. **Chrome headless trong agent session**: `--headless=new` chết với
   "Multiple targets are not supported"; dùng `--headless` cũ; process phải sống
   qua background job (Start-Process chết cùng pwsh call).

## 4. Runbook (tái hiện nghiệm thu)

```powershell
# 0) Giả định: repo Axioren đã build (pnpm run build), node_modules sẵn.
$root = "C:\Users\My PC\AppData\Local\Temp\lealia-hub-scratch\axioren-slice1"

# 1) Mock provider Hub (faux OpenAI-compatible SSE, 0 model thật):
node "$root\mock\mock.mjs"                      # port 19613, log mock-log.ndjson

# 2) Hub daemon (service NGOÀI, KHÔNG sửa hub/src):
$env:LEALIA_HOME="$root\lealia-home"; $env:HUB_MCP_CONFIG="$root\mcp-empty.json"
$env:AXIO_MOCK_KEY='dummy-key-axio-mock'
cd "$root\work\hub-work"
node E:\Tools\Lealia-HUB\hub\bin\hub.js init
node E:\Tools\Lealia-HUB\hub\bin\hub.js config set providerBaseURLs '{"axio-mock":"http://127.0.0.1:19613"}'
node E:\Tools\Lealia-HUB\hub\bin\hub.js config set providerKeys '{"axio-mock":"dummy-key-axio-mock"}'
node E:\Tools\Lealia-HUB\hub\bin\hub.js config set model 'axio-mock/planner'
node E:\Tools\Lealia-HUB\hub\bin\hub.js config set mode proceed
node E:\Tools\Lealia-HUB\hub\bin\hub.js projects add --name axio-slice1 --root "$root\work\hub-work" --model axio-mock/planner --key-env AXIO_MOCK_KEY
node E:\Tools\Lealia-HUB\hub\bin\hub.js serve --port 19612

# 3) DSH profiles cô lập + cài plugin (link: — sửa code không cần reinstall):
$env:DSH_HOME="$root\dsh-home"; $env:DSH_AGENTS_HOME="$root\agents-home"
$env:DSH_TELEMETRY_DISABLED='1'; Remove-Item Env:ELECTRON_RUN_AS_NODE
cd E:\Workspace\Projects\Axioren
node --import tsx/esm apps/cli/src/bin.ts --profile jev --from-default-profile web
node --import tsx/esm apps/cli/src/bin.ts plugin --profile jev add E:\Workspace\Projects\Axioren\extensions\jev-hub-bridge
node --import tsx/esm apps/cli/src/bin.ts plugin --profile headless add E:\Workspace\Projects\Axioren\extensions\jev-hub-bridge

# 4) Boot web (env AXIO_* cấu hình bridge) — xem src/index.js header cho danh sách env:
node --import tsx/esm apps/cli/src/bin.ts --profile jev --host 127.0.0.1 --port 31612 --no-open

# 5) Nghiệm thu:
node --test test/contract.test.js test/recover.test.js     # 19/19
node <scratch>\slice1-run.mjs http://127.0.0.1:19614 evidence/slice1-run.json
node <scratch>\slice1-crash.mjs http://127.0.0.1:19614     # phase 1 (kill worker)
#   → kill DSH web process (crash bridge giữa chừng) → restart bước 4
node <scratch>\slice1-crash2.mjs http://127.0.0.1:19614 <goalId> <killedPid>
```

## 5. Cái KHÔNG làm / còn ngỏ (trung thực)

- **0 lượt model thật (NIM)**: Task B chạy model `faux-nim` (adapter trong plugin),
  Task A chạy provider `axio-mock` (HTTP mock) — **NIM-chạy-thật = unknown** đúng
  ghi của JEV-R-003 Q2; KHÔNG tuyên bố B PASS với model thật.
- **Permission E2E qua model thật chưa chạy** (kế thừa gap GATE 0); bridge không
  tự duyệt permission nào — Task B dùng preset + approval policy của CLI DSH.
- **Budget Task B = unknown** (headless `--json` không itemize usage phiên —
  ghi `tokensUnknown: true`, không bịa số; budget-run Task A đọc số đo từ Hub).
- **UI panel là PoC styling tối giản** (inline style + StateDot primitives) —
  chưa map đủ hệ token `--dsh-*`; redesign đầy đủ thuộc G5 (ROADMAP).
- **Mini-HTTP của bridge** chỉ phục vụ GET/POST đơn (giới hạn đã đo ở
  `test/net-http.test.js`: 1 request/connection, không chunked, không server-side
  timeout) — GATE 1.5 đã chứng minh `node:http` hoạt động trong boot hiện hành
  (README §3.1); thay transport chuẩn thuộc GATE 2.
- **Rebuild state.json từ events.jsonl** (GATE 1.5 mục 2): state.json BỊ XÓA ⇒
  rebuild tự động từ nguồn canonical (`store.load()` → `foldEvents`); đầy đủ cho
  goal + task tạo TỪ lát hardening trở đi (event `axio.task.planned`); dữ liệu CŨ
  trước hardening chỉ rebuild được goal/verdict (task thiếu event planned — đã đo
  trên events.jsonl thật slice1: 3/3 goal, 0/6 task — đối chiếu Hub event store
  nếu cần). Runtime-only (lease, log paths, instanceId) mất không ảnh hưởng resume.
- **Session-log write path** chưa chứng minh (mục 1) — projection riêng là quyết
  định của slice; đường ghi `axio/hub-task.*` ignorable cần một nghiệm thu riêng
  trước khi bật.

## 6. Tệp

| Tệp | Vai trò |
| --- | --- |
| `src/contract.js` | hợp đồng task/routing một nguồn (8 tiêu chí, state machine, verdict) |
| `src/engine.js` | dispatch + reconcile + verify + goal verdict (một nguồn) |
| `src/store.js` | projection JSONL + state atomic + `inspectWrite` (kiểm side-effect) |
| `src/hub-executor.js` | executor A — REST Hub (admission idempotent + status + verify plan) |
| `src/dsh-executor.js` | executor B — spawn DSH headless (liveness, kill, parse stream) |
| `src/faux-llm.js` | adapter faux-nim (StreamChunk, tool-call write, usage) |
| `src/net-http.js` | mini HTTP/1.1 trên node:net (§3.1) |
| `src/index.js` | host plugin apply: wiring + bridge HTTP + reconcile-on-boot |
| `lib/client.js` | client bundle (factory format) — UI slot `sidebar.footer.action` |
| `patches/axio-headless.patch.yml` | overlay cho process con Task B (faux-nim + model) |
| `cordis.patch.yml` | bundle patch — row `jev-hub-bridge` (bare package name) |
| `test/*.test.js` | node --test — routing/idempotency/state machine + recovery Q3 |
