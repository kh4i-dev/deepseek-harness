---
description: "在模型请求持续失败后，把 Session 的模型路由切换到配置的备用模型，让工作无需手动重选模型即可继续。"
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-failover

[English](README.md) | 中文

## Summary

挂载本插件后，当某个 Session 的模型请求持续失败时，会自动切换到配置的备用模型。你可以按失败路由配置有序的备用链，以及允许切换的失败码——配额耗尽、供应商故障，或部署自定义的任何错误码。当下游恢复策略放弃重试后，插件把下一个备用路由持久记录为 Session 的选择，并在同一 turn 内用它重试失败的请求；只重发请求本身，绝不重放已完成工具调用的 turn。之后的 step 附带标准的模型切换提示。

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

在 profile 中加入插件行，并至少配置一条 failover 链及其允许的失败码。

### When to choose it

当组合中的 agent loop 运行在一个可能持续失败的路由上、而另一条已配置路由可以接手工作时选择它——例如主路由配额耗尽、供应商事故或容量不足。若所有请求必须停留在同一模型路由上则不要使用：failover 会把 Session 移到另一个模型，其后的回答来自该模型。与 `dsh-llm-retry` 搭配使用：由它先在同一路由上重试瞬时故障。

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-llm-retry'
- name: '@deepseek-ai/dsh-llm-failover'
  config:
    codes: ['QUOTA', 'SERVER', 'TIMEOUT']
    routes:
      - from: { provider: deepseek-official, model: deepseek-v4-flash }
        to:
          - { provider: nim, model: glm-5.3-flash }
          - { provider: nim, model: nemotron-3.5-lightning-30b-a3b }
```

| Field | Default | Meaning |
|---|---|---|
| `routes` | `required` | 每条失败路由一项：`from` 精确命名失败的 provider/model；`to` 按顺序列出链上推进的备用路由。 |
| `codes` | `required` | 允许切换路由的失败码；不在集合内的错误码按原样结束 turn。 |

生成的[配置目录](../../../docs/config-catalog.zh.md#deepseek-aidsh-llm-failover)是所有可接受字段的穷尽来源。

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals - click to expand</summary>

插件监听 agent loop 的 `agent/request-error` 瀑布。它先等待下游恢复的裁决并尊重下游的 `retry` 决定，因此 `dsh-llm-retry` 的同路由瞬时重试保持原路由。当下游放弃且失败码在 `codes` 内时，插件从 model-selection 投影读取 Session 当前路由，找到链上其后的条目，并通过 agent 的 `model.select()` 持久记录该选择——与模型选择器使用的是同一接缝。随后插件返回携带新选择的 retry 动作：循环在同一 turn 内按该路由重新准备 step 的请求，且持久选择在崩溃与恢复后仍然保留。选择折叠在下一个 step 的历史旁加入模型切换提示。

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数插件：配置校验、链解析与瀑布监听 |
| [`tests/failover.spec.ts`](tests/failover.spec.ts) | 桩 agent 的分支驱动与真实 agent-loop 组合测试 |

### Chain resolution

链是 `[from, ...to]`；下一个路由是失败请求所用条目的后一项，链耗尽后放弃，turn 保持失败。手动选择模型会自然重置位置：选择器写下的路由就是下次失败匹配的起点。

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [dsh-llm-retry](../llm-retry/README.zh.md) - 同一扩展点上的重试执行器，本插件在它之后让位。
- [dsh-llm service](../llm/README.zh.md) - 发生 failover 的 provider 无关服务。
- [Model selection projection](../../core/agent/README.zh.md) - 本插件写入的持久选择状态与切换提示。

-----

<a id="model-experience"></a>
## Model Experience

### Model-route failover

#### What the model sees

重试请求在备用路由上运行；工具、历史与上下文完全按备用路由的适配器配置组装，重试的 step 本身不新增内容。切换通过模型选择器写入的同一个 `model/selection` 事件持久记录，重试之后的下一个 step 携带标准模型切换提示，说明其上的 turn 由旧路由生成。

#### Token effect

失败的请求照常计费。重试请求按备用路由计费，之后的 step 在该路由的计费口径下重读历史；切换提示增加一条短的用户消息。

#### KV Cache effect

备用路由是不同的供应商请求身份，该路由上的供应商侧缓存重新开始；持久化的 Session 历史本身不变。

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

这些限制划定 failover 的边界与未来工作的起点。

- **备用链耗尽后 turn 保持失败** - 当每一条备用路由也都失败时，turn 保持失败；failover 只沿配置的链重试，不会超出它。
- **失败码必须显式配置** - 插件只切换配置内的错误码，新的供应商失败类型需要先改配置才能 failover。
- **链位置是推导的，不是跟踪的** - 位置来自选择投影，手动选择模型会把链重新锚定到该路由。

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers - click to expand</summary>

This Dev Note is non-authoritative working context. The listener registers after `dsh-llm-retry` in documented compositions; waterfall order gives the retry executor the outer seat, so its transient decisions win before any chain advance is considered.

</details>
