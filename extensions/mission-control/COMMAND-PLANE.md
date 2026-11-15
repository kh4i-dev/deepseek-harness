# AXIOREN Mission Control — Command Plane (v0, provisional)

**Worker:** command plane (branch `codex/axioren-mc-command`)
**Base:** `98d1b8fe` (`chore(mc): baseline mission-control observation panel and API`)
**Worktree:** `C:/Users/My PC/.codex/worktrees/axioren-mc-command/Axioren`
**Scope of this change:** `extensions/mission-control/src/command-plane/**` and this file only.

Task `MC-AUTO-001` QA giao diện là việc khác; tài liệu này chỉ mô tả command plane.

---

## 1. Trạng thái hợp đồng

`extensions/mission-control/API.md` v1.0 (commit `b67338c6`, thuộc worker API/UI) **chưa có command contract**: mọi mutation trả `405 COMMAND_ADAPTER_UNAVAILABLE` (API.md §3). `UI.md` đã gọi `POST /api/command` và mong 405 khi backend read-only.

Vì vậy v0 này định nghĩa **contract tạm thời của command plane** (tên command, payload, mã kết quả) để Integrator đối chiếu rồi hợp nhất vào API.md v1.1. Không file API.md/UI/test nào bị sửa.

Bảng ánh xạ tới API.md §3:

| API.md §3 (dự kiến) | Command v0 | Trạng thái |
|---|---|---|
| `POST /api/task/<id>/assign` | `task.assign` | hiện thực |
| `POST /api/task/<id>/stop` | `worker.stop` | hiện thực |
| `POST /api/desktop/release` | `desktop.release` | hiện thực |
| `POST /api/emergency/stop` | `runtime.emergencyStop` | hiện thực |
| `POST /api/task/<id>/pause` | — | **chưa hỗ trợ** (engine hiện hữu không có pause theo task) |
| `POST /api/goal` | — | **chưa hỗ trợ** (đi qua route `POST /goal` hiện hữu của bridge) |
| `POST /api/integration/merge` | — | **chưa hỗ trợ** (không auto-merge) |
| `POST /api/worker/<id>/signal` | — | **chưa hỗ trợ** (chỉ stop qua handle runtime sở hữu) |

UI (`UI.md`) còn có `Reassign`, `Resume`, `Cancel` → v0 có `task.reassign`, `task.resume`; `Cancel` chưa có.

Đã kiểm tra tip mới nhất `e0f66bfb` (kế thừa `b67338c6`): API.md **vẫn chưa có command section**. Đối chiếu máy đọc được: `API_OPERATION_MAP` + `API_UNSUPPORTED_OPERATIONS` trong `contract.js` phủ đủ **8** operation của API.md §3 (4 command hiện thực + 4 từ chối kèm lý do), test `every API.md §3 operation is mapped or explicitly unsupported` giữ coverage. Khi Integrator thêm command section, cập nhật map + test này trước khi nối route.

---

## 2. Command surface

Mọi command bắt buộc `requestId` (8–128 ký tự `[A-Za-z0-9:_-]`). Field lạ bị từ chối (`INVALID_COMMAND`) — đặc biệt **không có** `pid`, `argv`, `signal`; stop chỉ nhận `handleId` do runtime cấp.

| Command | Field bắt buộc | Field tùy chọn | Side effect chỉ khi |
|---|---|---|---|
| `task.assign` | `taskId` | `executor`, `ttlMs`, `reason` | auth + registry authoritative + admission mở + adapter khả dụng + lease sạch |
| `task.reassign` | `taskId`, `expectedFence` | `executor`, `ttlMs`, `reason` | verify fence + handoff proof + engine ACK có evidence |
| `task.resume` | `taskId`, `expectedFence` | `ttlMs`, `reason` | verify fence + handoff proof + engine ACK có evidence |
| `dispatch.pause` | — | `reason` | admission xác nhận `paused:true` + evidence |
| `dispatch.resume` | — | `reason` | admission xác nhận `open:true` + evidence |
| `worker.stop` | `taskId`, `handleId`, `expectedFence` | `reason` | lease hợp lệ + handle thuộc runtime + runtime chứng minh đã dừng |
| `desktop.release` | `handleId` | `reason` | handle desktop thuộc runtime + runtime chứng minh đã release |
| `runtime.emergencyStop` | `confirm:true`, `reason` (≥8 ký tự) | `timeoutMs` | đủ 4 port + drain xong + release không lỗi |

Kết quả: `{ ok, code, command, requestId, at, reason?, data?, duplicate? }`.
Mã: `OK`, `DUPLICATE`, `INVALID_COMMAND`, `UNSUPPORTED`, `UNAUTHENTICATED`, `FORBIDDEN`, `REGISTRY_UNAVAILABLE`, `LEASE_HELD`, `LEASE_EXPIRED`, `STALE_FENCE`, `HANDOFF_UNSAFE`, `NOT_FOUND`, `CONFLICT`, `BLOCKED`, `INTERNAL`.

---

## 3. Pipeline (thứ tự cố định, fail-closed)

```text
validate → authorize → registry authoritative → durable requestId claim
        → handler (admission → adapter capability → lease/fence → engine/runtime)
        → durable result → response
```

- Mọi `execute()` được **serialise tuần tự** trong process ⇒ cùng một `requestId` không thể chạy song song.
- `registry.authoritative !== true` ⇒ `REGISTRY_UNAVAILABLE` trước khi ghi bất cứ thứ gì (task/worker commands).
- Auth/policy chạy **trước** mọi side effect; không có policy ⇒ mọi command bị từ chối.
- Handler chỉ trả `OK` khi engine/runtime trả **evidence**; không có evidence ⇒ `BLOCKED`, không giả ACK.

---

## 4. Ownership: lease, fence, attempt, heartbeat

Trên nguồn trạng thái hiện hữu (port `leases`; bản tham chiếu ghi vào canonical journal của bridge):

- Mỗi task có **một** write owner: `{ taskId, owner, fence, attempt, issuedAt, expiresAt, heartbeatAt }`.
- `fence` **tăng đơn điệu theo task** kể cả sau release (port giữ `lastFence`); writer cũ không thể tái dùng fence cũ.
- Command ghi phải mang `expectedFence` khớp lease đang sống; lệch ⇒ `STALE_FENCE`; lease hết hạn ⇒ `LEASE_EXPIRED`; lease của plane khác ⇒ `LEASE_HELD`.
- `attempt` = `task.attempts + 1` tại thời điểm claim.
- Heartbeat: `createCommandPlane(...).heartbeat({ taskId, fence })` gọi `leaseManager.renew` — **không** tạo scheduler/timer mới; wiring dùng tick hiện hữu của engine.
- Khi `task.assign` thấy lease cũ (kể cả đã hết hạn), phải có handoff proof trước khi claim fence mới.

---

## 5. Handoff (reassign/resume) — reconcile trước

`proveHandoff()` đòi **đủ ba** bằng chứng, thiếu một cái ⇒ `HANDOFF_UNSAFE`:

1. `runtime.inspectWorker({taskId, task})` → `state:'stopped'` + `evidence` (exit/probe thực).
2. `sessions.inspect(taskId)` → `active:false` + `evidence`.
3. `checkpoints.latest(taskId)` → `state:'reconciled'` + `evidence`.

Port thiếu hoặc trả `unknown` ⇒ chặn. Đây là điều kiện "chưa chứng minh worker cũ ngừng ghi thì chặn handoff".

---

## 6. Adapter và dispatch

- `task.assign`/`task.reassign` chỉ dispatch khi `adapters.capability(executor).available === true`; nếu không ⇒ **`UNSUPPORTED`** (không còn mã riêng `ADAPTER_UNAVAILABLE`), chưa claim lease, chưa gọi engine.
- `createBridgeEnginePorts({ engine, store, hubExecutor })` (`bridge-engine.js`) là adapter thật: capability probe `HubExecutor.health()`; `assign` gọi `BridgeEngine.dispatchTask` và chỉ trả `accepted:true` khi canonical journal có `axio.task.dispatched` **mới hơn** mốc trước dispatch, kèm `eventSeq`, `runId`, `hubTaskId`, `engineLease`.
- `dsh-agent-loop` trả `available:false` — worker này không spawn CLI cần model. `reassign`/`resume`/`stop` chưa có method trên engine ⇒ `UNSUPPORTED` trước khi claim lease.
- Sau khi engine nhận dispatch, plane yêu cầu `{ accepted:true, evidence }`; thiếu ⇒ release lease và `BLOCKED`.
- Stub adapter (chưa hiện thực) phải trả `available:false`; plane không bao giờ tự bịa ACK/result.

---

## 7. Stop và cleanup

- `worker.stop` chỉ nhận `handleId` dạng `worker:w-1` (namespace + id). `handleId` số thuần hoặc field `pid` ⇒ `INVALID_COMMAND`.
- Handle phải nằm trong `runtime.handles(taskId)` với `owned !== false`; runtime phải trả `{stopped:true, evidence}`.
- `desktop.release` tương tự với `runtime.desktopHandles()`.
- `runtime.emergencyStop`: đóng admission → `runtime.drain({timeoutMs})` → `engine.stop` → `runtime.releaseOwned()`. Còn việc đang chạy hoặc handle lỗi ⇒ `BLOCKED` kèm chi tiết, không báo thành công.
- Teardown của plugin (disposer) vẫn thuộc `index.js` hiện hữu; plane không tự mở listener.

---

## 8. Ports (dependency injection)

| Port | Hợp đồng | Nguồn hiện hữu |
|---|---|---|
| `registry` | `{ authoritative: boolean, getTask(taskId) }` | `BridgeStore.getTask` (journal projection) |
| `leases` | `get/put/renew/clear` | journal events (bản tham chiếu) |
| `receipts` | `{ durable:true, claim(record), complete(id, result) }` | journal events (bản tham chiếu) |
| `adapters` | `capability(executor) → {available, id, evidence?}` | `bridge-engine.js` probe `HubExecutor.health()` |
| `engine` | `assign/reassign/resume/stop` trả `{accepted, evidence}` | `bridge-engine.js` → `BridgeEngine.dispatchTask` (dispatch thật) |
| `admission` | `state() → {open}`, `pause()`, `resume()` | admission/engine hiện hữu |
| `runtime` | `handles/inspectWorker/stop/desktopHandles/releaseDesktop/drain/releaseOwned` | process/desktop supervisor thật |
| `sessions`, `checkpoints` | `inspect`, `latest` | session/checkpoint store hiện hữu |
| `policy` | `({principal, command, payload}) → {allow, reason}` | owner policy; thiếu ⇒ deny |

`createBridgeStorePorts(store)` là bản tham chiếu ghi **cùng** canonical `events.jsonl` của bridge (không tạo store thứ hai). Event vocabulary đề xuất:

```text
axio.task.lease.claimed     {owner, fence, attempt, issuedAt, expiresAt, heartbeatAt}
axio.task.lease.renewed     {fence, expiresAt, heartbeatAt}
axio.task.lease.released    {fence}
axio.command.accepted       {requestId, command, fingerprint, principal, at}
axio.command.completed      {requestId, result}
```

`foldEvents` hiện hữu bỏ qua các type này (không đổi projection). **Nhưng** API.md §9 quy định "Mission Control reads only; never writes" journal — xem rủi ro §12.1.

---

## 9. Wiring cho Integrator (chưa áp dụng)

Plane phải chạy **trong process đang giữ writer lock của bridge** (một writer/task, một writer/journal). Không mount plane trong process panel đọc-only.

Patch đề xuất cho `extensions/mission-control/src/index.js` (Integrator sở hữu entrypoint):

```js
// 1) Trong bridge host: tái dùng store + engine + executor hiện hữu
const ports = createBridgeStorePorts(bridgeStore)
const { adapters, engine } = createBridgeEnginePorts({ engine: bridgeEngine, store: bridgeStore, hubExecutor })
const plane = createCommandPlane({
  ...ports,
  adapters,                          // capability probe thật (hub health)
  engine,                            // dispatch qua BridgeEngine.dispatchTask
  admission: bridgeAdmission,        // pause/resume + state
  runtime: runtimeHandles,           // handle do runtime cấp
  sessions: sessionPort,
  checkpoints: checkpointPort,
  policy: ownerPolicy,               // role/allowlist
  ownerId: `mc-plane:${process.pid}`,
})

// 2) Route POST /api/command (sau checkCommandAuth hiện hữu)
const auth = checkCommandAuth({ headers: req.headers, token, getWebOrigin: () => origin })
if (!auth.ok) return respond(auth.status, { error: auth.rule })
const body = JSON.parse(raw)
const result = await plane.execute({
  command: body.command,
  payload: body,
  principal: { authenticated: true, role: 'supervisor', id: 'mission-control-panel' },
})
const status = result.ok || result.code === 'DUPLICATE' ? 200
  : result.code === 'INVALID_COMMAND' ? 422
  : result.code === 'UNSUPPORTED' ? 405
  : result.code === 'UNAUTHENTICATED' ? 401
  : result.code === 'FORBIDDEN' ? 403
  : result.code === 'INTERNAL' ? 500 : 409
respond(status, result)
```

Heartbeat: tick hiện hữu của engine gọi `plane.heartbeat({ taskId, fence })` cho từng lease plane đang giữ.

UI: `POST /api/command` với `{ command, requestId, taskId, expectedFence }`; `requestId` sinh một lần cho mỗi lần bấm; `expectedFence` lấy từ projection (field mới, API.md v1.1).

---

## 10. Evidence (chạy thật)

| Check | Kết quả |
|---|---|
| Baseline cũ `node --test extensions/mission-control/test/*.test.js` | **3/3 pass** (không đổi) |
| `node --test extensions/mission-control/src/command-plane/test/*.test.js` | **25/25 pass** |
| `node --check` toàn bộ file `command-plane/**/*.js` | OK |
| E2E thật trên `BridgeStore` (temp home, seed goal+task) | assign → 1 `command.accepted`, 1 `command.completed`, 1 `lease.claimed`, fence 1; duplicate requestId không dispatch lại; **restart store** → replay vẫn `DUPLICATE`, fence 1; release rồi assign lại → fence 2 |
| Lỗi engine sau claim | release lease, trả `BLOCKED` (test riêng) |
| **Dispatch thật** (`bridge-dispatch.e2e.test.js`) | `task.assign` → `BridgeEngine.dispatchTask` → `HubExecutor` → `POST /v1/orchestrator/run` thật trên loopback (fixture hub): OK, task `running`, `axio.task.dispatched` đúng `eventSeq`, `hubTaskId=hub-task-1`, `runId=run-1`; duplicate requestId → không POST lần hai; hub tắt → `UNSUPPORTED`, không claim lease cho task đó |

Test nằm trong `src/command-plane/test/` vì phạm vi được phép chỉ có `src/command-plane/**`; worker test sở hữu thư mục `test/` có thể chuyển khi tích hợp.

Lint: `.oxlintrc.json` ignore `**/*.js` ⇒ extension JS **nằm ngoài** oxlint gate; pre-commit của commit này chỉ chạy `whitespace (staged)` + `vendor manifest guard` (cả hai pass). Không có lint gate nào áp lên các file này.

---

## 11. Capability chưa hỗ trợ (không hứa)

- Chưa có `goal.admit`, `task.pause`, `cancel`, `integration.merge`, `worker.signal`.
- `hub-orchestrator` dispatch đã có adapter thật (BridgeEngine + HubExecutor). `dsh-agent-loop` **chưa** — sẽ spawn CLI cần model nên worker này từ chối capability.
- `reassign`/`resume`/`stop` của engine chưa có method tương ứng ⇒ handler trả `UNSUPPORTED` trước khi claim.
- Chưa có nguồn `runtime.handles`, `sessions`, `checkpoints` thật — Integrator phải cấp; thiếu ⇒ fail-closed.
- Chưa sửa `index.js`, chưa thêm route HTTP, chưa nối UI, chưa đụng API.md.
- Không dùng model/không benchmark/không paid fallback.

---

## 12. Rủi ro còn lại

1. **Journal write boundary:** API.md §9 nói Mission Control chỉ đọc. Bản tham chiếu ghi lease/receipt vào journal của bridge ⇒ cần bridge owner chấp thuận rõ ràng (hoặc Integrator cấp port tương đương trong bridge host). Nếu không được duyệt, phải bỏ `bridge-store.js` khỏi wiring và thay bằng port do bridge sở hữu.
2. **Receipt kẹt `in_progress`:** process chết sau `claim`, trước `complete` ⇒ retry trả `CONFLICT`; cần bước reconcile thủ công (đọc journal) trước khi dùng lại `requestId`.
3. **Heartbeat chưa tự động:** plane chỉ expose `heartbeat`; nếu tick hiện hữu không gọi, lease hết hạn sau TTL (mặc định 60s) và command kế tiếp bị `LEASE_EXPIRED`.
4. **Fold O(n):** `createBridgeStorePorts` quét toàn journal mỗi lần đọc lease/receipt; cần cache theo `eventSeq` khi journal lớn.
5. **Một process:** serialize trong process + SQLite writer lock; process thứ hai mở cùng home sẽ `writer-busy` (đúng một writer, nhưng phải báo lỗi rõ cho operator).
6. **API.md chưa chốt:** tên command/mã lỗi có thể lệch khi API worker cập nhật; mapping ở §1 là điểm cần review.
7. **Hub trong E2E là fixture loopback:** engine + HubExecutor + store là code thật, nhưng hub là server test tại chỗ (không gọi dịch vụ ngoài/model). Dispatch ra hub thật vẫn chưa được chứng minh.
8. **Hai bản lease:** plane giữ lease trong journal (`axio.task.lease.*`), còn `BridgeEngine.dispatchTask` ghi `task.lease` runtime (owner/pid). Hiện chúng cùng một writer nhưng là hai bản ghi; Integrator cần quyết định có chuẩn hoá về một bản (hoặc coi plane lease là authority, engine lease là runtime-only).

---

## 13. Tái hiện

```powershell
cd 'C:\Users\My PC\.codex\worktrees\axioren-mc-command\Axioren'
node --test extensions/mission-control/src/command-plane/test/*.test.js
node --test extensions/mission-control/test/*.test.js
node --check extensions/mission-control/src/command-plane/plane.js
```
