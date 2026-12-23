# AXIOREN

[English](README.md) | 中文

AXIOREN 是构建在 DeepSeek Harness（`dsh`）Cordis 插件运行时之上的智能体编排工作台，提供统一的 Web 工作区，支持两种工作方式：

- **Direct**：单会话聊天助手，适合快速提问和简单对话。
- **Swarm**：目标规划、跨隔离 git worktree 的多模型执行、独立验证与审查、Stop 和合并控制，以及实时 Graph / Swarm / Worktrees 检查器。

启动器会为 Direct 聊天、AI 目标规划器、dispatcher worker 以及可选的 `dsh-agent-loop` worker 配置 NVIDIA NIM 模型提供方（`nvidia-nim`）。实时模型调用需要 API key；没有 key 时 UI 仍可启动，但适配器会显示为离线。

> **预览软件。** API、配置和会话数据可能变化。请使用可丢弃的 git 仓库并保留备份。此分支的本地启动器在 Windows 桌面环境测试过；Linux 和 macOS 尚未验证。

## 环境要求

- Node.js `^24.22.3 || >=26.13.1`（见 `package.json`）
- pnpm `11.28.5`
- Git（选择的工作区必须是已有的 git 仓库）
- 用于实时模型调用的 NVIDIA NIM API key

## 快速开始

```sh
git clone -b feat/axioren-web-ui https://github.com/kh4i-dev/deepseek-harness.git axioren
cd axioren
pnpm install
npm ci --prefix extensions/axioren-orchestrator --ignore-scripts
cp .env.example .env
# edit .env and set NENE_KEY_NVIDIA to your NVIDIA NIM API key
pnpm run build
node scripts/start-axioren.mjs
```

启动器会打印带本次启动 token 的本地 URL（例如 `http://127.0.0.1:3081/?token=...`），在浏览器中打开即可。请勿分享 token。默认端口为 `3081`，可用 `--port 3091` 修改。

在 Windows 上也可以双击 `scripts/axioren.cmd` 或指向它的快捷方式。它会启动应用并在默认浏览器中打开；如果应用已在运行，则只重新打开浏览器。使用期间请保持其窗口打开，关闭窗口即停止应用。

首次启动会在 DSH home 中生成 `jev` profile，并将状态保存在 `%USERPROFILE%\.dsh`（`AXIO_DSH_HOME`）、`%USERPROFILE%\.axioren-bridge`（`AXIO_HOME`）以及 `%USERPROFILE%\Documents\deepseek-harness`（`AXIO_WORK_ROOT`，默认工作区根目录）。

`pnpm run build` 会构建 Web 前端（`apps/web/dist`）和宿主库（`apps/cli/lib` 及各 package）。如果修改了 `extensions/axioren-orchestrator/src/client/` 下的客户端源码，请使用 `npm run build:client --prefix extensions/axioren-orchestrator` 重新构建受版本控制的客户端 bundle。完整开发环境说明见 [docs/development.zh.md](docs/development.zh.md)，在真实项目上运行任务前请阅读 [SAFETY.zh.md](SAFETY.zh.md)。

## 使用方法

1. 打开启动器输出的 URL，点击 **New Session**。
2. **Direct**（默认）：输入提示词并按回车，与已配置的 NIM 模型对话。
3. **Swarm**：在输入框切换到 Swarm，描述目标，打开配置按钮，点击 **Preview Plan** 查看 DAG，然后点击 **Dispatch Now**。任务在隔离的 git worktree 中运行；在右侧栏查看 **Graph**、**Swarm** 和 **Worktrees**，任务验证通过后点击 **Merge**。需要中止时使用任务栏中的 **Stop**。
4. 在 **Swarm Config** 中配置 leader 模型、worker pool、worktree 模式和目标 CLI；在 **Settings** 中设置外观、语言和模型；点击底部状态栏查看 provider 状态。

说明：
- worktree 按任务隔离。依赖任务会在其依赖项验证通过后启动，其 worktree 已包含这些依赖项的成果。在你点击 **Merge** 之前，项目不会有任何改动。如果依赖项之间或与项目发生冲突，该任务会被阻止并列出冲突文件。
- UI 以桌面端为主。手机宽度下页面不会横向溢出，但模型选择器会隐藏，设置入口位于折叠侧栏中。

## 配置

| 变量 | 作用 |
| --- | --- |
| `NENE_KEY_NVIDIA`（或 `NVIDIA_API_KEY`） | NVIDIA NIM API key，由 `scripts/start-axioren.mjs` 从进程环境变量或根目录 `.env` 读取。切勿提交 `.env`。 |
| `AXIO_DSH_HOME` / `AXIO_HOME` / `AXIO_WORK_ROOT` | 覆盖启动器 home、bridge 状态目录和工作区根目录。 |
| `AXIO_DSH_TIMEOUT_MS` / `AXIO_BYOA_TIMEOUT_MS` | `dsh-agent-loop` worker 与 BYOA CLI 运行的实际耗时上限。 |
| `AXIO_MAX_WORKERS` | Swarm 模式最大并发 worker 数（默认 2；选择 Worktree 模式时为 4）。 |
| `AXIO_DEFAULT_EXECUTOR` | 强制设置未指定 dispatcher 的任务的默认执行器（`axio-core` 或 `dsh-agent-loop`）。 |
| `AXIO_PLANNER_TIMEOUT_MS` | 目标规划调用的时间预算。 |

### 提示词与工具默认值

Direct 会话默认使用 `standard` preset，禁用较重的自动化工具（`schedule_*`、`workflow`、`plugin_manager`、`cordis_inspect`）以减小每轮提示词。要在 Direct 会话中使用这些工具，请切换到 `cordis` preset（`ptc` preset 也保留它们）。主机的 `schedule` 服务保持启用，因此先前创建的计划任务仍会投递，只是隐藏了面向模型的 schedule 工具。

`scripts/nim-provider.mjs` 生成的 `dsh-agent-loop` worker patch 默认禁用 `workflow-ptc`、`tool-workflow`、`tool-plugin-manager`，并把 skill 目录描述上限设为 200 个字符。要让 headless worker 重新启用这些工具，可在生成的 patch 之后提供额外 overlay（`dsh --profile headless --patch <overlay.yml>`）：

```yaml
- id: workflow-ptc
  disabled: false
- id: tool-workflow
  disabled: false
- id: tool-plugin-manager
  disabled: false
- id: tool-skill
  config:
    catalogDescriptionMaxLength: 500
```

压缩策略按 `nvidia-nim` 模型路由配置（`base` 与 Web preset 中为 `headroomTokens: 16384`、`thresholdRatio: 0.8`、`retainRatio: 0.16`）；按 launcher 保守的 131,072 token 模型元数据，主动压缩阈值为 98,304 token。

## 测试

运行 bridge 测试套件（覆盖规划器、DSH worker patch 隔离、dispatcher、验证与审查、worktree 合并、command plane、恢复与投影）：

```sh
cd extensions/axioren-orchestrator
npm test
npx vitest run --config vitest.config.mts --root .
```

运行 `axio-core` 独立运行时测试：

```sh
cd axio-core
node --test --test-concurrency=1 test/benchmark.test.js test/boundary.test.js test/exec.test.js test/hardening.test.js test/memo-guard.test.js test/provider-timeout.test.js test/runplan.test.js test/runtime.test.js test/subloop.test.js
```

根工作区还提供 `pnpm run typecheck`、`pnpm run lint` 和 `pnpm run test` 用于整个 DeepSeek Harness monorepo。开发期间使用的 Playwright UI 与布局验收脚本位于 `audit/shop-e2e/`，运行 AXIOREN 本身不需要这些脚本。

## 参与贡献

修改 package 之前请阅读 [CONTRIBUTING.zh.md](CONTRIBUTING.zh.md)、[AGENTS.md](AGENTS.md) 和 [docs/architecture.zh.md](docs/architecture.zh.md)。文档与 README 翻译需保持配对（`pnpm run verify-translation-pairing`）。

## 安全、限制与致谢

- AXIOREN 基于 DeepSeek Harness 和 Cordis 构建；上游归属与许可证见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 切勿提交凭据；`.env` 已被忽略。本地启动器只监听 `127.0.0.1` 并使用每次启动生成的 token，不是多用户托管服务。
- 已在 Windows + Node 24.22.x 上测试。此分支尚未验证 Linux、macOS 以及公网多用户托管。
- 开发说明与已知 bridge 限制见 [PLAYBOOK.md](PLAYBOOK.md)。
