---
description: "DeepSeek 账号能力族的包映射：为每个 DeepSeek API 请求释放提供方 API 密钥的请求鉴权。"
kind: "package-group"
---

# account/：DeepSeek 账号

[English](README.md) | 中文

## 概述

`account/` 组拥有 DeepSeek 请求鉴权。`ctx.deepseekAuth` 在消费方接受的凭据种类之间做选择，把每种凭据绑定到其部署，并把第一个拥有凭据的种类的请求头交给 DeepSeek 模型路由和 Web 提供方。Axioren 不附带账号登录；产品在「设置 → 模型」中或通过 `DEEPSEEK_API_KEY` 配置的 API 密钥就是所用凭据，服务从 [`credentials/`](../credentials/README.zh.md) 拥有的本地凭据库读取它。Host 消费方从不读取密钥值。

## 目录

- [包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包

一个包提供 DeepSeek 请求鉴权；其 README 覆盖日常使用，全部约定以子系统参考为准。

| 包 | 角色 | ctx 键 |
|---|---|---|
| [`deepseek-auth/`](deepseek-auth/README.zh.md) | 面向所有 DeepSeek API 消费方的请求鉴权：按计费方式排定接受的凭据种类，把每一种绑定到其部署，并释放请求头 | `ctx.deepseekAuth` |

-----

<a id="related-documentation"></a>
## 相关文档

先从子系统参考了解认证约定，再看密钥所在的凭据库。

- [DeepSeek 请求认证参考](../../docs/subsystems/deepseek-auth.zh.md)——凭据种类、部署绑定与生成的 Cordis 接口面。
- [凭据子系统参考](../../docs/subsystems/credentials.zh.md)——保存密钥的凭据记录。
- [能力 seam](../../docs/capability-seams.zh.md)——本家族遵循的 Service Definition / Service Provider / Consumer 拆分。
- [生成配置目录](../../docs/config-catalog.zh.md)——出厂包的全部受支持字段。

<a id="dev-note"></a>
## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
