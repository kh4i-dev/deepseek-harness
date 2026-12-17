/** Replay tab (spec §3.7) — replay a run from the canonical event log.
 *  The bridge folds the journal at the chosen seq (read-only, no side-effect
 *  re-execution); the UI only renders that projection. Keyboard: ArrowUp/Down
 *  move focus, Enter/Space open the focused event, Live returns to head. */
import * as React from 'react'
import { bridge, usePoll, type OrchestrationResponse } from '../api'
import type { ShellState } from '../App'

interface Props {
  shell: ShellState
}

export function ReplayTab({ shell }: Props): React.JSX.Element {
  const live = usePoll<OrchestrationResponse>(() => bridge.orchestration(), 5_000)
  const [replaySeq, setReplaySeq] = React.useState<number | null>(null)
  const [focused, setFocused] = React.useState(0)

  const replay = usePoll<OrchestrationResponse>(
    () => (replaySeq === null ? Promise.resolve(live.data as OrchestrationResponse) : bridge.orchestration(replaySeq)),
    0,
    [replaySeq],
  )
  const current = replaySeq === null ? live.data : replay.data

  const timeline = live.data?.timeline ?? []

  React.useEffect(() => {
    if (focused >= timeline.length && timeline.length > 0) setFocused(timeline.length - 1)
  }, [timeline.length, focused])

  const openFocused = () => {
    const ev = timeline[focused]
    if (ev !== undefined) setReplaySeq(ev.seq)
  }

  if (timeline.length === 0 && live.error === null) {
    return (
      <div className="card">
        <h3>Replay</h3>
        <p className="muted">Chưa có event nào trong journal — replay cần dữ liệu run thật.</p>
        <button className="primary" onClick={() => shell.navigate('orchestrate')}>Đến Work (Orchestrate)</button>
      </div>
    )
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) 1.4fr', gap: 12 }}>
      <div className="card" style={{ margin: 0 }}>
        <h3>Timeline ({timeline.length} events)</h3>
        <div
          role="listbox"
          aria-label="Event timeline"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setFocused(f => Math.min(f + 1, timeline.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setFocused(f => Math.max(f - 1, 0)) }
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFocused() }
          }}
          style={{ maxHeight: '60vh', overflowY: 'auto' }}
        >
          {timeline.map((ev, i) => (
            <div
              key={ev.seq}
              role="option"
              aria-selected={replaySeq === ev.seq}
              className="task-item"
              style={i === focused ? { outline: '1px solid var(--accent)' } : undefined}
              onMouseEnter={() => setFocused(i)}
              onDoubleClick={() => setReplaySeq(ev.seq)}
            >
              <span className="mono muted">#{ev.seq}</span>
              <span className="title mono" style={{ whiteSpace: 'normal' }}>{ev.type}</span>
              <span className="muted" style={{ fontSize: 11 }}>{new Date(ev.at).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ margin: 0 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>
            {replaySeq === null ? 'Live' : `Replay @ seq ${replaySeq}`}
          </h3>
          <span className="spacer" style={{ flex: 1 }} />
          {replaySeq !== null && <button onClick={() => setReplaySeq(null)}>Live trở lại</button>}
        </div>
        {replay.error !== null && <div className="error-box" role="alert">{replay.error}</div>}
        {current !== null && current.replay !== null && (
          <p className="muted">
            Snapshot tại seq {current.replay.seq} / head {current.replay.headSeq}
            {current.replay.known ? '' : ' — seq ngoài phạm vi journal (UI hiển thị UNKNOWN, không kẹp về head)'}
          </p>
        )}
        {current !== null ? (
          <details>
            <summary className="muted" style={{ cursor: 'pointer' }}>Projection tại seq này (read-only fold)</summary>
            <pre className="mono" style={{ whiteSpace: 'pre-wrap', fontSize: 11, maxHeight: '50vh', overflowY: 'auto' }}>
              {JSON.stringify(current.projection, null, 2)}
            </pre>
          </details>
        ) : (
          <p className="muted">Đang tải…</p>
        )}
      </div>
    </div>
  )
}
