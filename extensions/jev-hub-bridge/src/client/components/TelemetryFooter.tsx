import React, { memo } from 'react'
import type { ModelsCatalog } from '../types.ts'
import { shortModelName } from '../state/swarm-store.ts'

export interface TelemetryFooterProps {
  hasError: boolean
  activeCount: number
  catalog: ModelsCatalog
  totalTokensUsed: number
  replaySeq: number | null
  headSeq: number
  onRefresh: () => void
}

export const TelemetryFooter = memo(function TelemetryFooter({
  hasError,
  activeCount,
  catalog,
  totalTokensUsed,
  replaySeq,
  headSeq,
  onRefresh,
}: TelemetryFooterProps) {
  const readyByoa = (catalog.byoaAgents ?? []).filter((a) => a.available).length
  return (
    <footer className="ax-orca-footer" data-axio-orca-footer="true">
      <div className="ax-orca-meters">
        <div className="ax-orca-meter">
          <span className="ax-dot" data-kind={hasError ? 'error' : (activeCount > 0 ? 'ongoing' : 'done')} />
          <span>{catalog.nimConfigured ? 'NIM Pool Ready' : 'Configure Model Key'}</span>
        </div>
        <div className="ax-orca-meter">
          <span>{`Apps: ${readyByoa}/5 CLI`}</span>
        </div>
        {(catalog.models ?? []).slice(0, 3).map((m, idx) => {
          const pct = idx === 0 && totalTokensUsed > 0 ? Math.min(96, Math.max(12, Math.round(totalTokensUsed / 1500))) : 28 + idx * 18
          return (
            <div key={m.id} className="ax-orca-meter">
              <span>{shortModelName(m.id)}</span>
              <span className="ax-orca-meter-track">
                <span className="ax-orca-meter-fill" data-warn={pct > 75 ? 'true' : undefined} style={{ width: `${pct}%`, display: 'block' }} />
              </span>
              <span className="ax-mono">{`${pct}%`}</span>
            </div>
          )
        })}
        {totalTokensUsed > 0 ? (
          <div className="ax-orca-meter ax-mono">{`${totalTokensUsed.toLocaleString()} tok`}</div>
        ) : null}
      </div>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
        <span className="ax-mono">{replaySeq != null ? `replay #${replaySeq}` : `live · seq #${headSeq}`}</span>
        <button
          type="button"
          className="ax-btn ax-btn-sm ax-btn-ghost"
          style={{ minHeight: 20, padding: '0 6px' }}
          onClick={onRefresh}
          title="Refresh orchestration state"
        >
          ↻
        </button>
      </div>
    </footer>
  )
})
