# AXIOREN Observability

[English](observability.md) | 中文

[axioren-observability](../../packages/experimental/axioren-observability) 扩展从规范会话日志派生 AI 执行遥测：它把日志事件分类为有界队列后面的 trace span，在配置了存储时持久化到 SQLite，并提供覆盖 trace、成本、错误、性能与导出标签页的浏览器仪表板。遥测是仅派生的——该扩展从不写入规范日志，也从不作为任务状态的权威来源。

来源：[`packages/experimental/axioren-observability/src/index.ts`](../../packages/experimental/axioren-observability/src/index.ts)

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="axiojournal-event-events"></a>

### `axio:journal-event/*` events

<a id="axiojournal-event--emit"></a>

#### `axio:journal-event` — emit

One traceable event appended to the bridge canonical journal.

```ts cordis-catalog
/**
 * One traceable event appended to the bridge canonical journal.
 * @mode emit
 * @param event - the journal event with its seq, type, correlation ids, and payload.
 */
'axio:journal-event'(event: { seq: number type: string goalId?: string taskId?: string payload?: Record<string, unknown> }): void
```

Source: [`packages/experimental/axioren-observability/src/types.ts`](../../packages/experimental/axioren-observability/src/types.ts)
<!-- END GENERATED cordis-surface -->
