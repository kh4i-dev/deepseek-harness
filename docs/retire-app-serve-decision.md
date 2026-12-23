# Quyết định Parity & Hoàn tất Gỡ bỏ `app-serve` / `Lealia-HUB` (G6-2)

**Trạng thái:** Đã gỡ bỏ hoàn toàn `Lealia-HUB` / `hub-orchestrator` / `AXIO_HUB_URL` — AXIOREN chạy native 2-Mode (Chế độ 1: Agent gốc DSH; Chế độ 2: Native Orchestrator) trên nhánh `rust` (`34b3d5dd5e`, baseline `dsh-v0.2.3-alpha.3`).

**Ngày cập nhật:** 2026-12-06

**Kiến trúc chuẩn:** Hybrid 2-Mode Native — **Rust Sidecar** (`native/sidecar`) + **AXIOREN Orchestrator** (`extensions/axioren-orchestrator`: `dsh-agent-loop`, `axio-dispatcher`, BYOA CLI `claude-code`/`codex`/`opencode`/`gemini-cli`, worktree-per-task) + **DSH Baseline (`packages/` giữ nguyên)**

## 1. Bảng đối chiếu Parity các nhóm năng lực

| Nhóm năng lực | Đường cũ (`app-serve` / Lealia-HUB) | Đường Hybrid AXIOREN | Trạng thái verify |
| --- | --- | --- | --- |
| Canonical Journal & Writer Lock | `BridgeStore` (Node JSONL/SQLite) | `axio-sidecar` v1.0 (`events.jsonl` + `writer.sqlite` + `projection.rs`) | ✅ Verified (`cargo test --all` 22/22, bridge `npm test` 360/360) |
| Adaptive Routing & BYOA | Hub `router.js` | `extensions/axioren-orchestrator/src/routing/router.js` (`dsh-agent-loop`, `axio-dispatcher`, 4 BYOA adapters) | ✅ Verified (`routing.test.js`, `contract.test.js`, `p3-routing-apps.test.js`) |
| Universal Tool Loop & Budget | Hub tool loop | `DispatcherExecutor` (`axio-dispatcher`, per-task model) + `BridgeEngine` mid-run hard cap | ✅ Verified (`budget-runtime-hardcap.test.js`, `g2-vertical-slice.test.js`) |
| Parallel Worktree & Git Ops | Hub worktree/diff | `WorkspaceAllocator` (`AXIO_WORKSPACE_MODE=worktree`) + `worktree-git-ops.js` (checkpoint/rollback/diff/merge/PR) | ✅ Verified (`p1-worktree-engine.test.js`, `p2-engine-checkpoint-merge.test.js`) |
| Bounded Crash Recovery & Review | Hub recovery loop | `BridgeEngine.recoverOnBoot()` + `reconcileDsh` + `reviewWorkspace` + `AXIO_REVIEWER_MODE=deterministic+llm` | ✅ Verified (`g3-crash-recovery.test.js`, `recover.test.js`, `p5-llm-reviewer-engine.test.js`) |
| Sandbox, Permission & SaaS MVP | Hub server scope | Windows ACL (`dsh-sandbox-windows-acl`), `permission-dock.js`, `src/saas/*` | ✅ Verified (`p4-sandbox-permission.test.js`, `g4-saas-core.test.js`, `g4-saas-ops.test.js`) |
| Command Plane & UI Projection | Hub UI | `command-plane/` + `orchestration-views.js` + `lib/client.js` | ⚠️ Unit/Wiring/Build 10/10 PASS; Web Playwright E2E chặn local thiếu `chromium_headless_shell-1228` |

## 2. Hoàn tất gỡ bỏ cầu nối & Vận hành 2-Mode

1. Đã xóa `extensions/axioren-orchestrator/src/hub-executor.js` cùng toàn bộ phụ thuộc runtime tới `hub-orchestrator` và `AXIO_HUB_URL`.
2. Người dùng vận hành qua `scripts/start-axioren.mjs`: chế độ `--mode direct` bật Agent gốc DSH thuần, chế độ `--mode orchestrator` (mặc định) bật đầy đủ 2-Mode Native cùng `--workspace-mode worktree|shared`, `--max-workers`, `--reviewer-mode`, và auto-probe 4 BYOA CLI.
3. Hạng mục mở rộng còn lại cho Desktop installer ký số và nghiệm thu model-live UI tiếp tục theo dõi trong `ROADMAP.md`.
