import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { AxiorenSpan, SpanStatus } from '../../types.ts'
import type { AxiorenKey } from '../locales.ts'
import { eventTypeOf } from '../span-view.ts'

interface TracePanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

/** Locale key for each span status label. */
const STATUS_KEYS: Record<SpanStatus, AxiorenKey> = {
  ok: 'statusOk',
  error: 'statusError',
  aborted: 'statusAborted',
}

/** Trace tab: lists every derived span with kind, status, and timing. */
export function TracePanel({ spans, t }: TracePanelProps): ReactNode {
  return (
    <section className="axioren-trace-panel">
      <table className="axioren-trace-table">
        <thead>
          <tr>
            <th scope="col">{t('columnKind')}</th>
            <th scope="col">{t('columnStatus')}</th>
            <th scope="col">{t('columnStart')}</th>
            <th scope="col">{t('columnDuration')}</th>
          </tr>
        </thead>
        <tbody>
          {spans.map(span => (
            <tr key={span.spanId} data-status={span.status}>
              <td className="axioren-kind">{eventTypeOf(span)}</td>
              <td className={`axioren-status axioren-status--${span.status}`}>{t(STATUS_KEYS[span.status])}</td>
              <td className="axioren-start">{new Date(span.timestamp).toLocaleTimeString()}</td>
              <td className="axioren-duration">{span.duration === undefined ? '—' : `${span.duration} ${t('msUnit')}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
