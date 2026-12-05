# jev-hub-bridge — 实验性 AXIOREN 编排

[English](README.md) | 中文

此外部 Cordis 桥接器通过 HTTP 接收目标，选择 Hub REST 或 DSH headless，验证任务结果并提供 Board/Members/Graph/Replay 视图。[路线图](../../ROADMAP.md) 定义验收范围；此包不是完整的桌面控制平台。

## 编排工作区

在挂载桥接器的 Web profile 中，从侧栏打开 **AXIOREN Orchestrate**。Work 显示目标表单。顶部汇总显示实时目标和任务数量，Board 支持从可聚焦的任务标题打开证据详情。Board、Graph、Review、Agents、Replay 和 Apps 显示桥接器数据，详情栏提供任务详情和调度控制。**Open Direct chat** 返回当前会话。Graph 支持缩放、适应画布、鼠标平移，并可按 Enter 或空格打开工作节点详情。依赖关系在同一目标的任务之间解析。受监督的停止会等待所拥有的工作进程退出，再结束任务。缺失数据以 UNKNOWN 呈现而不做猜测，所有界面读取主题 token，浅色与深色均保持正确。

## 任务接收与调度

`POST /goal` 接收 `text`、可选 `goalId` 和 `parts[]`。每个 part 有唯一 `name`、`complexity`、`spec` 和可选 `dependsOn`。在事件或进程之前验证定义、重复名称、缺失依赖和循环；无效请求返回 HTTP 422。已有 goalId 返回 HTTP 409，不重新执行任务。

所有前置任务必须为 `done` 且 verdict 为 `verified`，任务才能调度。失败、阻止或取消的前置任务会阻止下游。`AXIO_MAX_WORKERS` 是正整数，默认 2。独立任务可以在此上限内并行；共用工作区的 DSH 任务串行执行，确保清单能够归属变更。

调用方提供 parts；桥接器不自动将文本拆解为计划。当前规则将多步骤验证/DAG 工作交给 Hub，将 focused/trivial 工作交给 DSH。Hub 拥有委托运行内部的 DAG、验证、审查和预算。仅有 dispatcher 或 NIM helper 源码或驱动，不代表产品集成完成。

## 事件日志与恢复

`<AXIO_HOME>/events.jsonl` 是规范数据。`state.json` 是检查点，启动时从日志重建，即使快照存在或损坏也如此。追加在检查点前执行 fsync。序列缺口、无效 JSON 和冲突的重复序列会以结构化错误阻止恢复；不会丢弃事件来制造 PASS。

`writer.sqlite` 在桥接器生命周期中持有独占 SQLite 写事务。进程死亡时 OS 释放锁；不从旧锁文件中的 PID 推断所有权。不要在同一 home 运行两个桥接器。只有监控、在途操作和自有工作进程均停止后才释放写入所有权。

接收任务时，在调度前用一个事件记录完整 goal/tasks。每次 DSH attempt 先记录 spawn intent，再记录启动后的 PID 和 attempt 标识。attempt 不匹配或新 executor 不拥有的工作进程仍存活时，工作区被隔离且任务 BLOCKED，不自动重试。隔离状态持久保存；owner 必须检查进程及副作用后再使用干净工作区，不能删除证据来解锁。

在 `verifying` 重启时，使用已记录基线重新验证，不重复写入。仅在原始清单完整、没有未声明变更且旧进程死亡时重试。哈希匹配则先协调 acknowledgment 再验证；不匹配或结果未知则 BLOCKED。重试和 reviewer repair 都有上限。

## 工作区审查

启动前，桥接器清点 DSH 工作区所有文件，排除 `.git` 管理数据。执行后检测新建、修改、删除和重命名文件，包括 tracked/untracked 文件。reviewer 接收完整变更集、验证和已声明 artifact diff。额外变更、缺少清单或不能安全观察的 link/junction 均不能 APPROVE。

缺少基线的旧任务不能以执行后的文件系统替换原始基线。运行期间，共享工作区不得有外部写入者。清单只观察文件，不是 OS 沙箱。工作区之外及后代进程的未观察副作用保持 UNKNOWN。

默认 reviewer 是确定性实现。已声明文件内容错误可触发有上限的修复；缺失清单或范围外变更不能。模型声明不是验证证据。手动验证不能批准仍存活的工作进程，也不能对同一任务并发执行两次。

## CLI 执行权限

`src/dispatcher/cli-capability.js` 默认采用 `executionMode: 'restricted'`，返回 `UNSUPPORTED_CONTAINMENT` 且不启动进程，因为不存在真正的隔离提供者。cwd 或 basename 白名单不能限制程序的文件系统权限。

完整访问是原生权限，`sandboxed: false`。可信调用方必须配置可执行文件绝对路径/SHA-256、`authorizeFullAccess`、绝对 `grantHome` 和审计回调。授权包含 id、owner、expiry 和匹配已解析 command/executable/cwd/environment 的 `commandSha256`；启动前持久化消耗授权，不能重用。模型参数不能授予权限。仅传递允许的已配置环境变量，不继承完整父进程环境。Receipt 显示 `accessMode`、`sandboxed` 和未观察的副作用。

AXIOREN 尚无 Full Access UI 开关。不要将 adapter 描述为已完成的产品流程。MCP/ACP/browser/GUI/remote dispatcher adapters 仍返回 `NOT_IMPLEMENTED`。

## 配置与传输

| 变量 | 含义 |
|---|---|
| `AXIO_HOME` | 隔离的 bridge home：日志、检查点、token 和写锁 |
| `AXIO_BRIDGE_PORT` | Loopback 命令监听器；`0` 请求 OS 分配端口，并记入 plugin.log |
| `AXIO_ORCHESTRATOR` | 设为 `0` 时以直连模式运行，不启动编排桥接引擎 |
| `AXIO_SIDECAR` | 设为 `1` 时启用 Rust sidecar IPC 运行时 |
| `AXIO_WORK_ROOT`, `AXIO_DSH_WORK` | 运行目录和工作区 |
| `AXIO_SCRATCH_ROOT` | 授予的 scratch 根目录，不是通用平台 TEMP |
| `AXIO_DSH_HOME`, `AXIO_AGENTS_HOME` | 隔离的 worker homes；无效或缺失时在启动前阻止 |
| `AXIO_CLI_ENTRY`, `AXIO_PATCH_FILE` | 已构建 CLI 和 worker profile overlay |
| `AXIO_MAX_WORKERS` | 正整数 worker 上限，默认 2 |
| `AXIO_POLICY_MODE`, `AXIO_POLICY_EXTRA_ROOTS` | 已声明写入检查，不是任意 CLI 隔离 |
| `AXIO_BRIDGE_TOKEN` | 命令 token 覆盖值；不得打印到日志 |

命令 endpoint 使用每个 home 独立的 Bearer token、Host/Origin/CSRF 检查，且不提供 wildcard CORS。UI 通过 host authentication 读取 same-origin `/axio-bridge/*`，不从 localStorage 猜测端口。读取路由包括 health、projection、events 和 orchestration/replay。Same-origin POST 被拒绝；已认证的命令 POST 使用独立监听器。

在创建 engine/timer/writer 前解析认证。禁用插件会停止接收任务，排空操作和自有进程，然后关闭 server/writer。executor 仅终止自己创建的 child handles，不终止任意 PID。所有编排均通过本地 `dsh-agent-loop`、`axio-dispatcher` 与可选 Rust sidecar 运行，不依赖外部编排守护进程。

## 测试与证据范围

在包目录运行 `pnpm test`。入口使用 Node discovery，并可在当前 Windows/Node 环境运行。测试覆盖 admission/DAG、canonical journal、进程崩溃窗口、工作区范围、grants、auth、生命周期、恢复、projection 和 replay。真实运行验收及 JEV-R-008 与测试 fixture 分开保存。

faux adapter 调用真实 DSH tools，但不是 model-live。已有 NIM matrix/T11/T12/T14 证据不证明 host 已集成 NIM reviewer、budget、role registry 或 streaming。EXE/Electron/GUI 远程控制、Tailscale、Telegram 和 Discord 仍是计划能力，需单独验收。

[升级指南](../../docs/upgrade-guide/v0.2.2-rc.3/axioren-bridge-remediation/guide.zh.md) 说明 admission、日志、清单和 CLI 权限变更，不将历史失败证据改写为 PASS。

## Dispatcher 运行标识

`axio.dispatcher.run` 日志事件记录配置的供应商与模型、实测用量、轮次、工具调用、停止原因和错误。Board 任务详情与 Members 读取重建后的投影；Replay 只在该运行事件之后显示这些字段。缺少标识的历史运行保持未知。当前 NIM 适配器使用非流式响应，支持超时、有界重试和熔断；尚未启用流式输出与模型发现。

Direct 在会话标题区提供模式切换。Orchestrate 操作选择现有 AXIOREN 工作区面板；返回 Direct 时选择现有 Conversation，不创建新会话。
