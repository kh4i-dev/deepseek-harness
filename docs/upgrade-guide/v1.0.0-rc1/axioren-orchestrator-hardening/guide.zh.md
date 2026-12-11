---
kind: upgrade-guide
description: "AXIOREN 编排器 v1.0.0-rc1 新增 fail-loud 的 dispatcher 提示词 token 预算（AXIO_PROMPT_TOKEN_BUDGET）、每次运行的 eval 事件、可选的 architect/editor 规划、持久的 verify 声明与逐节点 checkpoint，以及无头混沌门禁；组装后的 system prompt 超预算时，run 现在会在首次模型调用前停止，而不再继续执行。"
---
# v1.0.0-rc1 中的 AXIOREN 编排器加固

[English](guide.md) | 中文

## 变更内容

编排桥接器（`extensions/jev-hub-bridge`）新增以下外部可见行为；持久化 journal 格式新增事件类型，但现有事件类型的含义不变。

- dispatcher 提示词由有序 section 组装，并按 `AXIO_PROMPT_TOKEN_BUDGET`（预估 token，默认 32768）计量。组装后的 system prompt 超预算时，run 在首次模型调用前以 `stoppedBy: 'prompt-budget'` 停止，任务变为 `blocked`；此前这类 run 会继续执行。
- 每次 goal verdict 变迁发出一个聚合 `axio.run.eval` journal 事件（按状态统计的任务数、repairs、attempts、dispatches、gates、token 用量），并折叠进 `goal.eval` 投影。
- `spec.dispatcher.architect: true` 使 dispatcher 在 editor 工具循环之前发出一次无工具的模型调用；计划注入 `ARCHITECT_PLAN` 提示词 section，并记录为 `axio.task.architect.plan`。计划失败或为空时，run 以 `stoppedBy: 'architect-plan-failed'` 停止，不做静默回退。
- 验证声明持久化：`axio.task.verify.started`/`axio.task.verify.abandoned` 取代进程内 claim 集合，以 `bootSeq` 作为围栏；启用 `autoCheckpoint` 时，settle/verify/review 会提交 `axio.task.checkpoint` 条目。
- 对已 resolve 的 gate 再次 resolve 返回 HTTP 409，并带 `currentHeadSeq` 字段，使过期调用方能识别自身已过期。
- `node scripts/chaos-gate.mjs` 无需模型密钥即可运行无头混沌场景 T1-T5（日志缺口、过期围栏、崩溃窗口、gate 冲突、重复 resolve）并输出 GO/NO-GO；`tests/swarm-soak.spec.js` 在真实临时 Git 仓库上浸泡 4 个 goal × 2 个任务，含真实的 `answer_conflict` gate。

## 迁移步骤

1. 如果你的集成按 `stoppedBy` 或任务 `statusReason` 做匹配，请补充 `prompt-budget` 与 `architect-plan-failed`。此前能成功的超大提示词 run 现在会提前停止；只有在查清提示词为何过大之后，才考虑调高 `AXIO_PROMPT_TOKEN_BUDGET`。
2. 如果你消费 gate resolve 响应，请在 409 响应中读取 `currentHeadSeq`，将自身请求视为过期，不要盲目重试。
3. journal 读取方必须容忍新的事件类型（`axio.run.eval`、`axio.task.architect.plan`、`axio.task.verify.started`/`axio.task.verify.abandoned`、`axio.task.checkpoint`、`axio.task.side_effect.replanned`、`axio.task.workspace.gc_skipped`）；现有安全 reader 会忽略未知事件类型，因此 replay 无需迁移。
4. 验证方式：运行 `node scripts/chaos-gate.mjs`（预期 GO，无需密钥），并在 `extensions/jev-hub-bridge` 内运行 `npx vitest run --config vitest.config.mts --root .`（预期 26/26）。
