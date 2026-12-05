import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    axioren: AxiorenKey
  }
}

/** English labels and the key set for all AXIOREN translations. */
export const en = {
  title: 'Observability',
  guide: 'Traces, cost, errors, and performance derived from the session journal',
  loading: 'Loading telemetry…',
  refresh: 'Refresh',
  empty: 'No telemetry recorded yet for this session.',
  fetchFailed: 'Telemetry request failed',
  trace: 'Trace',
  cost: 'Cost',
  errors: 'Errors',
  performance: 'Performance',
  export: 'Export',
  columnKind: 'Kind',
  columnStatus: 'Status',
  columnStart: 'Start',
  columnDuration: 'Duration',
  msUnit: 'ms',
  statusOk: 'ok',
  statusError: 'error',
  statusAborted: 'aborted',
  promptTokens: 'Prompt tokens',
  completionTokens: 'Completion tokens',
  estimatedCost: 'Estimated cost',
  costUnavailable: 'Token usage has not been recorded yet.',
  noErrors: 'No error spans observed.',
  avgDuration: 'Average duration',
  maxDuration: 'Max duration',
  totalSpans: 'Total spans',
  jsonDump: 'Download JSON',
  sqliteDump: 'Export database',
  sqliteUnavailable: 'Database export requires a configured storage path on the host.',
  exportDone: 'Export downloaded.',
}

/** Dictionary key set derived from the English labels. */
export type AxiorenKey = keyof typeof en

/** Chinese labels; keys mirror the English dictionary. */
export const zh: Record<AxiorenKey, string> = {
  title: '可观测性',
  guide: '从会话日志派生的追踪、成本、错误与性能数据',
  loading: '正在加载遥测数据…',
  refresh: '刷新',
  empty: '该会话尚未记录遥测数据。',
  fetchFailed: '遥测请求失败',
  trace: '追踪',
  cost: '成本',
  errors: '错误',
  performance: '性能',
  export: '导出',
  columnKind: '类型',
  columnStatus: '状态',
  columnStart: '开始',
  columnDuration: '耗时',
  msUnit: '毫秒',
  statusOk: '成功',
  statusError: '错误',
  statusAborted: '中止',
  promptTokens: '输入 token',
  completionTokens: '输出 token',
  estimatedCost: '估算成本',
  costUnavailable: '尚未记录 token 用量。',
  noErrors: '未观察到错误 span。',
  avgDuration: '平均耗时',
  maxDuration: '最大耗时',
  totalSpans: 'span 总数',
  jsonDump: '下载 JSON',
  sqliteDump: '导出数据库',
  sqliteUnavailable: '导出数据库需要在主机上配置存储路径。',
  exportDone: '导出已下载。',
}

/** Dictionaries registered under the `axioren` locale namespace. */
export const dictionaries = { en, zh }
