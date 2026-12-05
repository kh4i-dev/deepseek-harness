import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PropsStore } from '@deepseek-ai/dsh-client-store'
import type { AxiorenSpan } from '../../types.ts'
import type { SpansResponse } from '../../protocol.ts'
import type { createDashboardStore } from '../span-store.ts'
import { TAB_ORDER, Tab } from '../span-store.ts'
import type { AxiorenKey } from '../locales.ts'
import { TracePanel } from './trace-panel.tsx'
import { CostPanel } from './cost-panel.tsx'
import { ErrorsPanel } from './errors-panel.tsx'
import { PerformancePanel } from './performance-panel.tsx'
import { ExportPanel } from './export-panel.tsx'

/** Data and callbacks injected by the dashboard mount point. */
export interface PanelInjected {
  fetchSpans: (sinceSeq: number, signal: AbortSignal) => Promise<SpansResponse>
}

type PanelProps = PropsRuntime<'sidebar.right.pane.tab'> &
  PropsLocale<'axioren'> &
  PropsStore<ReturnType<typeof createDashboardStore>> &
  InjectFace<PanelInjected>

/** G3.5 bounded refresh: healthy cadence and the failure backoff cap. The rpc
 * reads the derived store, so polling never costs model tokens. */
const POLL_INTERVAL_MS = 10_000
const POLL_MAX_BACKOFF_MS = 60_000

/** The five-tab observability panel rendered in the sidebar slot. */
export function Panel({
  sessionId,
  useStore,
  actions,
  t,
  fetchSpans,
}: PanelProps): ReactNode {
  const id = useId()
  const state = useStore(value => value)
  const [error, setError] = useState<string | null>(null)
  const cursorRef = useRef(-1)
  useEffect(() => {
    const controller = new AbortController()
    cursorRef.current = -1
    actions.setSpans([])
    fetchSpans(-1, controller.signal)
      .then((response: SpansResponse) => {
        cursorRef.current = response.cursor
        actions.setSpans([...response.spans])
        setError(null)
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : String(cause))
      })
    return () => { controller.abort() }
  }, [sessionId])
  const refresh = (): void => {
    const controller = new AbortController()
    fetchSpans(cursorRef.current, controller.signal)
      .then((response: SpansResponse) => {
        cursorRef.current = response.cursor
        actions.addSpans([...response.spans])
        setError(null)
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : String(cause))
      })
  }
  // G3.5 bounded polling: fixed cadence while healthy, exponential backoff
  // (capped) on failures, cleared on unmount. Cursor-based, so each poll only
  // carries spans the dashboard has not seen.
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let delayMs = POLL_INTERVAL_MS
    const tick = (): void => {
      if (cancelled) return
      const controller = new AbortController()
      fetchSpans(cursorRef.current, controller.signal)
        .then((response: SpansResponse) => {
          if (cancelled) return
          cursorRef.current = response.cursor
          if (response.spans.length > 0) actions.addSpans([...response.spans])
          setError(null)
          delayMs = POLL_INTERVAL_MS
        })
        .catch((cause: unknown) => {
          if (cancelled) return
          setError(cause instanceof Error ? cause.message : String(cause))
          delayMs = Math.min(delayMs * 2, POLL_MAX_BACKOFF_MS)
        })
        .finally(() => {
          if (!cancelled) timer = setTimeout(tick, delayMs)
        })
    }
    timer = setTimeout(tick, delayMs)
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [sessionId])
  const spans: readonly AxiorenSpan[] = state.spans
  return (
    <div className="axioren-dashboard">
      <header className="axioren-dashboard-header">
        <strong>{t('title')}</strong>
        <button type="button" className="axioren-refresh" onClick={refresh}>{t('refresh')}</button>
      </header>
      <div className="axioren-tabs" role="tablist" aria-label={t('title')}>
        {TAB_ORDER.map(tab => (
          <button
            key={tab}
            id={`${id}-${tab}`}
            data-tab={tab}
            role="tab"
            type="button"
            aria-selected={state.activeTab === tab}
            aria-controls={`${id}-content`}
            tabIndex={state.activeTab === tab ? 0 : -1}
            onClick={() => { actions.setActiveTab(tab) }}
          >
            {t(TAB_LABEL_KEYS[tab])}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-content`} aria-labelledby={`${id}-${state.activeTab}`} tabIndex={0}>
        {error !== null ? <p role="alert">{`${t('fetchFailed')}: ${error}`}</p> : null}
        {spans.length === 0 && error === null ? <p role="status">{t('empty')}</p> : (
          <TabContent activeTab={state.activeTab} spans={spans} t={t} />
        )}
      </div>
    </div>
  )
}

/** Locale key for each tab label. */
const TAB_LABEL_KEYS: Record<Tab, AxiorenKey> = {
  [Tab.Trace]: 'trace',
  [Tab.Cost]: 'cost',
  [Tab.Errors]: 'errors',
  [Tab.Performance]: 'performance',
  [Tab.Export]: 'export',
}

interface TabContentProps {
  activeTab: Tab
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

function TabContent({ activeTab, spans, t }: TabContentProps): ReactNode {
  switch (activeTab) {
    case Tab.Trace: return <TracePanel spans={spans} t={t} />
    case Tab.Cost: return <CostPanel spans={spans} t={t} />
    case Tab.Errors: return <ErrorsPanel spans={spans} t={t} />
    case Tab.Performance: return <PerformancePanel spans={spans} t={t} />
    case Tab.Export: return <ExportPanel spans={spans} t={t} />
  }
}
