# axioren-orchestrator — 实验性 AXIOREN 编排

[English](README.md) | 中文

此独立 Cordis 插件直接在 DSH host 进程内驱动 AXIOREN Mode 2（Native Orchestrator），无需外部 Hub daemon，通过路由在 `dsh-agent-loop`、`axio-dispatcher` 与 4 个 BYOA CLI 适配器（`claude-code`、`codex`、`opencode`、`gemini-cli`）之间调度任务，支持每任务隔离的 Git worktree 并发执行、结果验证及 Board/Members/Graph/Replay 视图。[路线图](../../ROADMAP.md) 定义验收范围；此包不是完整的桌面控制平台。

## 编排工作区

在挂载桥接器的 Web profile 中，输入框提供 **Direct | Swarm** 开关，并按会话记忆。在 Swarm 模式下按 Enter 启动一个 mission；输入框上方的卡片显示每个 worker 及其模型、状态和被阻塞的原因，并提供停止整个 mission 的 **Stop**。**Inspector** 打开 Graph、Swarm 和 Worktrees 标签页，可在其中审查、合并或丢弃已完成的 worktree。侧栏的 **AXIOREN Orchestrate** 列出最近的 mission；选择其中一个即可返回其会话，因为 shell 不会列出只有 mission 而没有聊天轮次的会话。受监督的停止会等待所拥有的工作进程退出，再结束任务。缺失数据以 UNKNOWN 呈现而不做猜测。

## 任务接收与调度

`POST /goal` 接收 `text`、可选 `goalId` 和 `parts[]`。每个 part 有唯一 `name`、`complexity`、`spec` 和可选 `dependsOn`。在事件或进程之前验证定义、重复名称、缺失依赖和循环；无效请求返回 HTTP 422。已有 goalId 返回 HTTP 409，不重新执行任务。

所有前置任务必须为 `done` 且 verdict 为 `verified`，任务才能调度。失败、阻止或取消的前置任务会阻止下游。`AXIO_MAX_WORKERS` 是正整数，默认 2；切换到 worktree 模式的项目时会提高到 4，除非你已设置该变量。在 `AXIO_WORKSPACE_MODE=worktree` 下，独立的 `dsh-agent-loop`、`axio-dispatcher` 与 BYOA 任务可在每任务隔离的 Git worktree 中并发执行，并支持 checkpoint、rollback、diff、merge 与 PR；共用工作区的 DSH 任务串行执行，确保清单能够归属变更。依赖任务的 worktree 在启动时已合并其前置任务经过验证的提交，其 diff 只显示自身的修改。发生冲突时任务以 `WORKSPACE_DEPENDENCY_CONFLICT` 变为 `blocked`；前置任务的 worktree 已被丢弃时则为 `WORKSPACE_DEPENDENCY_UNAVAILABLE`。

调用方提供 parts；引擎通过确定性规则路由至 `dsh-agent-loop`（聚焦单文件）、`axio-dispatcher`（进程内多步骤 NIM 工具循环，支持按任务覆盖 `spec.dispatcher.model`）与首选 BYOA 适配器（`R-preferred-agent`：`claude-code`、`codex`、`opencode`、`gemini-cli`）。每个 part 可用 `preferredAgent` 选择自己的 CLI，并用 `spec.model` 选择该 CLI 的模型（以 `--model` 传入）；未设置 `spec.model` 时使用 CLI 的默认模型。对 `dsh-agent-loop`，`spec.dispatcher.model` 或 `spec.model` 会通过在 bridge home 中的临时单次 patch overlay 为该次运行选择 NIM 模型（worker 退出时删除）；未指定时使用启动器生成的 `dsh-worker.patch.yml` 中的默认模型。无头 worker 的提示包含任务描述、允许写入的路径与修复反馈；只有当写入未标记 `unpinned` 且任务没有描述时才要求精确文件内容。worker JSONL 输出中每一步的 usage 会汇总进任务预算。计划预览可按任务编辑这些选项，`GET /cli-models?agent=<id>` 提供候选模型。`antigravity` 没有模型选项，为其设置模型的 part 会失败，而不会改用其他模型运行。所有验证与确定性/二层 LLM 审查（`AXIO_REVIEWER_MODE=deterministic|deterministic+llm`）均在桥接器内 fail-closed 执行。 规划出的 part 获得 150,000 token，每多一个文件再加 50,000，上限 400,000。dispatcher 运行的回答被截断，或在声明的文件仍缺失时停止或即将用完轮次，会被提示写出这些文件；`fs_read` 对长文件分页返回。重启会保留已停止、超时或失败任务的 worktree，直到被丢弃。

同一时间只打开一个项目。有任务处于活动状态时，切换项目或工作区模式会返回 HTTP 409 `PROJECT_BUSY`，面向其他项目的 goal 同样如此。排队中的任务会等到自己的项目重新打开。合并、pull request 与 discard 始终使用任务运行所在的仓库。

`worker.stop`、`task.cancel` 和 `runtime.emergencyStop` 会结束正在运行的 BYOA CLI 或 `dsh-agent-loop` worker，在 Windows 上还会结束它启动的所有进程。只有进程退出后才报告成功，任务变为 `blocked` 且不重试。运行时间超过 `AXIO_BYOA_TIMEOUT_MS` 时以同样方式结束；`dsh-agent-loop` 运行超过 `AXIO_DSH_TIMEOUT_MS`（默认沿用 BYOA 限制）时会连同进程树一起停止，任务变为 `blocked` 并给出超时原因。当 OpenCode 报告模型拒绝了调用，且要等待超过 5 分钟才重试时，bridge 会停止它，任务变为 `blocked` 并附上模型给出的信息。`worker.stop` 和 `runtime.emergencyStop` 也会结束 `axio-dispatcher` 或 `axio-core` 循环，并放弃正在等待的模型调用；`task.cancel` 会先等该调用完成。CLI 任务未得到已验证结果而结束时，其状态原因会包含 CLI 自身的错误，可识别的凭据会被遮盖。

## 事件日志与恢复

`<AXIO_HOME>/events.jsonl` 是规范数据。`state.json` 是检查点，启动时从日志重建，即使快照存在或损坏也如此。追加在检查点前执行 fsync。序列缺口、无效 JSON 和冲突的重复序列会以结构化错误阻止恢复；不会丢弃事件来制造 PASS。

`writer.sqlite` 在桥接器生命周期中持有独占 SQLite 写事务。进程死亡时 OS 释放锁；不从旧锁文件中的 PID 推断所有权。不要在同一 home 运行两个桥接器。只有监控、在途操作和自有工作进程均停止后才释放写入所有权。

接收任务时，在调度前用一个事件记录完整 goal/tasks。每次 DSH attempt 先记录 spawn intent，再记录启动后的 PID 和 attempt 标识。attempt 不匹配或新 executor 不拥有的工作进程仍存活时，工作区被隔离且任务 BLOCKED，不自动重试。隔离状态持久保存；owner 必须检查进程及副作用后再使用干净工作区，不能删除证据来解锁。

在 `verifying` 重启时，使用已记录基线重新验证，不重复写入。仅在原始清单完整、没有未声明变更且旧进程死亡时重试。哈希匹配则先协调 acknowledgment 再验证；不匹配或结果未知则 BLOCKED。重试和 reviewer repair 都有上限。bridge 进程死亡后，被中断的 BYOA CLI 或 `axio-dispatcher` 任务在相同上限内重新运行；若记录的 CLI PID 仍然存在，则改为隔离，被中断的 `axio-core` 任务变为 BLOCKED。没有 command-plane lease 时，`task.resume` 接受任务当前的 attempt 作为 `expectedFence`；它不能恢复 BLOCKED 任务。 拥有独立 worktree 的任务并行恢复；共享项目目录的任务逐个恢复。

## 工作区审查

启动前，桥接器清点 DSH 工作区所有文件，排除 `.git` 管理数据。执行后检测新建、修改、删除和重命名文件，包括 tracked/untracked 文件。reviewer 接收完整变更集、验证和已声明 artifact diff。额外变更、缺少清单或不能安全观察的 link/junction 均不能 APPROVE。

缺少基线的旧任务不能以执行后的文件系统替换原始基线。运行期间，共享工作区不得有外部写入者。清单只观察文件，不是 OS 沙箱。工作区之外及后代进程的未观察副作用保持 UNKNOWN。

默认 reviewer 是 `deterministic-diff-v1`。设置 `AXIO_REVIEWER_MODE=deterministic+llm` 时会在确定性检查之上叠加 fail-closed LLM 二层审查，但不会覆盖范围外变更或缺少清单阻塞；`AXIO_REVIEWER_MODEL` 选择该审查器模型（默认 `z-ai/glm-5.3-flash`），它必须与任务模型不同。已声明文件内容错误可触发有上限的修复；缺失清单或范围外变更不能。模型声明不是验证证据。手动验证不能批准仍存活的工作进程，也不能对同一任务并发执行两次。 已声明且使用 `node:test` 的 `*.test.js`、`.mjs` 或 `.cjs` 文件也会在 Node 权限模型和最小环境下运行：只能读取 worktree，只能写入临时目录，不能启动进程，但网络访问不受限制。测试失败会携带测试输出进入修复；缺少依赖包或权限被拒绝记录为未知（`conclusive: false`），不会使任务失败。任务在 `spec.env` 中声明的变量会传入其测试；bridge 自身的设置和父进程中的其他环境变量不会传入。准入会拒绝由 bridge 或 worker CLI 掌管、可执行文件查找或进程启动相关的变量名，且模型生成的计划不能设置 `spec.env`。设置 `AXIO_VERIFY_VITEST=1` 或 part 设置 `spec.verify.vitest: true` 后，已声明且导入 `vitest` 的 `*.test.*` 或 `*.spec.*` 文件也会运行：使用项目根目录 `node_modules` 中安装的 Vitest，在不含 Git 忽略文件的 worktree 临时副本上执行；失败同样进入修复；`spec.verify.vitest: false` 让该 part 退出检查。Vitest 需要原生插件和子进程，因此该模式只限制普通文件访问，不能隔离恶意代码：仅在允许模型编写的代码以你的权限运行时才开启。其他测试框架不会运行。设置 `AXIO_VERIFY_TYPES=1` 或 part 设置 `spec.verify.types: true` 后，会在同样的临时副本上，用项目自己的 `typescript` 和根目录 `tsconfig.json` 对任务声明的 TypeScript 文件做类型检查；`spec.verify.types: false` 让该 part 退出检查。已声明文件中的错误进入修复；仅其他文件有错误、缺少编译器或检查未完成都记录为未知。该检查不运行 worker 的代码。

## CLI 执行权限

`src/dispatcher/cli-capability.js` 默认采用 `executionMode: 'restricted'`，在宿主机支持时通过 `@deepseek-ai/dsh-sandbox-windows-acl` 启用 Windows ACL 受限隔离，否则以 `UNSUPPORTED_CONTAINMENT` fail-closed。cwd 或 basename 白名单不能限制程序的文件系统权限。

完整访问是原生权限，`sandboxed: false`。可信调用方必须配置可执行文件绝对路径/SHA-256、`authorizeFullAccess`、绝对 `grantHome` 和审计回调，或通过带审计事件的 `sandbox.toggleFullAccess` 命令与统一权限面板（`src/permission-dock.js`）显式切换。授权包含 id、owner、expiry 和匹配已解析 command/executable/cwd/environment 的 `commandSha256`；启动前持久化消耗授权，不能重用。模型参数不能授予权限。仅传递允许的已配置环境变量，不继承完整父进程环境。Receipt 显示 `accessMode`、`sandboxed` 和未观察的副作用。

BYOA CLI 适配器（`claude-code`、`codex`、`opencode`、`gemini-cli`）通过 Apps Center（`adapter-registry.js`）探测本地二进制，且从不通过 `cmd.exe` 启动：无法解析到实际程序的批处理 shim 会以 `BYOA_UNSAFE_SHIM` 拒绝。每次运行都可在其 worktree 中直接编辑文件而无需确认：Claude Code 使用 `--permission-mode acceptEdits`，Codex 使用 `--sandbox workspace-write`，Gemini CLI 使用 `--approval-mode auto_edit`；Antigravity 遵循自身的设置。其他权限保持用户在该 CLI 中的配置。MCP/ACP/browser/GUI/remote dispatcher adapters 仍返回 `NOT_IMPLEMENTED`。

OpenCode worker 只能在自己的目录中读取、搜索和编辑文件。shell、MCP 服务器、网络访问和自动化均被禁止；项目自带的 OpenCode 配置也不会加载，因为它可以解除这些限制。worker 使用 bridge 自己的配置目录（`AXIO_OPENCODE_CONFIG_DIR`，默认 `<AXIO_HOME>/opencode-worker`），因此不会加载用户的全局配置、插件和 MCP 服务器；设为空则使用用户自己的 OpenCode 配置。worker 结束后仍会运行 verify plan。`AXIO_OPENCODE_SHELL=1` 会开启 shell；其中的命令拥有你的全部文件访问权限，因此只应用于你信任的目标和仓库。其他 CLI 的限制由它们自己决定。CLI worker 不会收到 `AXIO_*` 变量或疑似密钥的变量，但用于自身登录的密钥除外。

OpenCode 可以访问你登录过的所有提供方，包括按量付费的提供方，因此 bridge 在其上只运行 OpenCode Go 和 OpenCode 自己的 `-free` 模型（`opencode-go/*`、`opencode/*-free`）。该限制覆盖 worker、规划、Discuss 和备用模型。指定其他模型的任务会在 CLI 启动前以 `BYOA_MODEL_NOT_ALLOWED` 阻塞，Web UI 的模型建议也不会列出这些模型。`AXIO_<AGENT>_ALLOWED_MODELS` 可替换某个 CLI 的列表；其他 CLI 在你设置之前没有限制。

当 CLI 模型拒绝一次运行（`MODEL_REFUSED`）时，任务会按 operator 配置的有序备用列表 `AXIO_<AGENT>_FALLBACK_MODELS`（逗号分隔；OpenCode 默认使用其他免费模型；设为空则禁用备用）依次换下一个模型重试。在条目前加 `paid:` 并设置 `AXIO_MODEL_FALLBACK_ALLOW_PAID=1` 才允许付费模型；否则跳过付费条目。备用模型也必须是允许的模型。`spec.fallbackModels` 可以缩小列表，模型生成的计划不能设置它。每次切换都写入 journal（`axio.task.model.fallback`），且不消耗新的任务 attempt。

当 OpenCode 报告配额错误（`provider.go-limit`、`provider.go-active`、`provider.free-limit` 等），或模型需要等待超过 5 分钟时，该次运行视为被拒绝。此后 bridge 会优先使用其他模型，直到提供方给出的时间；没有给出时间则为 30 分钟（速率限制为 1 分钟），最长不超过 6 小时。套餐用尽时覆盖该提供方的所有模型，`provider.go-active` 覆盖所有 `-free` 模型，其他拒绝只覆盖单个模型。冷却状态由所有任务共享，重启后仍然有效（`axio.model.cooldown`）。如果所有允许的模型都在冷却，任务仍会尝试一次自己的模型。Web UI 会在 Swarm 设置和任务的 worker 列表下方显示配额用尽的模型及下次尝试的时间。

在 Web UI 中，Swarm 默认把任务交给 OpenCode，除非你选择其他目标 CLI；OpenCode 不可用时使用原生 worker。目标先由 Leader 模型规划；Leader 缺失或失败时，由目标 CLI 在项目之外的空目录中规划。worker 在 worker pool 上运行，未选择 pool 时在目标 CLI 上运行。未指定 `preferredAgent` 的 API 调用仍按上文路由。

设置 `AXIO_JEV_ROUTER=1` 后，规划器会请 Jev 为每个 part 从计划模型池中选择一个模型；简单 part 可交给免费模型，复杂 part 交给更强的 Go 模型。默认使用 System One 端点上 OpenCode 的免费 `jev-1.13-free`；如需 Go 计费版本（`billing_source: go`，需为工作区启用模型访问），设置 `AXIO_JEV_URL=https://opencode.ai/inference/go/systemone/v1/systemone`，并将 `AXIO_JEV_MODEL` 设为 Go 模型（如 `jev-1.16`）。密钥依次读取 `AXIO_JEV_API_KEY`、`OPENCODE_API_KEY`、`OPENCODE_GO_KEY`。Jev 是决策模型：只返回选择，不写代码也不做审查；`opencode models` 和聊天选择器不列出 Jev。Jev 只会收到该 part 能运行的模型：归 CLI 执行的 part 只能选池中的 `byoa:` 条目，且须在该 CLI 允许的模型范围内，不会分到 NIM 模型；只有一个选项的 part 不会询问。任何 429、超时、HTTP 错误或无效回答都保留规划器的确定性分配，显式 `parts[]` 的 goal 不会被重路由。

## 配置与传输

| 变量 | 含义 |
|---|---|
| `AXIO_HOME` | 隔离的 bridge home：日志、检查点、token 和写锁 |
| `AXIO_BRIDGE_PORT` | Loopback 命令监听器；`0` 请求 OS 分配端口，并记入 plugin.log |
| `AXIO_ORCHESTRATOR` | 设为 `0` 时以直连模式运行，不启动编排桥接引擎 |
| `AXIO_SIDECAR` | 设为 `1` 时启用 Rust sidecar IPC 运行时（`native/sidecar`） |
| `AXIO_WORKSPACE_MODE` | `shared`（默认）或 `worktree`（每任务 Git worktree 并发隔离） |
| `AXIO_REVIEWER_MODE` | `deterministic`（默认）或 `deterministic+llm`（二层 fail-closed LLM 审查） |
| `AXIO_REVIEWER_MODEL` | 二层 LLM 审查器模型；默认 `z-ai/glm-5.3-flash`；必须与任务模型不同 |
| `AXIO_JEV_ROUTER` | `1` 时由 Jev 为每个规划 part 从池中选择模型；默认关闭；失败时保留规划器分配 |
| `AXIO_JEV_URL` | Jev 路由的 System One 端点；默认 `https://opencode.ai/inference/systemone/v1/systemone`；Go 计费用 `https://opencode.ai/inference/go/systemone/v1/systemone` |
| `AXIO_JEV_MODEL` | Jev 路由使用的模型；默认 `jev-1.13-free`（免费）；Go 模型（如 `jev-1.16`）需要 Go 端点并开启工作区模型访问 |
| `AXIO_JEV_API_KEY` | Jev 路由密钥；回退依次为 `OPENCODE_API_KEY`、`OPENCODE_GO_KEY` |
| `AXIO_JEV_TIMEOUT_MS` | Jev 路由单次请求超时；默认 8000 |
| `AXIO_VERIFY_VITEST` | `1` 时在验证阶段运行 worker 声明的 Vitest 文件；part 的 `spec.verify.vitest` 可覆盖；默认关闭，因为这些代码以你的权限运行 |
| `AXIO_VERIFY_TYPES` | `1` 时在验证阶段对 worker 声明的 TypeScript 文件做类型检查；part 的 `spec.verify.types` 可覆盖；默认关闭，因为每个任务会多运行一次完整的 `tsc` |
| `AXIO_DISPATCHER_MODEL` | `axio-dispatcher` 默认 NIM 模型（可通过 `spec.dispatcher.model` 按任务覆盖） |
| `AXIO_CORE_API_KEY` | `axio-dispatcher`、`axio-core` executor 与 LLM reviewer 的 NIM 模型 key；未设置时回退到 `NENE_KEY_NVIDIA` |
| `AXIO_WORK_ROOT`, `AXIO_DSH_WORK` | 运行目录和工作区 |
| `AXIO_SCRATCH_ROOT` | 授予的 scratch 根目录，不是通用平台 TEMP |
| `AXIO_DSH_HOME`, `AXIO_AGENTS_HOME` | 隔离的 worker homes；启动器把 DSH worker 放在 `<bridge home>/dsh-worker`，而 web shell 保留自己的 `DSH_HOME`；无效或缺失时在启动前阻止 |
| `AXIO_CLI_ENTRY`, `AXIO_PATCH_FILE` | 已构建 CLI 和 worker profile overlay；解析到 NIM 密钥时启动器写入 `<bridge home>/dsh-worker.patch.yml` 并把 `AXIO_PATCH_FILE` 指向它（无密钥时为空，因此 `dsh-agent-loop` 探测为 OFFLINE） |
| `AXIO_MAX_WORKERS` | 正整数 worker 上限，默认 2；你设置的值不会被提高 |
| `AXIO_BYOA_TIMEOUT_MS` | 单次 BYOA CLI 运行的时长上限（ms），默认 1800000（30 分钟） |
| `AXIO_OPENCODE_MODEL` | 未指定模型的 OpenCode 任务所用模型，默认 `opencode/deepseek-v4.1-flash-free`；设为空则由 OpenCode 自身设置决定，此时还需设置 `AXIO_OPENCODE_ALLOWED_MODELS=*` |
| `AXIO_<AGENT>_ALLOWED_MODELS` | 该 CLI 可以运行的模型（逗号分隔），`*` 匹配任意字符；OpenCode 默认为 `opencode-go/*,opencode/*-free`，其他 CLI 默认无限制；单独的 `*` 允许所有模型，设为空则保持默认 |
| `AXIO_OPENCODE_SHELL` | 设为 `1` 时为 OpenCode worker 开启 shell，它可以访问 worktree 之外的文件；默认关闭 |
| `AXIO_OPENCODE_CONFIG_DIR` | OpenCode worker 的配置目录，默认 `<AXIO_HOME>/opencode-worker`；设为空则使用用户自己的 OpenCode 配置 |
| `AXIO_<AGENT>_FALLBACK_MODELS` | `MODEL_REFUSED` 时按顺序尝试的备用模型（逗号分隔）；`paid:` 前缀表示付费模型；OpenCode 默认使用其他免费模型；设为空则禁用 |
| `AXIO_MODEL_FALLBACK_ALLOW_PAID` | 设为 `1` 才允许使用 `paid:` 标记的备用模型 |
| `AXIO_DISCUSS_TURN_TIMEOUT_MS` | Discuss 单个回合的时长上限（ms），默认 120000 |
| `AXIO_DISCUSS_SYNTHESIZER` | 撰写纪要的参与者：`claude-code`（默认）或 `opencode` |
| `AXIO_DISCUSS_<PARTICIPANT>_MODEL` | 可选覆盖 Discuss 参与者的模型（`AXIO_DISCUSS_OPENCODE_MODEL`、`AXIO_DISCUSS_CLAUDE_CODE_MODEL`） |
| `AXIO_BYOA_ENV_ALLOW` | 允许传给 CLI worker 的疑似密钥变量名，以逗号分隔；`AXIO_*` 变量始终不会传递 |
| `AXIO_DSH_TIMEOUT_MS` | 单次 `dsh-agent-loop` worker 运行的时长上限（ms），默认等于 `AXIO_BYOA_TIMEOUT_MS`；超时会终止进程树并记录超时原因 |
| `AXIO_POLICY_MODE`, `AXIO_POLICY_EXTRA_ROOTS` | 已声明写入检查，不是任意 CLI 隔离 |
| `AXIO_BRIDGE_TOKEN` | 命令 token 覆盖值；不得打印到日志 |
| `AXIO_PROMPT_TOKEN_BUDGET` | 组装后的 dispatcher system prompt 预估 token 预算；超预算的 run 在首次模型调用前停止（`prompt-budget`），默认 32768 |
| `AXIO_TOOL_TIMEOUT_MAX_MS` | bridge 对 model 在 `cli_run` 上请求的单次 `timeoutMs` 的硬上限（ms）；超上限的请求在 spawn 任何进程前 fail-closed 拒绝，默认 300000 |
| `AXIO_GOAL_HANDLER_TIMEOUT_MS` | `POST /goal` 与 `POST /plan` 的 handler 预算（它们通过 NIM 运行 AI Auto-Planner，耗时 16-30s+）；其他路由沿用 `AXIO_HTTP_HANDLER_TIMEOUT_MS`，默认 120000 |
| `AXIO_PLANNER_TIMEOUT_MS` | planner 的总时间：所选模型使用其中三分之二，剩余时间交给一个快速模型重试一次，因此失败会在 goal handler 预算内返回 422/503，默认 90000 |
| `AXIO_VERIFY_BROWSER_TIMEOUT_MS` | `html-runtime-smoke` 校验的 Chromium 预算；12s 在全量套件负载下证明过紧，默认 30000 |

本地从仓库根目录通过 `node scripts/start-axioren.mjs` 直接拉起产品 web shell（DSH web composition + bridge，home bền）。

Discuss 模式在规划前运行 OpenCode 与 Claude Code 之间的有限讨论：最多两名参与者，1-3 轮（默认 2 轮），每个回合使用新会话和空临时目录，并禁用文件与 shell 工具。所有状态变更都通过 command plane（`discuss.start`、`discuss.stop`、带 fence 的 `discuss.turn.append`、`discuss.approve`）和规范的 `axio.discuss.*` journal 事件；`GET /discussions` 列出讨论。汇总者写出结构化纪要，必须由用户批准；批准不会自动创建 goal，重启中断的讨论标记为 `interrupted`。

命令 endpoint 使用每个 home 独立的 Bearer token、Host/Origin/CSRF 检查，且不提供 wildcard CORS。UI 通过 host authentication 读取 same-origin `/axio-bridge/*`，不从 localStorage 猜测端口。读取路由包括 health、projection、events、discussions 和 orchestration/replay。Same-origin POST 仅限 `/goal`、`/plan`、`/command`、`/swarm/message`、`/projects/select` 和 `/tasks/:id/discard`，其他写入返回 405。Discard 会删除任务的 worktree 与分支；任务仍在运行时返回 409。已认证的监听器是独立的。

在创建 engine/timer/writer 前解析认证。禁用插件会停止接收任务，排空操作和自有进程，然后关闭 server/writer。executor 仅终止自己创建的 child handles，不终止任意 PID。所有编排均通过本地 `dsh-agent-loop`、`axio-dispatcher` 与可选 Rust sidecar 运行，不依赖外部编排守护进程。

## 测试与证据范围

在包目录运行 `pnpm test`。入口使用 Node discovery，并可在当前 Windows/Node 环境运行。测试覆盖 admission/DAG、canonical journal、进程崩溃窗口、工作区范围、grants、auth、生命周期、恢复、projection 和 replay。编排类 Vitest 套件（`npx vitest run --config vitest.config.mts --root .`，8 个 spec 共 26 个测试）覆盖 R4-R10 契约，包括 `tests/swarm-soak.spec.js` 中的真实仓库 swarm 浸泡测试。真实多模型 NIM Swarm Auto-Pilot 验证（`scripts/live-nim-swarm-autopilot.mjs`）在存在 `AXIO_CORE_API_KEY`（优先）或 `NENE_KEY_NVIDIA` 时运行；Playwright E2E 与桌面端验收另行验证。真实运行验收及 JEV-R-008 与测试 fixture 分开保存。

faux adapter 调用真实 DSH tools，但不是 model-live。已有 NIM matrix/T11/T12/T14 证据不证明 host 已集成 NIM reviewer、budget、role registry 或 streaming。EXE/Electron/GUI 远程控制、Tailscale、Telegram 和 Discord 仍是计划能力，需单独验收。

[升级指南](../../docs/upgrade-guide/v0.2.2-rc.3/axioren-bridge-remediation/guide.zh.md) 说明 admission、日志、清单和 CLI 权限变更，不将历史失败证据改写为 PASS。

## Dispatcher 运行标识

`axio.dispatcher.run` 日志事件记录配置的供应商与模型、实测用量、轮次、工具调用、停止原因和错误。Board 任务详情与 Members 读取重建后的投影；Replay 只在该运行事件之后显示这些字段。缺少标识的历史运行保持未知。当前 NIM 适配器使用非流式响应，支持超时、有界重试和熔断；尚未启用流式输出与模型发现。 连续三次超时、网络错误、429 或 5xx 响应后，会停止调用该模型 60 秒，之后的下一次调用重新试探。

## 执行循环所有权 — 范围限制

每个执行 attempt 在结构上和 journal 中都强制实施唯一的权威 loop owner：`AgentExecutionAdapter` 拒绝在存活 attempt 上第二次启动（`LoopOwnerError`），engine 在每次运行前后写入 `axio.task.loop.owner` 的 open/close 事件对，命令平面拒绝并发写入者（fencing/lease 测试 AC1-AC4）。记录的 journal 中没有任何 attempt 同时拥有两个 open owner。

尚未统一的是：`axio-dispatcher` executor 在进程内运行自己的模型/工具循环（`ToolDispatcher.runLoop`），与 `dsh-agent-loop` executor worker 运行的 DSH `AgentLoop` 服务并列。将 dispatcher 的模型调用路由到共享 AgentLoop 服务——使所有 executor 路径汇聚到同一个 loop 实现——仍是未完成的架构工作（ARCH-01）。在此之前，两条路径保持相同的 ownership 契约和同一个 single-writer journal，但它们是两个 loop 实现。dispatcher 路径仍不支持 streaming 与实时用量信号（见 capability 声明）；活模型验收（ARCH-07）仍受凭据阻塞。

Direct 在会话标题区提供模式切换。Orchestrate 操作选择现有 AXIOREN 工作区面板；返回 Direct 时选择现有 Conversation，不创建新会话。

## 编排加固（v1.0.0-rc1 及后续）

无模型密钥即可做无头混沌验证：`node scripts/chaos-gate.mjs` 运行 T1-T5 场景（日志缺口、过期围栏、崩溃窗口、gate 冲突、重复 resolve）并输出 GO/NO-GO，证据保存在 `audit/` 下。

启用 `autoCheckpoint` 时，settle、verify 和 review 每个节点都会提交持久的 `axio.task.checkpoint`；验证声明是持久的 journal 事件（`axio.task.verify.started`/`axio.task.verify.abandoned`），以 `bootSeq` 作为围栏，重启既不会重跑已完成的节点，也不会对存活节点重复验证。

dispatcher 提示词由有序 section 组装（`src/prompt-sections.js`）；组装后的 system prompt 按 `AXIO_PROMPT_TOKEN_BUDGET`（默认 32768 预估 token）计量，超预算的 run 在首次模型调用前停止（`prompt-budget`，fail-closed）。每个 verdict 变迁发出一个聚合 `axio.run.eval` 事件，并折叠进 `goal.eval`。

设置 `spec.dispatcher.architect: true` 时，dispatcher 在 editor 工具循环之前先做一次无工具的模型调用；计划注入 `ARCHITECT_PLAN` 提示词 section，并记录为持久的 `axio.task.architect.plan` 事件；计划失败或为空则停止运行（`architect-plan-failed`），不做静默回退。

`tests/swarm-soak.spec.js` 在真实的临时 Git 仓库上做压力浸泡：4 个 goal × 2 个任务在并行 worktree 中运行，共享路径触发真实的 `answer_conflict` gate，首个 resolution 生效（过期的第二次 resolve 返回 409 并带 `currentHeadSeq`），合并写入不丢字段，逐 goal 的 verdict 与 eval 正确，journal 可从磁盘重放。

worker 可以在每次 `cli_run` 调用上指定 `timeoutMs`，但受 bridge 硬上限 `AXIO_TOOL_TIMEOUT_MAX_MS` 约束（默认 300000 ms，单次默认 30000 ms）；超上限的请求在 spawn 任何进程前被拒绝，且拒绝信息会写明当前上限值，model 无需猜测递减。每条 `cli_run` 结果都带上实际生效的 `timeoutMs` 与实测 `elapsedMs`，model 在下一条 tool result 里就能看到自己命令的真实耗时；每个 dispatcher turn 还会额外记录遥测——`axio.dispatcher.run` 中的 `turnTelemetry` 与每条 receipt 的 `elapsedMs`——供审计与重放。
