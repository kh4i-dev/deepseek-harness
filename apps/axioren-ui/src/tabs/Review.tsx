/** Review tab (spec §3.5) — the SINGLE unified permission dock: workspace
 *  inventory, diffs, reviewer verdicts, and every approval flows through here.
 *  M3: wire `GET /permissions/dock`, task diffs (`/tasks/:id/diff`), and the
 *  approve/deny commands; block launch until reviewed. */
import * as React from 'react'
import type { ShellState } from '../App'

export function ReviewTab({ shell }: { shell: ShellState }): React.JSX.Element {
  return (
    <div className="card">
      <h3>Review — permission dock hợp nhất</h3>
      <p className="muted">
        Đang triển khai (milestone M3): inventory workspace, diff từng task, reviewer{' '}
        <span className="mono">deterministic-diff-v1</span>, và đây là cửa sổ duyệt quyền DUY NHẤT
        (chấm dứt "2 dock"). Selection hiện tại:{' '}
        <span className="mono">{shell.selection === null ? 'không' : `${shell.selection.kind} ${shell.selection.id}`}</span>.
      </p>
    </div>
  )
}
