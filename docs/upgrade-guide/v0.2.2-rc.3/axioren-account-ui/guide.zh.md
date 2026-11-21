---
kind: upgrade-guide
description: "Axioren Web 和 Desktop 默认不再显示 DeepSeek 账号登录。"
---

# Axioren 账号界面默认配置

[English](guide.md) | 中文

## 变更

Web 应用 Bundle 以前默认挂载 DeepSeek 账号菜单和通知，在 Desktop 上也启用账号引导。现在默认禁用这两个界面配置项。账号界面禁用时，Desktop 直接打开工作区。Axioren 用户可在「设置 → 模型」中配置模型提供方及凭据。

## 迁移

1. 如需使用 API 密钥或其他提供方，在「设置 → 模型」中配置其凭据。已有模型设置和凭据记录仍可使用。
2. 如果部署需要提供 DeepSeek 账号登录，把以下配置写入对应 profile 的 `cordis.patch.yml` 并重启。

   ```yaml
   - id: ui-settings-account
     disabled: false
   - id: ui-account-notifications
     disabled: false
   ```

3. 应用重新连接后，确认侧栏显示账号菜单。
