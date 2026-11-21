import { defineStore } from '@deepseek-ai/dsh-client-store'
import type { EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { AxiorenSpan, SpanStatus } from '../types.ts'

/** The five observability tabs. */
export enum Tab {
  Trace = 'trace',
  Cost = 'cost',
  Errors = 'errors',
  Performance = 'performance',
  Export = 'export',
}

/** Tab order shown in the panel tab strip. */
export const TAB_ORDER: readonly Tab[] = [Tab.Trace, Tab.Cost, Tab.Errors, Tab.Performance, Tab.Export]

/** Shared dashboard viewing state; one instance per sidebar entry. */
export interface DashboardState {
  spans: AxiorenSpan[]
  activeTab: Tab
  /** Status facet filter; null shows every span. */
  statusFilter: SpanStatus | null
  /** Span-kind substring filter; empty shows every span. */
  kindFilter: string
}

/**
 * Session-scoped dashboard store, owned and instantiated by slot registration.
 * @returns a handle that creates independent dashboard views.
 */
export function createDashboardStore(): EngineStoreHandle<DashboardState, {
  setSpans: (state: DashboardState, spans: AxiorenSpan[]) => void
  addSpans: (state: DashboardState, spans: AxiorenSpan[]) => void
  setActiveTab: (state: DashboardState, tab: Tab) => void
  filterStatus: (state: DashboardState, status: SpanStatus | null) => void
  filterKind: (state: DashboardState, kind: string) => void
}> {
  return defineStore({
    init: (): DashboardState => ({
      spans: [],
      activeTab: Tab.Trace,
      statusFilter: null,
      kindFilter: '',
    }),
    actions: {
      setSpans: (state, spans) => { state.spans = spans },
      addSpans: (state, spans) => { state.spans.push(...spans) },
      setActiveTab: (state, tab) => { state.activeTab = tab },
      filterStatus: (state, status) => { state.statusFilter = status },
      filterKind: (state, kind) => { state.kindFilter = kind },
    },
  })
}
