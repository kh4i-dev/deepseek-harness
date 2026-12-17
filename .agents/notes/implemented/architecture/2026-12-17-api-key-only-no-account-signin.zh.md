# Agent Note: Axioren ships API-key authentication without account sign-in

Status: implemented

[English](2026-12-17-api-key-only-no-account-signin.md) | 中文

## 问题

Axioren 继承了 DeepSeek 账号登录界面：两个 web-app bundle 界面行（`ui-settings-account`、`ui-account-notifications`）、带浏览器授权流程与已存授权的 `deepseek-account` 登录服务、`llm-deepseek-account` 模型路由、Desktop Welcome 中位于 API Key 页旁的登录流程，以及 Desktop 账号后端。Axioren 是本地 agent 运行器，不是 API 提供方——API Key 存在于提供方——因此产品级账号登录会误导凭据来源，而改名后的文案（"登录 Axioren 获取专属 API Key"）承诺了任何 Axioren 界面都无法兑现的东西。产品方向是 OpenCode 式的凭据故事：配置一个服务商 API Key，然后写代码。

## 决策

账号功能已彻底移除。web-app bundle 不挂载任何账号界面行；`deepseek-account`、`llm-deepseek-account`、`ui-settings-account`、`ui-account-notifications` 四个包已从工作区删除，连同它们的 base-bundle 行、headless 行、CLI profile 补丁、已录制快照（`web-search-account-billing`、`web-search-account-signout`、`web-search-api-key-billing`、`account-provider-signout`）、Python SDK 账号测试、Desktop 账号后端、account Remote 装配，以及账号 client slot。Desktop Welcome 流程只收集官方提供方的 API Key——保存，或稍后配置——并在冷启动且未配置模型 API Key 时打开。模型凭据是在「设置 → 模型」中或通过 `DEEPSEEK_API_KEY` 配置的服务商 API Key。

`deepseek-auth` 保留。它是每个 DeepSeek API 消费方的请求认证 seam——官方模型路由通过 `ctx.deepseekAuth.connect('api-key', 'deepseek-official', …)` 连接其密钥，DeepSeek web 提供方经由同一服务为 Search 与 Fetch 做授权。在没有挂载账号服务时，其账号种类优雅降级（"works without the account service"），因此 API Key 路径不受影响。路由独立性决策对官方路由仍然成立：`deepseek-official` 保留其唯一凭据解析器，永不回退到另一种凭据。随功能移除的还有账号取消链（退登结束在途账号请求）；它供给的请求认证信号设计仍保留在 [DeepSeek 请求认证 note](2026-11-10-deepseek-request-authentication.zh.md) 中，适用于仍然存在的种类。

本次移除替代的两份功能新增 note——账号浏览器登录决策与账号退登决策——在此合并：它们的动机曾是一个通过浏览器授权售卖 DeepSeek 账号计费的产品（绑定来源与签发方的凭据、本地取消优先于远端确认、PKCE 秘密永不穿过 UI 传输、先持久化授权再宣布成功）。这些动机对一个不出货账号的 harness 都不成立；设计记录留在 git 历史中，供重新引入该功能的 fork 查阅。

## 考虑过的替代方案

**保留禁用行作为有文档的 per-profile opt-in。** v0.2.2-rc.3 记录过的 opt-in 让一个距 API-key-only 产品只有一步 profile 编辑的登录路径继续存在，且每次改名都要重新打磨其文案。产品方向是服务商 API Key；组合不再携带这些行。

**把基础包保留在工作区供 fork 使用。** 被产品 owner 否决：未出厂的账号栈仍携带登录代码、其测试与其文档面。想要登录的 fork 从 git 历史（移除前的提交）或上游 deepseek-harness 恢复这些包；`deepseek-auth` 的账号种类 seam 仍可用于该重建。

**把 `deepseek-auth` 随其余包一起删除。** 否决：它是官方提供方与 DeepSeek web 提供方的 API Key 解析 seam，约有十五个消费方。删除它会破坏产品保留的 API Key 路径。

**删除账号包但保留 `platform-view` 与 Platform 页面。** 推迟，而非否决：Platform usage/top-up 页面需要账号会话才能认证，因此在没有登录时功能上已死；移除它们是单独的产品决策。它们编译所依赖的客户端身份 plumbing（五个 Platform header、cookie 合并）已迁入 `apps/desktop/src/platform-protocol.ts`。

## 结果

对已移除行 id 打补丁的 profile 或 overlay 会在启动检查时明确报错；[升级指南](../../../../docs/upgrade-guide/v0.2.3-alpha.3/account-signin-removal/guide.zh.md)承载迁移步骤。Desktop 仅在冷启动且未配置模型 API Key 时显示 API Key 欢迎页，跳过后下次启动重新检查凭据。放弃的能力：浏览器账号登录、余额与赠金通知读取、账号模型路由与账号计费、账号 token 请求取消、内嵌 Platform 会话，以及已录制的账号快照。web 提供方在 `accepts` 中保留 `account` 种类，同时它解析为无；从消费方移除该种类与 `deepseek-auth` 账号分支一起推迟。缺失性由仓库 grep 已删除的包 specifier 与行 id、包测试套件，以及文档 gate（subsystem 页、生成目录、翻译配对）验证。
