/** Apps tab (spec §3.8) — Apps Center from the real adapter registry
 *  (`GET /adapters`): install/open apps, BYOA CLI probe results. Missing apps
 *  must not crash the tab. M3. */
import * as React from 'react'

export function AppsTab(): React.JSX.Element {
  return (
    <div className="card">
      <h3>Apps</h3>
      <p className="muted">
        Đang triển khai (milestone M3): Apps Center từ registry thật — danh sách adapter/app, probe
        trạng thái, mở app không crash khi app thiếu.
      </p>
    </div>
  )
}
