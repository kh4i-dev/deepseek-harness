/**
 * Orchestrate tab (spec §3.1) — goal form + lifecycle projection.
 *
 * Submit goes to `POST /goal` (autoPlan delegates decomposition to the AI
 * Auto-Planner); task lifecycle actions go through the narrow `/command`
 * API. The UI renders only what the bridge returns — missing data shows as
 * UNKNOWN, never guessed.
 */
import * as React from 'react'
import { bridge, CommandResult, type ProjectionResponse, type TaskRecord } from '../api'
import type { ShellState } from '../App'

interface Props {
  shell: ShellState
  projection: { data: ProjectionResponse | null; error: string | null }
}

const TASK_ACTIONS: Array<{ command: string; label: string; danger?: boolean }> = [
  { command: 'task.cancel', label: 'Cancel' },
  { command: 'task.resume', label: 'Resume' },
  { command: 'task.checkpoint', label: 'Checkpoint' },
  { command: 'task.merge', label: 'Merge' },
  { command: 'task.rollback', label: 'Rollback', danger: true },
]

export function OrchestrateTab({ shell, projection }: Props): React.JSX.Element {
  const [autoPlan, setAutoPlan] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [result, setResult] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [surface, setSurface] = React.useState<string[] | null>(null)

  React.useEffect(() => {
    let alive = true
    bridge.commandSurface().then((s) => { if (alive) setSurface(s.surface.commands) }).catch(() => { /* surface optional */ })
    return () => { alive = false }
  }, [])

  const canWrite = projection.error === null

  const submit = async () => {
    const text = shell.goalDraft.trim()
    if (text === '' || submitting) return
    setSubmitting(true)
    setError(null)
    setResult(null)
    try {
      const res = await bridge.goal(autoPlan ? { text, autoPlan: true } : { text })
      const goalId = typeof res.goalId === 'string' ? res.goalId : null
      setResult(goalId !== null ? `Đã nhận goal ${goalId} — theo dõi lifecycle bên dưới.` : 'Đã gửi goal tới host.')
      shell.setGoalDraft('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  const runCommand = async (command: string, task: TaskRecord) => {
    setError(null)
    try {
      const res: CommandResult = await bridge.command(command, { taskId: task.taskId })
      if (res.ok) setResult(`${command} → ${res.code ?? 'OK'} trên ${task.taskId}`)
      else setError(`${command} → ${res.code ?? 'REFUSED'}: ${res.reason ?? ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const goals = projection.data?.goals ?? []
  const tasks = projection.data?.tasks ?? []

  return (
    <div>
      <div className="card">
        <h3>Tạo goal</h3>
        <textarea
          value={shell.goalDraft}
          onChange={e => shell.setGoalDraft(e.target.value)}
          placeholder="Mô tả mục tiêu — ví dụ: 'Xây trang counter React với test'… (Enter gửi, Shift+Enter xuống dòng)"
          aria-label="Nội dung goal"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() }
          }}
        />
        <div className="row" style={{ marginTop: 8 }}>
          <label className="row" style={{ gap: 4 }}>
            <input type="checkbox" checked={autoPlan} onChange={e => setAutoPlan(e.target.checked)} />
            <span className="muted">AI Auto-Planner (tự chia task)</span>
          </label>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="primary" onClick={() => void submit()} disabled={!canWrite || submitting || shell.goalDraft.trim() === ''}>
            {submitting ? 'Đang gửi…' : 'Gửi goal'}
          </button>
        </div>
        {!canWrite && <p className="muted">Bridge không khả dụng — form khóa (fail-closed).</p>}
      </div>

      {error !== null && <div className="error-box" role="alert">{error}</div>}
      {result !== null && <div className="card"><span className="muted">{result}</span></div>}

      <div className="card">
        <h3>Goals ({goals.length})</h3>
        {goals.length === 0 && (
          <p className="muted">
            Chưa có goal. Gửi goal ở trên để bắt đầu — lifecycle: planning → routing → running → verifying → done.
          </p>
        )}
        {goals.map((g) => {
          const goalTasks = tasks.filter(t => t.goalId === g.goalId)
          return (
            <div key={g.goalId}>
              <div className="goal-item">
                <span className="title">
                  <button className="nav-item" style={{ padding: 0 }} onClick={() => shell.setSelection({ kind: 'goal', id: g.goalId })}>
                    <span className="mono">{g.goalId}</span>
                  </button>{' '}
                  <span className="muted">{typeof g.text === 'string' ? g.text.slice(0, 90) : ''}</span>
                </span>
                <span className={`badge ${String(g.verdict ?? '')}`}>{g.verdict == null ? 'chưa chốt' : String(g.verdict)}</span>
                <span className="muted">{goalTasks.length} tasks</span>
              </div>
              {goalTasks.map(t => (
                <div className="task-item" key={t.taskId} title={typeof t.statusReason === 'string' ? t.statusReason : undefined}>
                  <button className="nav-item" style={{ padding: 0 }} onClick={() => shell.setSelection({ kind: 'task', id: t.taskId })}>
                    <span className="title">{String(t.title ?? t.name ?? t.taskId)}</span>
                  </button>
                  <span className="muted">{String(t.executor ?? 'UNKNOWN')}</span>
                  <span className={`badge ${String(t.status ?? '')}`}>{String(t.status ?? 'UNKNOWN')}</span>
                  {TASK_ACTIONS.filter(a => surface === null || surface.includes(a.command)).map(a => (
                    <button
                      key={a.command}
                      className={a.danger ? 'danger' : undefined}
                      disabled={!canWrite}
                      onClick={() => void runCommand(a.command, t)}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
