# Quyết định Parity & Hoàn tất Gỡ bỏ `app-serve` / `Lealia-HUB` (G6-2)

**Trạng thái:** Đã gỡ bỏ hoàn toàn `Lealia-HUB` / `hub-orchestrator` / `AXIO_HUB_URL` — AXIOREN chạy native 2-Mode (Chế độ 1: Agent gốc DSH; Chế độ 2: Native Orchestrator)  
**Ngày cập nhật:** 2026-12-05  
**Kiến trúc chuẩn:** Hybrid 2-Mode Native — **Rust Sidecar** (`native/sidecar`) + **JEV Bridge** (`extensions/jev-hub-bridge`: `dsh-agent-loop` & `axio-dispatcher`) + **DSH Baseline (`packages/` giữ nguyên)**

## 1. Bảng đối chiếu Parity các nhóm năng lực

| Nhóm năng lực | Đường cũ (`app-serve` / Lealia-HUB) | Đường Hybrid AXIOREN | Trạng thái verify |
| --- | --- | --- | --- |
| Canonical Journal & Writer Lock | `BridgeStore` (Node JSONL/SQLite) | `axio-sidecar` v1.0 (`events.jsonl` + `writer.sqlite` + `projection.rs`) | ✅ Verified (`cargo test --all` 22/22, bridge `npm test` 320/320) |
| Adaptive Routing | Hub `router.js` | `extensions/jev-hub-bridge/src/routing/router.js` (8 tiêu chí deterministic giữa `dsh-agent-loop` & `axio-dispatcher`) | ✅ Verified (`routing.test.js`, `contract.test.js`) |
| Universal Tool Loop & Budget | Hub tool loop | `DispatcherExecutor` (`axio-dispatcher`) + `BridgeEngine` mid-run hard cap | ✅ Verified (`budget-runtime-hardcap.test.js`, `g2-vertical-slice.test.js`) |
| Bounded Crash Recovery | Hub recovery loop | `BridgeEngine.recoverOnBoot()` + `reconcileDsh` + `reviewWorkspace` | ✅ Verified (`g3-crash-recovery.test.js`, `recover.test.js`) |
| Multi-tenant SaaS, Worktree & A2A | Hub server scope | `src/saas/{tenant-manager,worktree-isolation,tenant-router,a2a-delegation,llm-provider-parity,usage-metering,admin-api}.js` | ✅ Verified (`g4-saas-core.test.js`, `g4-saas-ops.test.js`) |
| Command Plane & UI Projection | Hub UI | `command-plane/` + `orchestration-views.js` + `lib/client.js` | ✅ Verified (`axioren-command-plane.e2e.ts` 12 passed, 2 skipped cần `AXIO_NIM_KEY`) |

## 2. Hoàn tất gỡ bỏ cầu nối & Vận hành 2-Mode

1. Đã xóa `extensions/jev-hub-bridge/src/hub-executor.js` cùng toàn bộ phụ thuộc runtime tới `hub-orchestrator` và `AXIO_HUB_URL`.
2. Người dùng vận hành qua `scripts/start-axioren.mjs`:
   - Mode 1 (`--mode direct`): Chế độ Agent gốc (DSH Web thuần).
   - Mode 2 (`--mode orchestrator`, mặc định): Chế độ Native Orchestrator + Rust Sidecar trên UI AXIOREN.
3. Hạng mục mở rộng còn lại cho Desktop installer ký số và permission dock hợp nhất tiếp tục theo dõi trong `ROADMAP.md`.
