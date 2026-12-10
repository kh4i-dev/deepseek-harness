---
kind: upgrade-guide
description: "模型可见与用户可见的产品命名由 DeepSeek Harness（DSH）改为 Axioren，覆盖提示词、运行时上下文、工具文本与错误信息；按旧名称做精确字符串匹配会失效。"
---
# 提示词、工具文本与错误信息中的产品命名改为 Axioren

[English](guide.md) | 中文

## 变更

本次分叉将产品身份从 DeepSeek Harness（DSH）更名为 Axioren，覆盖所有模型可见与用户可见的文本；引擎层的技术名称保持不变：`dsh` CLI、`DSH_*` 环境变量、`engines.dsh`、`@deepseek-ai/dsh-*` 包名与 `subagent_dsh_sdk` 工具名均未改动。

内嵌产品名的文本措辞随之变化，按旧名称精确匹配的地方会观察到破坏：

- 系统提示词开头为 `You are an AI agent powered by Axioren.`，取代 `You are an AI agent powered by DeepSeek Harness.`。
- 运行时上下文读作 `Current Axioren file policy: ...` 与 `the Axioren file sandbox ...`，取代 DSH 措辞，并以 `the Axioren implementation checkout` 与 `the Axioren Web GUI` 命名。
- 工具文本变化：`plugin_manager` 的下一步为 `Tell the user to restart Axioren to apply this change`，技能目录以 Axioren 描述产品。
- 错误与诊断信息变化：`the Axioren Host is running <platform>`、`must declare a public bundle at Axioren version <version>`、`Cannot approve Axioren <version>: this application runs Axioren <version>`、`Subagent failure (provider: Axioren SDK; ...)`、`no Axioren version satisfies the Axioren range: ...`。
- 插件展示元数据变化：inspector profile 描述与 SDK 子智能体后端标题改用 Axioren。

Session 日志、SQLite 存储与配置的格式不变；没有任何持久化数据被重命名。

## 迁移

1. 将 SDK 客户端、ACP 适配器、审查脚本与提示词中按旧句子的精确匹配更新为上文新措辞。若匹配只需要识别该条件，优先匹配稳定记号（分区名 `sandbox:policy`、工具名、错误码），而不是整句。
2. 在你的集成中搜索旧句子——`DeepSeek Harness`、`DSH file policy`、`restart DSH`、`provider: DSH SDK`——替换其中属于产品命名的命中；变更一节列出的技术记号保持原样。
3. 确认方式：对升级后的运行时执行一轮对话，检查请求的系统提示词与一条 `plugin_manager` 结果：二者均以 Axioren 命名，且持久化 Session 格式与工具名不变。
