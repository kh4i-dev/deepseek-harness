import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AxiorenSpan } from '../../types.ts'
import { eventTypeOf } from '../span-view.ts'

interface ErrorsPanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

/** Errors tab: lists observed error spans. */
export function ErrorsPanel({ spans, t }: ErrorsPanelProps): ReactNode {
  const errorSpans = spans.filter(span => span.status === 'error')
  return (
    <section className="axioren-errors-panel">
      {errorSpans.length === 0 ? (
        <p role="status">{t('noErrors')}</p>
      ) : (
        <ul className="axioren-errors-list">
          {errorSpans.map(span => (
            <li key={span.spanId} className="axioren-error-item">
              <span className="axioren-kind">{eventTypeOf(span)}</span>
              <time className="axioren-start">{new Date(span.timestamp).toLocaleTimeString()}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
