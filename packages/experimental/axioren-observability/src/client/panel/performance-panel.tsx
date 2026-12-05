import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AxiorenSpan } from '../../types.ts'

interface PerformancePanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

/** Performance tab: timing aggregates over spans that carry a duration. */
export function PerformancePanel({ spans, t }: PerformancePanelProps): ReactNode {
  const durations = spans
    .map(span => span.duration)
    .filter(duration => duration !== undefined)
  const avgDuration = durations.length > 0
    ? durations.reduce((sum, duration) => sum + duration, 0) / durations.length
    : 0
  const maxDuration = durations.length > 0 ? Math.max(...durations) : 0
  return (
    <section className="axioren-performance-panel">
      <dl className="axioren-performance-summary">
        <dt>{t('totalSpans')}</dt>
        <dd>{spans.length}</dd>
        <dt>{t('avgDuration')}</dt>
        <dd>{`${avgDuration.toFixed(2)} ${t('msUnit')}`}</dd>
        <dt>{t('maxDuration')}</dt>
        <dd>{`${maxDuration.toFixed(2)} ${t('msUnit')}`}</dd>
      </dl>
    </section>
  )
}
