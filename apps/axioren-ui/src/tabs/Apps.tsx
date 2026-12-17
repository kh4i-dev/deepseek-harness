/** Apps tab (spec §3.8) — Apps Center from the real adapter registry
 *  (`GET /adapters`). v1 renders registry + probe truth; install/open
 *  lifecycle stays desktop-scoped (ROADMAP G4) and is never faked here. */
import * as React from 'react'
import { bridge, usePoll, type AdaptersResponse } from '../api'
import type { ShellState } from '../App'

interface Props {
  shell: ShellState
}

export function AppsTab({ shell }: Props): React.JSX.Element {
  const adapters = usePoll<AdaptersResponse>(() => bridge.adapters(), 10_000)
  const list = adapters.data?.adapters ?? []

  return (
    <div className="card">
      <h3>Apps — registry thật ({list.length} adapter)</h3>
      {adapters.error !== null && <div className="error-box" role="alert">{adapters.error}</div>}
      {list.length === 0 && adapters.error === null && <p className="muted">Đang tải registry…</p>}
      <table className="data">
        <thead><tr><th>App / Adapter</th><th>Kind</th><th>Trạng thái</th><th>Chi tiết</th></tr></thead>
        <tbody>
          {list.map(a => (
            <tr key={a.id}>
              <td>{a.displayName ?? a.id} <span className="muted mono">({a.id})</span></td>
              <td className="muted">{a.kind ?? 'UNKNOWN'}</td>
              <td>
                <span className={`badge ${a.probe?.ok === true && a.disabled !== true ? 'done' : a.disabled === true ? 'paused' : 'failed'}`}>
                  {a.disabled === true ? 'DISABLED' : (a.probe?.state ?? 'UNKNOWN')}
                </span>
              </td>
              <td className="muted">{a.probe?.detail ?? 'UNKNOWN'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted" style={{ marginTop: 8 }}>
        Cài/mở app và lifecycle desktop thuộc gói Desktop riêng (ROADMAP G4) — v1 chỉ hiển thị registry
        thật; app thiếu không làm crash tab. Selection hiện tại:{' '}
        <span className="mono">{shell.selection === null ? 'không' : `${shell.selection.kind} ${shell.selection.id}`}</span>.
      </p>
    </div>
  )
}
