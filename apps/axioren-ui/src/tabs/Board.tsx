/** Board tab (spec §3.3) — kanban projection of task lifecycle. Card click
 *  selects for the Inspector; lifecycle mutations happen on Orchestrate/Review
 *  via the command API (drag-to-move lands in M3 with the same endpoints). */
import * as React from 'react'
import type { ProjectionResponse } from '../api'
import type { ShellState } from '../App'

const COLUMNS = ['planning', 'routing', 'running', 'verifying', 'done', 'failed', 'blocked', 'cancelled'] as const

interface ProjectionProp {
  data: ProjectionResponse | null
  error: string | null
}

export function BoardTab({ shell, projection }: { shell: ShellState; projection: ProjectionProp }): React.JSX.Element {
  const tasks = projection.data?.tasks ?? []
  const byState = new Map<string, typeof tasks>()
  for (const t of tasks) {
    const key = String(t.status ?? 'UNKNOWN')
    const list = byState.get(key) ?? []
    list.push(t)
    byState.set(key, list)
  }
  const columns = [
    ...COLUMNS,
    ...[...byState.keys()].filter(k => !COLUMNS.includes(k as (typeof COLUMNS)[number])),
  ]

  if (tasks.length === 0) {
    return <p className="muted">Board trống — projection chưa có task nào. Tạo goal ở tab Orchestrate.</p>
  }
  return (
    <div className="kanban" role="list" aria-label="Task board">
      {columns.map(col => (
        <section className="kanban-col" key={col} aria-label={`Cột ${col}`}>
          <h4>{col} ({byState.get(col)?.length ?? 0})</h4>
          {(byState.get(col) ?? []).map(t => (
            <div className="task-item" key={t.taskId} role="listitem">
              <button className="nav-item" style={{ padding: 0 }} onClick={() => shell.setSelection({ kind: 'task', id: t.taskId })}>
                <span className="title mono">{t.taskId}</span>
              </button>
              <span className="muted">{String(t.executor ?? '?')}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
