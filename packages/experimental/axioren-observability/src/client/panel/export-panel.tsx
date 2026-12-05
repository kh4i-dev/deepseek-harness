import { useState } from 'react'
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AxiorenSpan } from '../../types.ts'

interface ExportPanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

/** Export tab: downloads the buffered spans as JSON. */
export function ExportPanel({ spans, t }: ExportPanelProps): ReactNode {
  const [exported, setExported] = useState(false)
  const downloadJson = (): void => {
    const blob = new Blob([JSON.stringify(spans, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `axioren-export-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setExported(true)
  }
  return (
    <section className="axioren-export-panel">
      <div className="axioren-export-actions">
        <button type="button" onClick={downloadJson}>{t('jsonDump')}</button>
        <button type="button" disabled title={t('sqliteUnavailable')}>{t('sqliteDump')}</button>
      </div>
      {exported ? <p role="status">{t('exportDone')}</p> : null}
    </section>
  )
}
