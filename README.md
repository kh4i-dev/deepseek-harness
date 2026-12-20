# AXIOREN

English | [中文](README.zh.md)

AXIOREN is an agent orchestration workspace built on the DeepSeek Harness (`dsh`) Cordis plugin runtime. It adds a unified web shell with two ways of working:

- **Direct**: a single-session chat assistant for quick prompts and questions.
- **Swarm**: goal planning, multi-model execution across isolated git worktrees, independent verification and review, Stop and merge controls, and a live Graph / Swarm / Worktrees inspector.

The launcher wires an NVIDIA NIM model provider (`nvidia-nim`) for Direct chat, the AI goal planner, dispatcher workers, and the optional `dsh-agent-loop` worker. A key is required for live model turns; the UI itself starts without one and reports adapters as offline.

> **Preview software.** APIs, configuration, and session data may change. Use disposable git repositories and keep backups. The local launcher in this branch is tested on Windows desktop; Linux and macOS are not verified.

## Requirements

- Node.js `^24.22.3 || >=26.13.1` (declared in `package.json`)
- pnpm `11.28.5`
- Git (the workspace you select must be an existing git repository)
- An NVIDIA NIM API key for live model calls

## Quick start

```sh
git clone -b feat/axioren-web-ui https://github.com/kh4i-dev/deepseek-harness.git axioren
cd axioren
pnpm install
npm ci --prefix extensions/jev-hub-bridge --ignore-scripts
cp .env.example .env
# edit .env and set NENE_KEY_NVIDIA to your NVIDIA NIM API key
pnpm run build
node scripts/start-axioren.mjs
```

The launcher prints a local URL with a per-launch token (for example `http://127.0.0.1:3081/?token=...`); open it in a browser. Do not share the token. The default port is `3081`; pass `--port 3091` to change it.

The first boot materializes the `jev` profile inside the DSH home and stores state under `%USERPROFILE%\.dsh` (`AXIO_DSH_HOME`), `%USERPROFILE%\.axioren-bridge` (`AXIO_HOME`), and `%USERPROFILE%\Documents\deepseek-harness` (`AXIO_WORK_ROOT`, the default workspace root).

`pnpm run build` builds the web frontend (`apps/web/dist`) and host libraries (`apps/cli/lib` and packages). If you edit client source under `extensions/jev-hub-bridge/src/client/`, rebuild the tracked bundle with `npm run build:client --prefix extensions/jev-hub-bridge`. See [docs/development.md](docs/development.md) for the full contributor setup and [SAFETY.md](SAFETY.md) before running tasks on real projects.

## Use

1. Open the printed URL and click **New Session**.
2. **Direct** (default): type a prompt and press Enter to chat with the configured NIM model.
3. **Swarm**: toggle Swarm in the composer, describe the goal, open the config chip, click **Preview Plan**, review the DAG, then click **Dispatch Now**. Tasks run in isolated git worktrees; inspect **Graph**, **Swarm**, and **Worktrees** in the right sidebar, then click **Merge** after a task is verified. Use **Stop** in the mission dock to stop running workers.
4. Configure the leader model, worker pool, worktree mode, and target CLI in **Swarm Config**; open **Settings** for appearance, language, and models; click the footer status chip for provider status.

Notes:
- Worktrees are per task. A dependent task starts after its dependencies are verified, but dependency worktree changes are not merged into the dependent worktree automatically; merge tasks in order or make dependent tasks write independent files.
- The UI is desktop-first. At phone widths the layout does not overflow, but the model picker is hidden and settings live in the collapsed sidebar.

## Configuration

| Variable | Purpose |
| --- | --- |
| `NENE_KEY_NVIDIA` (or `NVIDIA_API_KEY`) | NVIDIA NIM API key, read by `scripts/start-axioren.mjs` from the process environment or a root `.env`. Never commit `.env`. |
| `AXIO_DSH_HOME` / `AXIO_HOME` / `AXIO_WORK_ROOT` | Override launcher home, bridge state, and work-root directories. |
| `AXIO_DSH_TIMEOUT_MS` / `AXIO_BYOA_TIMEOUT_MS` | Wall-clock timeout for `dsh-agent-loop` workers and BYOA CLI runs. |
| `AXIO_MAX_WORKERS` | Maximum concurrent workers in Swarm mode (default 2; 4 when Worktree mode is selected). |
| `AXIO_DEFAULT_EXECUTOR` | Force the default executor for unassigned non-dispatcher tasks (`axio-core` or `dsh-agent-loop`). |
| `AXIO_PLANNER_TIMEOUT_MS` | Time budget for the goal planner call. |

## Tests

Run the bridge suite (planner, DSH worker patch isolation, dispatcher, verify and review, worktree merge, command plane, recovery, projection):

```sh
cd extensions/jev-hub-bridge
npm test
npx vitest run --config vitest.config.mts --root .
```

Run the `axio-core` standalone runtime tests:

```sh
cd axio-core
node --test --test-concurrency=1 test/benchmark.test.js test/boundary.test.js test/exec.test.js test/hardening.test.js test/memo-guard.test.js test/provider-timeout.test.js test/runplan.test.js test/runtime.test.js test/subloop.test.js
```

The root workspace also provides `pnpm run typecheck`, `pnpm run lint`, and `pnpm run test` for the full DeepSeek Harness monorepo. Playwright UI and layout acceptance scripts used during development live under `audit/shop-e2e/` and are not required to run AXIOREN.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), and [docs/architecture.md](docs/architecture.md) before modifying packages. Keep documentation and README translations paired (`pnpm run verify-translation-pairing`).

## Security, limits and credits

- AXIOREN builds on DeepSeek Harness and Cordis; see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream attribution and licenses.
- Never commit credentials; `.env` is ignored. The local launcher binds `127.0.0.1` and uses a per-launch token; it is not a multi-user hosted service.
- Tested on Windows with Node 24.22.x. Linux, macOS, and public multi-user hosting are not verified in this branch.
- See [PLAYBOOK.md](PLAYBOOK.md) for development notes and known bridge limitations.
