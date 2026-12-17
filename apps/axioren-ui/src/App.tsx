/**
 * Axioren P6 shell — dark full-orchestration layout (spec §2): sidebar with
 * the fixed 8-tab order, topbar with engine status, one content tab at a
 * time, optional Inspector column. All data comes from the bridge through
 * `src/api.ts`; the shell itself computes nothing.
 */
import * as React from 'react'
import { bridge, usePoll } from './api'
import { OrchestrateTab } from './tabs/Orchestrate'
import { DirectTab } from './tabs/Direct'
import { BoardTab } from './tabs/Board'
import { GraphTab } from './tabs/Graph'
import { ReviewTab } from './tabs/Review'
import { AgentsTab } from './tabs/Agents'
import { ReplayTab } from './tabs/Replay'
import { AppsTab } from './tabs/Apps'
import { SettingsTab } from './tabs/Settings'

export interface TabDef {
  id: TabId
  label: string
}

export type TabId =
  | 'orchestrate' | 'direct' | 'board' | 'graph' | 'review'
  | 'agents' | 'replay' | 'apps' | 'settings'

/** Fixed order from spec §2 — sidebar renders exactly these, in this order. */
export const TABS: TabDef[] = [
  { id: 'orchestrate', label: 'Orchestrate' },
  { id: 'direct', label: 'Direct' },
  { id: 'board', label: 'Board' },
  { id: 'graph', label: 'Graph' },
  { id: 'review', label: 'Review' },
  { id: 'agents', label: 'Agents' },
  { id: 'replay', label: 'Replay' },
  { id: 'apps', label: 'Apps' },
]

export interface Selection {
  kind: 'goal' | 'task'
  id: string
}

export interface ShellState {
  selection: Selection | null
  setSelection: (sel: Selection | null) => void
  /** Goal draft survives tab switches (spec §3.1: chuyển tab giữ bản nháp). */
  goalDraft: string
  setGoalDraft: (text: string) => void
  /** Cross-tab navigation (empty-state CTAs link to Work/Orchestrate). */
  navigate: (tab: TabId) => void
}

export function App(): React.JSX.Element {
  const [tab, setTab] = React.useState<TabId>('orchestrate')
  const [inspectorOpen, setInspectorOpen] = React.useState(false)
  const [selection, setSelection] = React.useState<Selection | null>(null)
  const [goalDraft, setGoalDraft] = React.useState('')
  const [theme, setTheme] = React.useState<'dark' | 'light'>('dark')

  React.useEffect(() => {
    document.body.dataset.theme = theme
  }, [theme])

  const health = usePoll(() => bridge.health(), 5_000)
  const projection = usePoll(() => bridge.projection(), 3_000)

  const engineOk = health.data !== null && health.error === null
  const goalCount = projection.data?.goals.length ?? 0
  const taskCount = projection.data?.tasks.length ?? 0

  const shell: ShellState = { selection, setSelection, goalDraft, setGoalDraft, navigate: setTab }

  const counts: Partial<Record<TabId, number>> = {
    orchestrate: goalCount,
    board: taskCount,
  }

  return (
    <div className={inspectorOpen ? 'app with-inspector' : 'app'}>
      <nav className="sidebar" aria-label="Điều hướng chính">
        <div className="brand"><span className="logo">A</span> Axioren</div>
        <div className={`engine-badge ${health.error !== null ? 'err' : engineOk ? 'ok' : ''}`}>
          <span className="dot" />
          {health.error !== null ? 'AXIOREN — bridge lỗi' : engineOk ? 'AXIOREN — ready' : 'AXIOREN — kết nối…'}
        </div>
        {TABS.map(t => (
          <button
            key={t.id}
            className={tab === t.id ? 'nav-item active' : 'nav-item'}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            {t.label}
            {(() => { const c = counts[t.id]; return c !== undefined && c > 0 ? <span className="count">{c}</span> : null })()}
          </button>
        ))}
        <div className="spacer" />
        <button className={tab === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('settings')}>
          Settings
        </button>
      </nav>

      <div className="main">
        <header className="topbar">
          <h1>{TABS.find(t => t.id === tab)?.label ?? 'Settings'}</h1>
          <span className="meta">
            {projection.data !== null
              ? `eventSeq ${projection.data.eventSeq} · ${goalCount} goals · ${taskCount} tasks`
              : 'đang tải projection…'}
          </span>
          <span className="spacer" />
          <button onClick={() => setInspectorOpen(v => !v)} aria-pressed={inspectorOpen}>Inspector</button>
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </header>

        <div className="tab-content">
          {projection.error !== null && tab !== 'settings' && (
            <div className="error-box" role="alert">
              Mất kết nối bridge: {projection.error} — các thao tác ghi bị khóa cho đến khi kết nối khôi phục.
            </div>
          )}
          {tab === 'orchestrate' && <OrchestrateTab shell={shell} projection={projection} />}
          {tab === 'direct' && <DirectTab />}
          {tab === 'board' && <BoardTab shell={shell} projection={projection} />}
          {tab === 'graph' && <GraphTab shell={shell} />}
          {tab === 'review' && <ReviewTab shell={shell} />}
          {tab === 'agents' && <AgentsTab shell={shell} projection={projection} />}
          {tab === 'replay' && <ReplayTab shell={shell} />}
          {tab === 'apps' && <AppsTab shell={shell} />}
          {tab === 'settings' && <SettingsTab />}
        </div>
      </div>

      {inspectorOpen && (
        <aside className="inspector" aria-label="Inspector">
          <h2>Inspector</h2>
          {selection === null ? (
            <p className="muted">Chọn một goal hoặc task để xem chi tiết projection.</p>
          ) : (
            <InspectorBody selection={selection} />
          )}
        </aside>
      )}
    </div>
  )
}

function InspectorBody({ selection }: { selection: Selection }): React.JSX.Element {
  const projection = usePoll(() => bridge.projection(), 3_000)
  const events = usePoll(() => bridge.events(0), 10_000)
  const record =
    selection.kind === 'goal'
      ? projection.data?.goals.find(g => g.goalId === selection.id)
      : projection.data?.tasks.find(t => t.taskId === selection.id)
  if (record === undefined) return <p className="muted">UNKNOWN — bản ghi không có trong projection hiện tại.</p>
  const entries = Object.entries(record).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
  // Trajectory: 1:1 với event log thật — mỗi lượt dispatcher.run là một dòng
  // (model/turns/toolCalls/usage/stop reason); UI không tự bịa turn (spec §3.9).
  const trajectory = (events.data?.events ?? []).filter(e =>
    e.type === 'axio.dispatcher.run' &&
    (selection.kind === 'task' ? e.taskId === selection.id : e.goalId === selection.id),
  )
  return (
    <div className="col">
      {entries.map(([k, v]) => (
        <div className="field" key={k}>
          <div className="k">{k}</div>
          <div className="v">{String(v)}</div>
        </div>
      ))}
      <div className="field">
        <div className="k">Trajectory ({trajectory.length} dispatcher runs)</div>
        {trajectory.length === 0 && <div className="v muted">chưa có run nào trong event log</div>}
        {trajectory.map((e) => {
          const p = (e.payload ?? {}) as Record<string, unknown>
          return (
            <div className="v" key={e.seq} style={{ marginBottom: 6 }}>
              #{e.seq} · {new Date(e.at).toLocaleTimeString()} · {String(p.model ?? '?')}
              <br />
              turns={String(p.turns ?? '?')} tools={String(p.toolCalls ?? '?')} tokens={String(p.usedTokens ?? '?')}
              <br />
              stop={String(p.stoppedBy ?? p.stopReason ?? '?')}
              {p.error !== null && p.error !== undefined ? ` · lỗi: ${String(p.error)}` : ''}
            </div>
          )
        })}
      </div>
    </div>
  )
}
