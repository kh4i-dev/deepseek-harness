/** Agents tab (spec §3.6) — real worker status + swarm message board.
 *  BYOA CLI probes come from `GET /adapters` (no virtual workers: an offline
 *  worker shows its probe reason); the board reads canonical
 *  `axio.swarm.message` events via `GET /swarm/messages?goalId=…`. */
import * as React from 'react'
import { bridge, usePoll, type AdaptersResponse, type ProjectionResponse, type SwarmMessagesResponse } from '../api'
import type { ShellState } from '../App'

interface Props {
  shell: ShellState
  projection: { data: ProjectionResponse | null; error: string | null }
}

export function AgentsTab({ shell, projection }: Props): React.JSX.Element {
  const adapters = usePoll<AdaptersResponse>(() => bridge.adapters(), 5_000)
  const goals = projection.data?.goals ?? []
  const [goalId, setGoalId] = React.useState<string>('')

  React.useEffect(() => {
    if (goalId === '' && goals.length > 0) setGoalId(String(goals[0].goalId))
  }, [goals, goalId])

  const swarm = usePoll<SwarmMessagesResponse>(
    () => (goalId === '' ? Promise.resolve({ ok: true, messages: [] } as SwarmMessagesResponse) : bridge.swarmMessages(goalId)),
    3_000,
    [goalId],
  )

  const cliAdapters = (adapters.data?.adapters ?? []).filter(a => a.kind === 'coding-cli')
  const availableCount = cliAdapters.filter(a => a.probe?.ok === true && a.disabled !== true).length

  return (
    <div>
      <div className="card">
        <h3>Workers — {availableCount}/{cliAdapters.length} CLI sẵn sàng</h3>
        {adapters.error !== null && <div className="error-box" role="alert">{adapters.error}</div>}
        {cliAdapters.length === 0 && adapters.error === null && <p className="muted">Đang probe adapters…</p>}
        <table className="data">
          <thead><tr><th>Adapter</th><th>Trạng thái</th><th>Lý do / chi tiết</th></tr></thead>
          <tbody>
            {cliAdapters.map(a => (
              <tr key={a.id}>
                <td>{a.displayName ?? a.id} <span className="muted mono">({a.id})</span></td>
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
      </div>

      <div className="card">
        <h3>Swarm board — tin nhắn peer-to-peer</h3>
        <div className="row" style={{ marginBottom: 8 }}>
          <label className="muted" htmlFor="swarm-goal">Goal:</label>
          <select id="swarm-goal" value={goalId} onChange={e => setGoalId(e.target.value)}>
            {goals.length === 0 && <option value="">— chưa có goal —</option>}
            {goals.map(g => <option key={String(g.goalId)} value={String(g.goalId)}>{String(g.goalId)}</option>)}
          </select>
          {swarm.data !== null && <span className="muted">{swarm.data.messages.length} tin</span>}
        </div>
        {swarm.error !== null && <div className="error-box" role="alert">{swarm.error}</div>}
        {goalId !== '' && swarm.data !== null && swarm.data.messages.length === 0 && (
          <p className="muted">Chưa có tin nhắn swarm cho goal này (event <span className="mono">axio.swarm.message</span>).</p>
        )}
        {swarm.data?.messages.map(m => (
          <div className="task-item" key={m.seq} style={{ alignItems: 'flex-start' }}>
            <span className="mono muted">#{m.seq}</span>
            <span className="title" style={{ whiteSpace: 'normal' }}>
              <span className="muted">{m.from} → {m.to ?? 'all'}</span>{' '}
              <span className="badge">{m.topic ?? 'contract'}</span>
              <div>{m.body}</div>
            </span>
            {m.taskId !== null && m.taskId !== undefined && (
              <button onClick={() => shell.setSelection({ kind: 'task', id: m.taskId as string })}>task</button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
