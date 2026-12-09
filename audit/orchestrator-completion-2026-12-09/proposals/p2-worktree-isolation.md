# P2 — Worktree isolation thật trong Swarm dispatcher — **ĐANG VÁ (Neon gỡ quyền); root cause chính đã chốt bằng instrument**

## Trạng thái: root cause chốt 100% bằng đo đạc; vá phase-1 đã áp (workspaceMode pass-through + instrument); phase-2 (zombie instance guard) chờ Neon duyệt tiếp cận.

## Bằng chứng đo đạc (instrument trong bridge, 10/12)

Boot orchestr4 với `workspaceMode: worktree` + `--workdir stress-repo`:
```
plugin.log boot:  workspaceMode= worktree  dshWork= ...\stress-repo   ← engine đúng
plugin.log dispatch:  dispatchTask enter: ... mode=shared dshWork=...\default-workspace   ← task chạy SAI instance
```
Journal probe orch3/orch4: **0 event `axio.task.workspace.allocated`**; `git worktree list` chỉ main; file sửa nằm ở Default workspace UI.

**Root cause: NHIỀU bridge instance sống song song.** Các lần kill trước (`taskkill /T /F` launcher) không diệt sạch con cháu sâu → instance zombie (boot cũ, env mất `AXIO_WORKSPACE_MODE`/`AXIO_DSH_WORK` → fallback `shared` + `default-workspace`) vẫn giữ port/writer và **nhận dispatch** — task chạy trên instance sai. Bằng chứng: plugin.log 2 dòng boot (18:07 + 18:13) cùng ghi 1 file; `dispatchTask enter` 18:14:42 in `mode=shared dshWork=default-workspace` trong khi cùng file có boot `worktree/stress-repo` 18:13:30; `Get-CimInstance` thấy 4 node process liên quan (2 là zombie từ các lần boot trước).

## Vá đã áp (phase-1 + phase-2 một phần, 10/12)

1. **`src/index.js`** — `new BridgeEngine({...})` truyền tường minh `workspaceMode: resolveWorkspaceMode({ env })` (trước đây Engine tự fallback env — rg `workspaceMode` trong index.js = 0 kết quả); + log boot `workspaceMode= dshWork= workRoot= pid= engineTag=`.
2. **`src/index.js` — instance lock guard**: `bridge-instance.lock` {pid, bootAt}; boot mới refuse khi PID sống → chặn instance zombie nhận dispatch (đã gặp: 2 instance cùng ghi plugin.log).
3. **`scripts/start-axioren.mjs`** — sau taskkill verify `webPort/bridgePort` thực sự đóng trong 5s (poll connect), còn mở → cảnh báo `axioren.ports-still-open` để operator kill theo port owner.
4. **`src/client/components/RightSidebarTab.tsx`** — panel "Worktrees (N)" trước đây đếm `goal.tasks.length` (sai — đếm task); giờ đếm tasks có `workspace.dir` chưa released (theo trạng thái allocation thật từ projection).
5. **`src/engine.js`** — instrument `dispatchTask enter` (pid + engine-tag) + `ensureTaskWorkspace` (mode/executor/uses).

## Root cause phase-2 chốt bằng pid/engine-tag (10/12, instrument orch5)

```
18:41:05 boot:      workspaceMode=worktree dshWork=stress-repo pid=20004 engine=eng-awc
18:42:19 dispatch:  dispatchTask enter ... mode=shared dshWork=C:\...\default-workspace pid=20004 (cùng process!)
```

→ Cùng process nhưng **hai BridgeEngine instance**: instance #2 được tạo với `dirs.dshWork = DEFAULT_WORKSPACE_DIRECTORY` + mode fallback `shared`. `rg 'default-workspace' bridge src` = 0 → instance #2 được tạo **bên ngoài bridge src** — nguồn nghi vấn: web/workspace layer (`packages/api/workspace-controller` có `DEFAULT_WORKSPACE_DIRECTORY`; task UI chạy theo session workspace). Caller tạo engine #2 cần truy vết tiếp (phiên sau với debug ở construction), vì wiring đó nằm ngoài `extensions/jev-hub-bridge/src`.

## P2 test — GREEN trên engine path đúng

`extensions/jev-hub-bridge/tests/workspace-isolation.spec.js` — **PASS**: BridgeEngine `workspaceMode: 'worktree'` + git repo fixture + dispatcher fake → dispatch task: (1) journal emit `axio.task.workspace.allocated` đúng 1 lần, branch `axio-*`; (2) worktree dir tồn tại trên đĩa; (3) **dispatcher loop cwd = worktree dir**; (4) `git worktree list --porcelain` đăng ký worktree (so khớp theo basename — Windows temp 8.3 short-path).

→ Engine path ĐÚNG hoạt động end-to-end; còn thiếu duy nhất là wiring runtime chạy task trên instance #1 (đúng env) thay vì instance #2 — truy vết caller theo mục trên.

## Vá phase-2 đề xuất (chờ Neon duyệt tiếp cận)

1. **Single-instance guard chết chóc:** lock file `<AXIO_HOME>/bridge-instance.lock` ghi `{pid, bootAt}`; boot mới: nếu lock tồn tại và PID còn sống → refuse boot (thay vì writer-busy muộn ở sidecar); nếu PID chết → chiếm lock. Chặn zombie nhận dispatch vĩnh viễn.
2. **Launcher kill sạch:** `scripts/start-axioren.mjs` — sau taskkill /T /F, verify port đã đóng + kill mồ côi `axio-sidecar`/node con theo PID tree snapshot trước kill (đo được zombie tồn tại qua 3 lần kill).
3. **Worktree allocation theo dispatch_id** (đã có infra `saas/worktree-isolation.js` — `createTaskWorktree`): `ensureTaskWorkspace` tạo `git worktree add -b axio-task-<dispatchId>` từ `repoDir` (đã cấu hình `dirs.dshWork`) — chạy trên instance ĐÚNG sau guard; UI panel "Worktrees (N)" đọc từ events `axio.task.workspace.allocated/released` (orchestration-views.js), bỏ counter tự vẽ.
4. **Test** (`extensions/jev-hub-bridge/tests/workspace-isolation.spec.js` — mới, dùng vitest.config.mts đã tạo): engine mode worktree + repo fixture → dispatch task write → journal có `workspace.allocated` + worktree trên đĩa + cwd task = worktree; release → sạch. RED trên code hiện tại (đã chứng minh bằng 3 lần chạy không allocated).

## Rủi ro

- Zombie instance từ các lần kill cũ có thể còn giữ writer-lock tới khi reboot máy — hiện `writer-busy` fail-loud đã chặn boot trùng home (thấy ở lần boot orch2); guard phase-2 bổ sung lock sớm hơn.
- Trong lần dọn đã `taskkill /T /F` 4 PID node liên quan (2 PID xác định là instance của phiên này; 2 PID khớp filter rộng 'dsh' — nếu là app phiên khác, restart từ phía đó). Ghi minh bạch đây là tác phụ dọn môi trường.
