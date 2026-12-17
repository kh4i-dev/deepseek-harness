---
kind: upgrade-guide
description: "Axioren 彻底移除 DeepSeek 账号登录：账号包、其 bundle 行与已录制的账号快照全部移除；模型访问只走 API Key。"
---

# 移除 DeepSeek 账号登录

[English](guide.md) | 中文

## 变更

web-app bundle 曾以禁用状态附带 `ui-settings-account` 与 `ui-account-notifications` 两行，profile 可启用它们获得 DeepSeek 账号登录；Desktop Welcome 曾在 API Key 页面旁提供登录入口。Axioren 是本地 agent 运行器，不是 API 提供方：模型访问使用在「设置 → 模型」中配置的服务商 API Key。账号功能现已彻底移除。两个账号 UI 包、`deepseek-account` 与 `llm-deepseek-account` 包、它们的 base-bundle 行、Desktop 账号后端，以及已录制的账号快照（`web-search-account-billing`、`web-search-account-signout`、`web-search-api-key-billing`、`account-provider-signout`）全部移除。`deepseek-auth` 保留：它是 DeepSeek API 的请求认证 seam，在没有挂载账号服务时其账号种类优雅降级。Desktop Welcome 流程只收集官方提供方的 API Key。对已移除行 id 打补丁的 profile 或 overlay 不再被应用，而是在启动检查时明确报错。

## 迁移

1. 从 profile 的 `cordis.patch.yml` 与 home 级补丁文件中删除 `ui-settings-account`、`ui-account-notifications`、`deepseek-account`、`llm-deepseek-account` 条目；匹配不到行的补丁 id 现在会使启动失败。
2. 在「设置 → 模型」中用服务商 API Key 配置模型访问；官方 DeepSeek 提供方也可使用 `DEEPSEEK_API_KEY` 环境变量。已有凭据记录不受影响。
3. 确认：`dsh --profile web` 启动时无补丁警告；Desktop 在未配置密钥时打开 API Key 欢迎页，已配置时直接打开工作区。
