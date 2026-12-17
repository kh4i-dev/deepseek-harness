---
description: "workbuddy AI 专家界面的浏览器半部：在 Web 界面上由专家注册表渲染的专家列表与专家卡片。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-expert

[English](README.md) | 中文

## 概述

该浏览器贡献渲染 workbuddy AI 专家界面：专家列表，以及面向技能、专家与连接器的专家卡片。Host 入口为空；全部界面位于 `src/client/`。显示专家列表或卡片不会产生模型请求。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

浏览器插件注入 `slots` 与 `locale`。它注册 `expert` 命名空间在八种出厂语言中的专家词典，创建专家状态存储，并注册供宿主界面渲染的 `expert.card` 工厂与 `expert.list` 条目。本包没有配置字段。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节 — 点击展开</summary>

| 源码 | 内容 |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | 词典、存储与 slot 注册 |
| [`src/client/components.tsx`](src/client/components.tsx) | 专家卡片与专家列表 |
| [`src/client/state.ts`](src/client/state.ts) | 专家快照存储与注册表 |

</details>

-----

<a id="model-experience"></a>
## Model Experience

无：本包只渲染浏览器界面，不为模型请求内容做任何贡献。

#### KV Cache effect

无；不改变任何模型可见文本。

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- 专家注册表目前只有内置演示条目，选择回调也尚未接入分发；两者等待 Workbuddy 专家源设计确定。
- 本包尚无测试。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
