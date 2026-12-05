import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AxiorenSpan, ModelRequestCompletedData } from '../../types.ts'

interface CostPanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

function usageOf(span: AxiorenSpan): ModelRequestCompletedData['usage'] | undefined {
  return 'usage' in span.data ? span.data.usage : undefined
}

/** Cost tab: token usage aggregates over recorded model-request spans. */
export function CostPanel({ spans, t }: CostPanelProps): ReactNode {
  const usages = spans.map(usageOf).filter(usage => usage !== undefined)
  const totalPrompt = usages.reduce((sum, usage) => sum + usage.promptTokens, 0)
  const totalCompletion = usages.reduce((sum, usage) => sum + usage.completionTokens, 0)
  return (
    <section className="axioren-cost-panel">
      {usages.length === 0 ? (
        <p role="status">{t('costUnavailable')}</p>
      ) : (
        <dl className="axioren-cost-summary">
          <dt>{t('promptTokens')}</dt>
          <dd>{totalPrompt}</dd>
          <dt>{t('completionTokens')}</dt>
          <dd>{totalCompletion}</dd>
        </dl>
      )}
    </section>
  )
}
