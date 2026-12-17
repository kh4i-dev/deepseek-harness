/** Graph tab (spec §3.4) — React Flow + panzoom over the bridge graphV2
 *  projection; worker nodes open with Enter/Space. M3: render `graphV2` with
 *  zoom controls, fit-view, and keyboard navigation. */
import * as React from 'react'

export function GraphTab(): React.JSX.Element {
  return (
    <div className="card">
      <h3>Graph</h3>
      <p className="muted">
        Đang triển khai (milestone M3): sơ đồ goal/task/worker từ projection{' '}
        <span className="mono">graphV2</span> — zoom control, fit-view, kéo vùng trống, mở node worker bằng Enter/Space.
      </p>
    </div>
  )
}
