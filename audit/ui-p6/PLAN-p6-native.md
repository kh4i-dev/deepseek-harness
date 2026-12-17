# Kế hoạch thực hiện P6 — Axioren-native UI (full 8 tab)

> Ngày chốt: 17/12/2026 (user: full spec 8 tab, làm trên nhánh `feat/axioren-p6-ui`).
> Đặc tả chuẩn: `docs/UI-P6-SPEC.md` (§1-§5). RUNBOOK dọn UI DSH gốc: §7 (D1→D4), chỉ mở khi §5 PASS + user nghiệm thu.

## Hiện trạng kiểm chứng 17/12/2026

- UI ở port 55630 (ảnh user gửi) = UI DSH gốc (`apps/web` = `@deepseek-ai/dsh-web-frontend`, vite overlay `dsh-client-web`), chỉ rebrand qua `extensions/jev-hub-bridge/lib/client.js` + patch NIM. Không phải UI Axioren-native.
- Bridge backend đủ dữ liệu: routes `/health /metrics /plan /goal /projection /events /orchestration /adapters /models /projects /fs/browse /permissions/dock /worktrees/gc /gates/resolve /swarm/messages /swarm/message /command/surface /command` + SSE `/axio-bridge/stream` (same-origin route, peer cookie) + command plane (`task.*`, `dispatch.*`, `worker.stop`, `adapter.*`, `sandbox.toggleFullAccess`, `runtime.emergencyStop`). 366/366 tests.
- `NimClient.chat()` (`src/nim-client.js`) trả `{ message, finishReason, usage, elapsedMs }` — đủ cho Direct chat v1.
- Auth bridge command listener: Bearer token per-home (`bridge-auth.json`, env `AXIO_BRIDGE_TOKEN` ghi đè) + Host loopback fence + Origin fence (chỉ nhận gốc web DSH) + không CORS. → UI standalone KHÔNG đi thẳng port này được (Origin fence); phải qua proxy cùng origin.

## Kiến trúc P6 (quyết định 17/12/2026)

```
Browser ── http://127.0.0.1:3081 (duy nhất, fixed port) ──► P6 GATEWAY (trong start-axioren.mjs)
                                                              ├─ static: apps/axioren-ui/dist (SPA)
                                                              └─ proxy /api/* → bridge command listener
                                                                   (thêm Authorization: Bearer <token> server-side,
                                                                    strip Origin/sec-fetch-site → driver fence pass)
DSH host (jev profile, port nội bộ) ── mount jev-hub-bridge ──► engine + bridge HTTP (AXIO_BRIDGE_PORT nội bộ)
```

- **Single origin, single port, single entry** (`scripts/start-axioren.mjs`). Token không bao giờ vào trình duyệt/log (gateway là loopback driver).
- **UI không cần peer cookie DSH** — mọi data qua gateway → bridge (Bearer server-side). Live updates v1 = polling `/projection` + `/orchestration` (2-3s); SSE sau nếu cần.
- **Direct chat v1** = route mới `POST /chat` trong bridge: `NimClient.chat()` trực tiếp (history do UI giữ, usage từ NIM response, lỗi provider trả inline). Additive — 366 test giữ nguyên; thêm test mới cho `/chat` + `/models`.
- **Không đụng DSH shell/session/theme.** DSH host vẫn chạy (jev profile) làm container cho bridge + `dsh-agent-loop` workers; web UI của host không dùng.
- Apps/axioren-ui: package mới trong workspace (`apps/*`), vite + React + TS, dark-first design tokens, 8 tab + Inspector/Trajectory. Graph dùng React Flow + panzoom (spec §2). Không tham gia root `pnpm run build` đến khi nghiệm thu; build riêng `pnpm --filter @axioren/web-ui build`.

## Milestone

| M | Nội dung | Verify |
|---|---|---|
| M1 ✅ 17/12 | Scaffold `apps/axioren-ui`: shell 8 tab, dark theme, router, bridge API client (polling), tab Orchestrate functional (goal form + autoPlan + lifecycle list + Pause/Resume qua `/command`) | `pnpm --filter @axioren/web-ui build` + `typecheck` sạch ✅ |
| M2 ✅ 17/12 | Bridge: `POST /chat` (NIM direct) + 9 test; gateway `scripts/axioren-gateway.mjs` + wiring `start-axioren.mjs` (`--ui p6` mặc định orchestrator, port fixed 3081, token server-side); sửa flaky test `p6-goal-planner` (NIM catalog live — pin baseUrl discard) | bridge **374/374 PASS**; boot thật port 3099: health/projection/models/chat OK (message String + reasoning + usage), UI render 0 lỗi console — commit `d876deeb53` |
| M3 🔄 17/12 | Tab: ✅ đủ 8 — Orchestrate, Direct (chat NIM thật), Board, Agents (probe + swarm), Review (dock hợp nhất), Replay, Apps, **Graph trên React Flow** (user duyệt cài `@xyflow/react`); còn: Playwright E2E tự động từng tab, ảnh light+dark, Trajectory per-turn | typecheck+build sạch; headless 0 lỗi console; **E2E thật: goal run xong (task done + verdict verified + reviewer approved, 2296 tok)** — Graph 6 nodes/5 edges; commit `edd2f5710a` |
| M4 | Nghiệm thu §5: build/typecheck/bridge 366+, E2E, evidence `audit/ui-p6/`, checklist tick | §5 đủ checkbox → user nghiệm thu |
| M5 🔄 17/12 | RUNBOOK §7: ✅ D1 (P6 = surface mặc định, `--ui dsh` legacy có cảnh báo — tag `ui-legacy-removed-D1`) · ✅ D2 (bridge tách khỏi DSH host: `src/core.js` + `src/standalone.js`, launcher p6 spawn runner, goal lifecycle thật chạy không host — tag `ui-legacy-removed-D2`) · D3/D4 chờ chốt phạm vi với user (spec §4.2 vs D3 delete list mâu thuẫn về desktop bundle) | build/typecheck/bridge 378/378; E2E 5/5 qua standalone bridge; Mode 1 isolation PASS |

## Ràng buộc giữ nguyên

- Bridge 366/366 tests không đổi hành vi; mọi thay đổi bridge là additive + có test.
- Không xoá session store / bridge / sidecar. Không xoá 2 UI cùng lúc khi P6 chưa PASS (spec §7).
- QA workdir = git repo throwaway (bài học PLAYBOOK 15/12: orchestrator với workdir thật đã phá tree 2 lần).
- Mode 1 isolation (`AXIO_ORCHESTRATOR=0`) phải vẫn PASS sau mọi thay đổi launcher.

## Nghiệm thu §5 — trạng thái 17/12/2026 (M4)

- [x] `pnpm run build` **10/10** · `pnpm run typecheck` **5/5** · bridge `node --test` **374/374**
- [x] Playwright E2E: lane riêng `pnpm run test:p6-ui` (`vitest.p6ui.config.ts`) — boot entry thật `start-axioren.mjs` trong `--home` throwaway, keyless (không goal gửi, không model call): **5/5 PASS**
- [x] Ảnh light+dark từng tab: `audit/ui-p6/evidence/` — 18 ảnh (9 tab × 2 theme) chụp tự động bởi E2E; console **0 lỗi** (assert pageerror + console error = [])
- [~] Tiêu chí riêng §3 từng tab: render + data thật đã chứng minh (goal run live: task `done` / verdict `verified` / reviewer APPROVED, 2296 tok; Graph 6 nodes/5 edges; Replay 27 events; Agents probe 3/6 CLI; Review dock 1 mục sandbox). Chưa automate: kéo thẻ Board, luồng duyệt Review đầy đủ, Replay keyboard-only — phần còn lại nghiệm thu tay bằng evidence + instance live
- [x] Projection-only: code review — UI không tự tính lifecycle (Board nhóm theo `status` chỉ để hiển thị; Graph/Replay/Trajectory đọc thẳng graphV2/event log)
- [x] 1 permission dock duy nhất (Review) — P6 UI không còn dock duyệt nào khác