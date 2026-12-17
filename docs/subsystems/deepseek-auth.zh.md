# DeepSeek 请求认证

[English](deepseek-auth.md) | 中文

`deepseek-auth` 服务（[dsh-deepseek-auth](../../packages/account/deepseek-auth)）为 Host 插件发往 DeepSeek API 的每个请求做认证。消费方声明其目标端点接受的凭据种类——API Key、账号登录种类，或两者——服务对种类排序、把每种凭据绑定到它所属的部署，并释放第一个拥有凭据的种类的请求头。DeepSeek 模型路由与 DeepSeek web 提供方是它的消费方。它不存储任何东西：密钥来自凭据存储或启动环境。

Axioren 不附带账号登录：没有挂载账号服务时，账号种类优雅降级；产品配置的凭据是在「设置 → 模型」中或通过 `DEEPSEEK_API_KEY` 提供的 API Key。[凭据 seam](credentials.zh.md) 拥有密钥记录；[包 README](../../packages/account/deepseek-auth/README.zh.md) 拥有日常使用契约。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxdeepseekauth--deepseekauth"></a>

### `ctx.deepseekAuth` — `DeepSeekAuth`

`ctx.deepseekAuth`: the two DeepSeek credential kinds behind one request-authorization operation.

```ts cordis-catalog
/**
 * Connect the deployment a model route plugin's settings name for one kind. Call it from within `ctx.effect()`.
 * @param kind - the kind the plugin's route bills.
 * @param route - provider route the plugin registers; {@link routeKind} answers `kind` for it while connected.
 * @param connection - reads the plugin's current settings; a throw marks the kind unresolved for that operation.
 * @returns the disposer removing the connection.
 * @throws {DeepSeekAuthError} code `DUPLICATE_CONNECTION` when the kind is already connected.
 */
connect(kind: DeepSeekAuthKind, route: string, connection: () => DeepSeekAuthConnection): () => void

/**
 * The kind that bills a conversation on one model route.
 * @param route - provider route of a model request; undefined names none.
 * @returns the kind connected under that route, or undefined for a route no plugin connected.
 */
routeKind(route: string | undefined): DeepSeekAuthKind | undefined

/**
 * The kinds one request can authenticate with, in the order its billing tries them, each bound to its destination.
 * Nothing is read from a credential store.
 * @param request - the request.
 * @returns candidates and unresolved kinds, first preferred; empty when the destination accepts no kind the
 *   billing allows or no allowed kind serves an absolute destination.
 */
candidates(request: DeepSeekAuthRequest): (DeepSeekAuthCandidate | DeepSeekAuthUnresolved)[]

/**
 * Release the credential of the first candidate that has one. A later candidate is not read once an earlier one
 * has a credential, fails to read, or does not resolve.
 * @param request - the request.
 * @param signal - cancellation for the lookups.
 * @returns the authorization, or undefined when no candidate has a credential.
 * @throws {DeepSeekAuthError} code `UNRESOLVED_CONNECTION` at an unresolved kind, `INVALID_CREDENTIAL` for an
 *   unusable API key; store failures propagate.
 */
async authorize(request: DeepSeekAuthRequest, signal?: AbortSignal): Promise<DeepSeekAuthorization | undefined>
```

Source: [`packages/account/deepseek-auth/src/index.ts`](../../packages/account/deepseek-auth/src/index.ts)
<!-- END GENERATED cordis-surface -->
