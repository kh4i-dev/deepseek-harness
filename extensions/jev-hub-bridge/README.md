# jev-hub-bridge — AXIOREN GATE 1 slice + GATE 2 hub capability migration (out-of-tree cordis plugin)

> Plugin THỬ NGHIỆM cô lập cho GATE 1 của AXIOREN (JEV-R-003 Q1/Q2/Q3): **1 goal →
> 2 task độc lập qua CÙNG task/routing contract** — Task A qua Hub orchestrator thật
> (service ngoài), Task B qua DSH agent-loop thật. **KHÔNG sửa 1 dòng core DSH** —
> rollback = gỡ row patch khỏi profile.
>
> **GATE 2 (JEV-R-004 Q-c — Hub Capability Migration, bắt đầu bằng permission +
> verification/review):** transport chuyển sang `node:http` chuẩn (mini-HTTP đã
> DỪNG — rollback §4a); ranh giới ghi thành policy module (`src/policy.js` —
> workspace + platform-TEMP allow, ngoài ra deny/ask, chặn TRƯỚC dispatch);
> verification/review như capability first-class (route.decided + verdict mang
> verify evidence: `verify.source`, verify.js passed, reviewer verdict/blockers);
> artifact/diff THẬT (Task A: `/v1/changes` của Hub; Task B: `git diff --no-index`);
> crash/restart với permission + diff vào scenario (R1/R2/R3 — evidence `evidence/`).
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
   │                  tự, deterministic) + verification block (G2 mục 8) + state
   │                  machine + idempotency key + verdict
   ├─ engine.js     — dispatch (A/B, policy gate trước spawn) + reconcile-on-boot
   │                  + recovery khi worker chết (bridge còn sống) + verify +
   │                  capture diff + goal verdict
   ├─ hub-executor  — Task A: POST /v1/orchestrator/run (idempotencyKey) → poll
   │                  admission/status → ĐỌC verdict Hub (không chấm lại) → đọc
   │                  /v1/changes cho diff thật (G2 điều kiện 2)
   ├─ dsh-executor  — Task B: spawn `node apps/cli/lib/bin.js --profile headless
   │                  --patch <faux-nim> ... "<prompt>"` (agent-loop DSH thật)
   ├─ store.js      — projection JSONL + state.json atomic + side-effect inspect
   ├─ policy.js     — RANH GIỚI GHI (G2 mục 7): workspace + platform-TEMP allow,
   │                  ngoài ra deny/ask — chặn TRƯỚC dispatch (long-path 8.3 safe)
   ├─ artifact-diff.js — diff thật Task B: `git diff --no-index` (đọc-thuần)
   ├─ http-server.js — bridge HTTP trên `node:http` CHUẨN (G2 mục 6; mini-HTTP
   │                  đã dừng — rollback §4a)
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

## 3.1 GATE 2 — policy ranh giới ghi + verify/review first-class + diff thật

**Ranh giới ghi (mục 7 — chốt finding GATE 1.5 "TEMP được phép"):** policy của
bridge cho side-effect CỦA RUN (`spec.writes` — dữ liệu control plane):

- **ĐƯỢC PHÉP**: workspace của task (`AXIO_DSH_WORK` / `AXIO_HUB_WORK` /
  `AXIO_WORK_ROOT`) + platform-TEMP (`realpathSync.native(os.tmpdir())` — mở 8.3
  `MYPC~1`; đo thật 15/11: `realpathSync` thường KHÔNG mở 8.3, phải dùng `.native`).
- **NGOÀI ranh giới**: `AXIO_POLICY_MODE=deny` (mặc định) ⇒ chặn TRƯỚC dispatch —
  không spawn, không ghi file, task blocked + event `axio.task.permission.blocked`
  (violations ghi rõ path + rule); `AXIO_POLICY_MODE=ask` ⇒ KHÔNG tự duyệt (slice
  không có kênh duyệt permission nào của bridge — 5 cấm §5.2) ⇒ fail-closed blocked
  kèm ghi rõ "cần phê duyệt". `AXIO_POLICY_EXTRA_ROOTS` = JSON array gốc thêm.
- Runtime R2 (evidence `evidence/gate2-deny.json`): 1 goal 2 phần — ghi vào TEMP
  (ngoài workspace) CHẠY THẬT + ghi ra `E:\gate2-deny-probe\` bị CHẶN (file không
  tồn tại, 0 event dispatched, UI hiển thị Blocked + permission evidence).

**Verify/review như capability first-class (mục 8):** `axio.route.decided` mang
khối `verification` (`needsIndependentVerify` + `verifySource`: 'hub' |
'bridge-node' + `checksPlanned`); `axio.task.verify` + `axio.verdict.issued`
mang `verify.source`/`verify.passed`, reviewer verdict + blockers (Task A đọc từ
Hub — bridge không chấm lại), permission decision. Assert test:
`test/verify-independence.test.js` — **claim "PASS" của worker + artifact
thiếu/sai ⇒ verdict KHÔNG approved** (failed/rejected).

**Diff thật (điều kiện 2):** Task A — `GET /v1/changes` của Hub (chủ sở hữu diff
A3/A4; hub-work phải là git repo để đi đường worktree/publish); Task B —
`git diff --no-index -- /dev/null <file>` (đọc-thuần). Đều vào `task.artifact`
+ event `axio.task.artifact.diff` + UI (details "diff <file> · <source>").
Fail-closed: git/changes không có ⇒ ghi `source: 'unavailable'` + reason — không bịa.

**Transport `node:http` chuẩn (mục 6):** `src/http-server.js` thay mini-HTTP.
Đo thật trên Node 24.22.1 (probe scratch `probe-timeout.mjs`):
`server.headersTimeout`/`requestTimeout` KHÔNG cắt socket dở headers và
`connectionTimeout` chưa tồn tại ⇒ dùng (a) handler timeout → 504
(`AXIO_HTTP_HANDLER_TIMEOUT_MS`), (b) watchdog inactivity mức socket
(`AXIO_HTTP_CONN_TIMEOUT_MS`, destroy khi idle — bao phủ stall giữa headers),
(c) `keepAliveTimeout` (`AXIO_HTTP_KEEPALIVE_TIMEOUT_MS`). Concurrency ≥5 song
song, 413 body vượt hạn, 500 handler throw — `test/http-server.test.js`.

**Crash/restart với permission + diff (điều kiện 4 — evidence
`evidence/gate2-crash.json`, 24/24):** P1 kill worker khi bridge còn sống ⇒
interrupted → recovering → ack từ đĩa → verifying → done (spawnCount=1, không
double-write, diff có sau recovery — gap "task đứng ở interrupted chờ restart"
đã LỘ ở runtime và vá ở ranh giới `onDshExit`); P2 kill cả web giữa chừng ⇒
worker mồ côi tự hoàn tất ⇒ restart ⇒ reconcile-on-boot từ đĩa → done,
dispatched=1, eventSeq đơn điệu xuyên restart, state.json rebuild.

## 3.3 GATE 2.1 — isolation fail-closed + run-scratch-only + reviewer độc lập + projection chuẩn hoá

> Nền: JEV-R-005 (GATE 1.5 PASS + GATE 2 PASS faux, CONDITIONAL GO). Commit
> `f5bd1923` (P0–P2) trên nền GATE 2. Sự cố gốc: lượt R3 đầu của GATE 2 thiếu
> `AXIO_DSH_HOME` ⇒ process con kế thừa `~/.dsh` thật (isolation failure — đã dọn
> CÓ BÁO CÁO). GATE 2.1 đóng ranh giới này fail-closed TRƯỚC mọi test runtime.

**P0 — Isolation fail-closed cho spawn worker (`src/isolation.js`, MỘT nguồn):**

- `resolveScratchRoot()`: scratch root ĐƯỢC CẤP cho run — `AXIO_SCRATCH_ROOT`
  (tường minh, phải tuyệt đối) → suy `dirname(AXIO_WORK_ROOT)` → `dirname(AXIO_HOME)`;
  thiếu ⇒ fail-closed (không đoán).
- `resolveDshIsolation()`: `AXIO_DSH_HOME` (hoặc `DSH_HOME`) BẮT BUỘC — thiếu
  (`missing-env`) / rỗng (`empty-env`) / tương đối (`relative-path`) ⇒ KHÔNG spawn.
  Resolve canonical bằng `realpathSync.native` (mở 8.3 `MYPC~1` + xuyên
  junction/symlink) rồi xác nhận nằm TRONG scratch root (`outside-scratch`,
  `agents-outside`); trỏ vào `~/.dsh` thật ⇒ `real-home`; scratch root bao trùm
  home thật ⇒ `scratch-contains-real-home`. Mọi lỗi đều `IsolationError` CÓ CẤU
  TRÚC (code + detail path) — KHÔNG fallback, KHÔNG tự xoá dữ liệu home thật
  (`doNotDeleteRealHome: true` — báo owner + giữ evidence).
- Hai lớp gate: engine chặn ở `dispatchDsh` (task blocked + event
  `axio.task.isolation.blocked`) VÀ `DshExecutor.spawn` tự gate lại trước khi
  spawn (phòng thủ sâu — executor không có isolation config ⇒ fail-closed mặc định).
- Runtime probe: `gate21-isolation.mjs` (scratch) — 13/13 ca; `~/.dsh` thật
  nguyên vẹn (đếm file/dir/session trước=sau).

**P0.2 — Thu hẹp TEMP (`src/policy.js`):** platform-TEMP GENERIC bị BỎ khỏi nhóm
allow (JEV-R-005 điều kiện 2). Thay bằng `run-scratch` — scratch directory RIÊNG
của run (cùng một nguồn `resolveScratchRoot` với P0). Workspace task vẫn allow.
TEMP generic ngoài scratch ⇒ deny/ask như đường ngoài ranh giới — chặn TRƯỚC
dispatch (`axio.task.permission.blocked`, 0 spawn).

**P1 — Diff-aware independent reviewer cho Task B (`src/reviewer.js`):**

- Reviewer DETERMINISTIC (`deterministic-diff-v1`) cho test cơ chế — **KHÔNG
  tuyên bố LLM-independent review** (model thật = NEEDS_OWNER_APPROVAL, 0 lượt NIM).
- Nhận CHỈ bằng chứng đĩa: diff thật (`task.artifact` — git diff --no-index) +
  verify evidence node (`task.verify`) + task contract (`spec.writes` = phạm vi
  chấp nhận). KHÔNG đọc claim worker (`task.dsh.final`).
- PASS chỉ khi: (a) diff có thật (thiếu ⇒ `diff-missing`, git/hub không trả ⇒
  `diff-unavailable` — fail-closed); (b) mọi file diff nằm trong `spec.writes`
  (`diff-out-of-scope`); (c) verify evidence hợp lệ (`verify-evidence-invalid`).
- Verdict đi qua `parseReviewerVerdict()` — object lạ/garbage ⇒ REJECTED
  (`verdict-unparseable`). Khuôn này giữ nguyên cho reviewer LLM sau này.
- REJECT ⇒ CHẶN goal DONE + repair CÓ GIỚI HẠN: `spec.maxReviewerRepairs`
  (mặc định 1) + tôn trọng `maxAttempts` — hết ngân sách ⇒ failed (fail-closed,
  không loop). State machine mở `verifying → recovering` cho đường repair này.
- **BUG thật bắt được ở Gate 2.1:** driver GATE 2 khai `verifyChecks` trong
  `spec` nhưng `routeGoal` chỉ đọc `part.verifyChecks` ⇒ `task.verify.checks`
  RỖNG ⇒ verify "pass" khuyết (results=0) suốt GATE 2. Đã vá ở contract (một quy
  tắc đọc khớp `verificationBlock`) — reviewer chính là lớp bắt được nó.

**P2 — Orchestration projection chuẩn hoá (`src/projection.js`):** shape v1 MỘT
nguồn (`GET /orchestration`), dựng lại HOÀN TOÀN từ `events.jsonl` (không đọc
state.json): goal (verdict + số lần issue), dependencies (từ `dependsOn` của
part — đi vào planned event), executor identity (A: hubTaskId/runId; B:
pid/spawnCount), attempts (count/max/dispatchCount/spawnCount), review (verdict
+ blockers + repairCount + history), recovery (đếm interrupted/recovering/
reconciled), usage (usedTokens/tokensUnknown từ Hub — không bịa). Events mới
được fold vào state.json: `axio.task.review`, `axio.task.repair`,
`axio.task.isolation.blocked`.

**P3 — Nghiệm thu acceptance (runtime, faux):** `gate21-e2e.mjs` (scratch
`axioren-gate21`): 1 goal → 2 executor; Task B sai lượt 1 (knob cơ chế test
`AXIO_FAUX_CORRUPT_FIRST=1` — lộ trong faux log) ⇒ reviewer REJECT ⇒ repair ⇒
verify+review PASS ⇒ goal verified. Trace đầy đủ trong evidence JSON
(`evidence/gate21-acceptance.json`). S2: TEMP generic deny + scratch-of-run
allow đo THẬT qua bridge.

## 3.4 GATE 3 — Orchestration Workspace: Board · Members · Graph · Replay · Agents

> Nền: JEV-R-006 (GATE 2.1 PASS → GO Gate 3). KHÔNG orchestration engine mới,
> KHÔNG message bus mới — UI dựng từ events THẬT trên Shared Event Projection
> hiện có (events.jsonl + projection v1 của GATE 2.1).

**Một nguồn (§5.1):** module mới `src/orchestration-views.js` là nơi DUY NHẤT
dựng mọi view — `buildOrchestrationViews(projection, events)` trả
`{ board, members, graph, agents }` từ đúng cặp (projection v1, events). UI
(`lib/client.js`) poll MỘT endpoint `GET /orchestration` và CHỈ hiển thị —
không tự đếm/tự suy lại thứ nào (summary đếm server-side; trạng thái task lấy
nguyên từ projection).

- **Board**: goal/task + executor identity (A: hubTaskId/runId · B: pid/spawnCount)
  + dependencies + trạng thái thật (accepted/running/interrupted/recovering/
  verifying/done/blocked/failed/cancelled) + attempts + review + verify + usage.
- **Members**: nhóm theo executor — app/model/capabilities từ catalog
  `EXECUTORS` (contract.js, một nguồn), task ownership, attempts (dispatch/spawn),
  usage (không bịa — `tokensUnknown` ⇒ UNKNOWN), health = luật derived ghi rõ
  trong views module (degraded/recovering/busy/ok/idle — có `basis` từ event).
- **Graph**: node = goal/planner/worker/reviewer/artifact; edge = delegation
  (route.decided + dispatched attempt 1) · dependency (dependsOn, resolve theo
  name) · review (axio.task.review) · recovery (repair reviewer→worker + crash
  interrupted/recovering/reconciled qua planner/engine node). SVG thuần, không
  graph lib, layout deterministic server-side (row/col tính sẵn).
- **Graph Replay**: `GET /orchestration?seq=N` — dựng lại trạng thái TẠI seq =
  `eventsUpto` + cùng `buildOrchestrationProjection` (foldEvents đọc-thuần,
  KHÔNG thực thi lại side effect — đo bằng hash file trước/sau replay). UI có
  stepper (|◀ ◀ ▶ ▶|), marker TRƯỚC crash / SAU recovery (từ event
  interrupted đầu tiên), timeline click-to-seq.
- **Shared Agent Board (Agents)**: trao đổi CÓ CẤU TRÚC — CHỈ sự kiện đã tồn tại
  (review · repair · recovery · reconcile · verdict), mỗi event đúng 1 row;
  KHÔNG giả lập hội thoại (JEV-R-006: bridge chưa có nhắn tin agent-to-agent).
- **Click node/task** → detail drawer từ events (tùy seq): verify results,
  review history + blockers, repairs bounded, artifact files + diff text,
  side effects (ack/reconciled), transitions timeline, dispatched history.
- **UNKNOWN (luật §2)**: dữ liệu thiếu hiển thị badge UNKNOWN tường minh —
  model member (không nằm trong event), usage tokensUnknown, diffText của event
  cũ (trước GATE 3), executor identity thiếu.

**Đổi event (additive):** `axio.task.artifact.diff` mang thêm `diffText`
(cắt 4000 ký tự như state capture) — replay dựng lại được NỘI DUNG diff tại
mọi seq; event cũ không mang ⇒ UNKNOWN. Knob `AXIO_FAUX_CORRUPT_PATH` (tùy
chọn, backward-compatible) thu hẹp corrupt-first theo path để 1 run chứa cả
kịch bản repair và crash không dính nhau.

**Nghiệm thu (runtime, faux — 0 lượt model thật):** driver `gate3-e2e.mjs`
(scratch `axioren-gate3`) **42/42 checks** (`evidence/gate3-acceptance.json`):
S1 — 1 goal 2 executor, Task B FAIL (corrupt-first lộ trong faux log) → verify
FAIL → reviewer REJECT `verify-evidence-invalid` → repair 1/1 bounded → verify
PASS → review APPROVED → goal verified. S2 — crash THẬT: kill worker sau
write-chưa-ack (cửa sổ `AXIO_FAUX_SLOW_FINISH_MS=9000`) → interrupted →
recovering → reconciled(written, hash khớp, KHÔNG ghi lại) → verifying → review
APPROVED → done, spawn=1/dispatched=1. S3 — replay TRƯỚC crash (seq 40) vs SAU
(seq 49): crashnote running→done, interrupted 0→1, reconcile 0→1, review
null→approved, graph recovery edges của goal 2: 0→3, agents exchange 0→3, hash
file không đổi qua replay. S4 — Board/Members/Graph status khớp projection từng
task (một nguồn). S5 — kill web → restart → reconcile-on-boot: dispatched count
không đổi (4→4), eventSeq đơn điệu (49→49), board giữ nguyên, /orchestration
vẫn dựng từ events.jsonl. Unit: `test/orchestration-views.test.js` 8 test
(V1 một-nguồn · V2/V2b replay trước/sau · V3 graph node/edge · V4 detail ·
V5/V7 UNKNOWN · V6 agents không bịa · V8 deterministic). UI E2E (chrome headless
CDP): 5 tabs, click node → đúng task + diff + verification, replay marker
trước/sau (crashnote running→done, verdict UNKNOWN→verified), UNKNOWN badge
(members 3 · board 2), reload giữ trạng thái, console errors = 0, unthemed
native controls = 0; 11 ảnh light/dark: `docs/audit/screenshots/axioren-gate3-*.png`
(repo Lealia-HUB) — ĐÃ SOI.

**Bẫy mới (observed 15/11):** (20) DSH web STRIP toàn bộ query sau boot
(`location.search` rỗng — token tiêu thụ rồi replaceState) ⇒ `?axio-bridge=PORT`
chỉ dùng được ngay lúc mở; kênh bền = localStorage `axio-bridge-port` (panel tự
lưu sau lần fetch thành công đầu) + `window.__AXIO_BRIDGE_PORT__` (đặt trước app
script). (21) hook của store inject: `hooks: { orchestration }` ⇒ component nhận
prop `useOrchestration` (ui-renderer tổng hợp — cùng cơ chế useProjection của
host kit); gọi store trực tiếp như hàm là sai. (22) SVG `<text fill>` với
fallback `#1f2328` vô hình trên dark — dùng `currentColor`/`color: inherit`
(kế thừa màu host, đúng cả light/dark).

## 3.2 ROLLBACK TRANSPORT — mini-HTTP → node:http (GATE 2)

mini-HTTP (`src/net-http.js` + `test/net-http.test.js`) đã XOÁ khỏi cây hiện
hành. Khôi phục từng bước khi cần (ví dụ phát hiện lại noop `node:http` trong
process DSH):

1. `git checkout 424284e7 -- extensions/jev-hub-bridge/src/net-http.js extensions/jev-hub-bridge/test/net-http.test.js`
   (commit GATE 1.5 giữ nguyên cả hai file).
2. Trong `src/index.js`: đổi import `createBridgeHttpServer` từ `./http-server.js`
   thành `createMiniHttpServer` từ `./net-http.js` (handler contract giống hệt:
   `{ method, pathname, query, body }` → `{ status, body }`).
3. Tránh khoanh vùng nhầm: giữ kết luận GATE 1.5 mục 4 — noop 15/11 KHÔNG tái
   hiện được trên boot hiện hành (probe 2/2); GATE 2 đã chạy bridge node:http
   trong process DSH web thật (R1/R2/R3 — `bridge health` qua node:http).

Rollback KHÔNG đụng policy/verify/diff (chỉ transport).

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

> Cập nhật GATE 2 (15/11): mini-HTTP ĐÃ thay bằng `node:http` chuẩn (§3.1/§3.2);
> ranh giới ghi ĐÃ chốt thành policy module (§3.1); verify/review evidence ĐÃ
> first-class; diff thật ĐÃ có cho cả hai task; permission deny E2E ĐÃ chạy trong
> slice runtime (R2). Model thật NIM vẫn KHÔNG chạy (0/2 lượt dùng — xem GATE 2
> trong `E:\Tools\Lealia-HUB\docs\audit\JEV_NEXT_GATE_RESULTS.md`).

- **0 lượt model thật (NIM)**: Task B chạy model `faux-nim` (adapter trong plugin),
  Task A chạy provider `axio-mock` (HTTP mock) — **NIM-chạy-thật = unknown** đúng
  ghi của JEV-R-003 Q2; KHÔNG tuyên bố B PASS với model thật.
- **Permission E2E qua model thật chưa chạy** (kế thừa gap GATE 0); bridge không
  tự duyệt permission nào — Task B dùng preset + approval policy của CLI DSH.
- **Budget Task B = unknown** (headless `--json` không itemize usage phiên —
  ghi `tokensUnknown: true`, không bịa số; budget-run Task A đọc số đo từ Hub).
- **UI panel là PoC styling tối giản** (inline style + StateDot primitives) —
  chưa map đủ hệ token `--dsh-*`; redesign đầy đủ thuộc G5 (ROADMAP).
- **Mini-HTTP của bridge** (GATE 1) chỉ phục vụ GET/POST đơn (giới hạn đã đo ở
  `test/net-http.test.js`: 1 request/connection, không chunked, không server-side
  timeout) — **ĐÃ DỪNG ở GATE 2**: bridge chạy `node:http` chuẩn
  (`src/http-server.js`, rollback §3.2); giới hạn mini-HTTP giữ lại ở đây làm
  lý do chuyển.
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
| `src/contract.js` | hợp đồng task/routing một nguồn (8 tiêu chí, verification block G2, state machine, verdict) |
| `src/engine.js` | dispatch (policy gate) + reconcile + recovery-on-exit + verify + capture diff + goal verdict (một nguồn) |
| `src/store.js` | projection JSONL + state atomic + `inspectWrite` (kiểm side-effect) |
| `src/policy.js` | ranh giới ghi G2 (workspace + platform-TEMP; long-path 8.3 safe) |
| `src/artifact-diff.js` | diff thật Task B (`git diff --no-index`, đọc-thuần) |
| `src/http-server.js` | bridge HTTP `node:http` chuẩn G2 (timeouts + concurrency + error) |
| `src/hub-executor.js` | executor A — REST Hub (admission idempotent + status + verify plan + /v1/changes) |
| `src/dsh-executor.js` | executor B — spawn DSH headless (liveness, kill, parse stream) |
| `src/faux-llm.js` | adapter faux-nim (StreamChunk, tool-call write, usage) |
| `src/index.js` | host plugin apply: wiring + bridge HTTP + reconcile-on-boot |
| `lib/client.js` | client bundle (factory format) — UI slot `sidebar.footer.action` + evidence diff/verify/permission |
| `patches/axio-headless.patch.yml` | overlay cho process con Task B (faux-nim + model) |
| `cordis.patch.yml` | bundle patch — row `jev-hub-bridge` (bare package name) |
| `evidence/gate2-*.json` | evidence runtime GATE 2 (R1 happy-path · R2 deny · R3 crash/restart) |
| `test/*.test.js` | node --test — routing/idempotency/state machine + recovery Q3 + policy + http + verify-independence (G2) |
