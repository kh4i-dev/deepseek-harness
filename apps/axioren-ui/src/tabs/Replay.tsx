/** Replay tab (spec §3.7) — replay a run from the canonical event log via
 *  `GET /orchestration?seq=N`; full keyboard navigation (ArrowUp/Down focus,
 *  Enter/Space open snapshot, Live return); empty state links to Work. M3. */
import * as React from 'react'

export function ReplayTab(): React.JSX.Element {
  return (
    <div className="card">
      <h3>Replay</h3>
      <p className="muted">
        Đang triển khai (milestone M3): xem lại run theo event log tại mỗi seq, snapshot read-only,
        điều hướng keyboard đầy đủ, Live return. Empty state có CTA về Work (Orchestrate).
      </p>
    </div>
  )
}
