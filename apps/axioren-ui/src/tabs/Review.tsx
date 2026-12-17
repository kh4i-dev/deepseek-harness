/** Review tab (spec §3.5) — the SINGLE unified permission dock.
 *  Every approval flows through this dock (the bridge enforces it; the UI
 *  renders the canonical projection and never invents verdicts): pending/
 *  blocked/active items, the sandbox full-access toggle, and per-task review
 *  (declared diff + checkpoints) for the selected task. */
import * as React from 'react'
import { bridge, usePoll, type PermissionsDockResponse } from '../api'
import type { ShellState } from '../App'

interface DiffResponse {
  ok: boolean
  taskId?: string
  diff?: unknown
  [key: string]: unknown
}

interface CheckpointsResponse {
  ok: boolean
  error?: string
  checkpoints?: Array<Record<string, unknown>>
}

interface Props {
  shell: ShellState
}

export function ReviewTab({ shell }: Props): React.JSX.Element {
  const dock = usePoll<PermissionsDockResponse>(() => bridge.permissionsDock(), 4_000)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const selectedTaskId = shell.selection !== null && shell.selection.kind === 'task' ? shell.selection.id : null
  const diff = usePoll<DiffResponse>(
    () => (selectedTaskId === null ? Promise.resolve({ ok: true } as DiffResponse) : bridgeTaskDiff(selectedTaskId)),
    0,
    [selectedTaskId],
  )
  const checkpoints = usePoll<CheckpointsResponse>(
    () => (selectedTaskId === null ? Promise.resolve({ ok: true } as CheckpointsResponse) : bridgeTaskCheckpoints(selectedTaskId)),
    0,
    [selectedTaskId],
  )

  const toggleFullAccess = async () => {
    setError(null)
    try {
      const res = await bridge.command('sandbox.toggleFullAccess', {})
      setMessage(res.ok ? `Đã gửi sandbox.toggleFullAccess (${res.code ?? 'OK'})` : `Từ chối: ${res.code ?? 'REFUSED'} ${res.reason ?? ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const items = dock.data?.items ?? []
  const summary = dock.data?.summary

  return (
    <div>
      <div className="card">
        <h3>Permission dock hợp nhất</h3>
        <p className="muted">
          Đây là cửa sổ duyệt quyền DUY NHẤT — bridge chặn launch khi chưa duyệt; UI không tự cấp quyền.
        </p>
        {dock.error !== null && <div className="error-box" role="alert">{dock.error}</div>}
        {summary !== undefined && (
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="badge">{summary.total ?? 0} mục</span>
            <span className="badge pending">{summary.pending ?? 0} pending</span>
            <span className="badge blocked">{summary.blocked ?? 0} blocked</span>
            <span className="badge done">{summary.active ?? 0} active</span>
            <span className="spacer" style={{ flex: 1 }} />
            <span className="muted">
              Sandbox full access:{' '}
              <span className={`badge ${dock.data?.fullAccess?.enabled === true ? 'paused' : 'done'}`}>
                {dock.data?.fullAccess?.enabled === true ? 'ENABLED' : 'restricted'}
              </span>
            </span>
            <button className={dock.data?.fullAccess?.enabled === true ? 'danger' : undefined} onClick={() => void toggleFullAccess()}>
              {dock.data?.fullAccess?.enabled === true ? 'Tắt full access' : 'Bật full access'}
            </button>
          </div>
        )}
        {message !== null && <p className="muted">{message}</p>}
        {error !== null && <div className="error-box" role="alert">{error}</div>}
        {items.length === 0 && dock.error === null && <p className="muted">Dock trống — chưa có yêu cầu quyền nào.</p>}
        <table className="data">
          <thead><tr><th>Item</th><th>Nguồn</th><th>Trạng thái</th><th>Chi tiết</th></tr></thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id}>
                <td className="mono" style={{ fontSize: 12 }}>{item.title ?? item.id}</td>
                <td className="muted">{item.source ?? 'UNKNOWN'}</td>
                <td><span className={`badge ${item.status ?? ''}`}>{item.status ?? 'UNKNOWN'}</span></td>
                <td className="muted" style={{ fontSize: 12 }}>
                  {typeof item.detail?.summary === 'string' ? item.detail.summary : JSON.stringify(item.detail ?? {})}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>Review task {selectedTaskId === null ? '' : <span className="mono">{selectedTaskId}</span>}</h3>
        {selectedTaskId === null ? (
          <p className="muted">Chọn một task (Orchestrate/Board/Agents) để xem diff khai báo + checkpoint + verdict review.</p>
        ) : (
          <div className="col">
            {diff.error !== null && <div className="error-box" role="alert">{diff.error}</div>}
            <details open>
              <summary className="muted" style={{ cursor: 'pointer' }}>Declared diff (artifact capture)</summary>
              <pre className="mono" style={{ whiteSpace: 'pre-wrap', fontSize: 11, maxHeight: '30vh', overflowY: 'auto' }}>
                {diff.data == null ? 'đang tải…' : JSON.stringify(diff.data, null, 2)}
              </pre>
            </details>
            <details>
              <summary className="muted" style={{ cursor: 'pointer' }}>Checkpoints ({checkpoints.data?.checkpoints?.length ?? 0})</summary>
              <pre className="mono" style={{ whiteSpace: 'pre-wrap', fontSize: 11, maxHeight: '20vh', overflowY: 'auto' }}>
                {checkpoints.data == null ? 'đang tải…' : JSON.stringify(checkpoints.data.checkpoints ?? [], null, 2)}
              </pre>
            </details>
          </div>
        )}
      </div>
    </div>
  )
}

async function bridgeTaskDiff(taskId: string): Promise<DiffResponse> {
  const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/diff`)
  const body = (await res.json()) as DiffResponse
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`)
  return body
}

async function bridgeTaskCheckpoints(taskId: string): Promise<CheckpointsResponse> {
  const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/checkpoints`)
  const body = (await res.json()) as CheckpointsResponse
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`)
  return body
}
