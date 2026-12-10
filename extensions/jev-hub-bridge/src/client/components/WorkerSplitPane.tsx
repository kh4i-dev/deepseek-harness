import React, { memo, useMemo, useState } from 'react'
import type { BridgeGoal, BridgeTask, SwarmExchange } from '../types.ts'
import { DOT_KIND, STATUS_LABEL } from '../styles.ts'
import { resolveTaskModelOrExecutor } from '../state/swarm-store.ts'
import { AxButton } from './Primitives.tsx'
import { TaskWorktreeSection } from './SwarmAndWorktrees.tsx'
import { LeaderIcon } from './Icons.tsx'

export interface WorkerSplitPaneProps {
  task: BridgeTask
  goal: BridgeGoal | null
  exchanges: readonly SwarmExchange[]
  replaySeq: number | null
  commands: Set<string>
  stoppable: readonly { taskId: string; expectedFence: number; expectedStateVersion: number }[]
  onCommand: (cmd: string, payload: Record<string, unknown>) => Promise<void> | void
  busy: boolean
  onRefresh: () => void
  headerActions?: React.ReactNode
  showFooterReply?: boolean
}

export const WorkerSplitPane = memo(function WorkerSplitPane({
  task,
  goal,
  exchanges,
  replaySeq,
  commands,
  stoppable,
  onCommand,
  busy,
  onRefresh,
  headerActions,
  showFooterReply = true,
}: WorkerSplitPaneProps) {
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const stopInfo = stoppable.find((s) => s.taskId === task.taskId)
  const canStop = Boolean(commands.has('worker.stop') && task.status === 'running' && stopInfo)
  const taskFiles = task.artifact?.files ?? []
  const taskSwarm = useMemo(
    () => exchanges.filter((ex) => ex.taskId === task.taskId || ex.to === task.name || ex.from === task.name).slice(-8),
    [exchanges, task.taskId, task.name],
  )

  const sendWorkerReply = async () => {
    if (!goal?.goalId || !reply.trim() || sending) return
    setSending(true)
    try {
      const res = await fetch('/axio-bridge/swarm/message', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          goalId: goal.goalId,
          taskId: task.taskId,
          from: 'operator',
          to: task.name ?? task.taskId,
          topic: 'handoff',
          body: reply.trim(),
        }),
      })
      if (res.ok) {
        setReply('')
        onRefresh()
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0 }}>
      <div className="ax-orca-tabstrip">
        <div className="ax-orca-tabs">
          <div className="ax-orca-tab" data-active="true">
            <span className="ax-dot" data-kind={DOT_KIND[task.status] ?? 'idle'} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>{task.name ?? task.taskId}</span>
            <span className="ax-caption ax-mono">{resolveTaskModelOrExecutor(task)}</span>
          </div>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flex: '0 0 auto' }}>
          {canStop && stopInfo ? (
            <AxButton
              label="Stop"
              size="sm"
              disabled={busy}
              onClick={() => onCommand('worker.stop', { taskId: task.taskId, expectedFence: stopInfo.expectedFence, expectedStateVersion: stopInfo.expectedStateVersion })}
            />
          ) : null}
          {headerActions ?? null}
        </div>
      </div>

      <div className="ax-orca-thread" style={{ padding: '12px 14px', gap: 10 }}>
        <div className="ax-orca-spawn-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden', flex: '1 1 auto' }}>
            <LeaderIcon size={12} />
            <span className="ax-caption" style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }}>Task from coordinator</span>
            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {(goal?.text ?? 'Goal run').slice(0, 64)}
            </span>
          </span>
          <span className="ax-caption ax-mono" style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }}>{`${task.attempts?.count ?? 0}/${task.attempts?.max ?? '?'}`}</span>
        </div>

        <div className="ax-orca-worked-row">
          <span>{`${STATUS_LABEL[task.status] ?? task.status} · verify ${task.verify?.passed === true ? 'PASS' : (task.verify?.passed === false ? 'FAIL' : 'pending')}`}</span>
          {task.dispatcher?.usedTokens ? <span className="ax-mono">{`· ${task.dispatcher.usedTokens.toLocaleString()} tok`}</span> : null}
        </div>

        {task.statusReason ? (
          <div
            className="ax-caption"
            data-tone={task.status === 'failed' || task.status === 'blocked' || task.status === 'merge_conflict' ? 'bad' : undefined}
            style={{
              padding: '7px 10px',
              borderRadius: 7,
              background: 'var(--dsw-alias-card-fill, #141415)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            {task.statusReason}
          </div>
        ) : null}

        {taskFiles.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {taskFiles.map((f, i) => (
              <div key={`${f.path ?? i}`} className="ax-orca-file-line">
                <span className="ax-mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`Artifact · ${f.path ?? 'file'}`}</span>
                <span className="ax-diff-pill">tracked</span>
              </div>
            ))}
          </div>
        ) : null}

        {taskSwarm.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {taskSwarm.map((ex, idx) => (
              <div key={`${ex.seq ?? idx}`} className="ax-orca-update-card">
                <div className="ax-orca-update-head">
                  <span className="ax-caption">{`${ex.from ?? 'worker'} → ${ex.to ?? 'all'} (${ex.topic ?? 'note'})`}</span>
                  <span className="ax-caption ax-mono">{`#${ex.seq ?? '—'}`}</span>
                </div>
                <div className="ax-orca-update-body" style={{ padding: '7px 10px', fontSize: 12 }}>
                  {ex.summary ?? ''}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <TaskWorktreeSection task={task} replaySeq={replaySeq} commands={commands} onCommand={onCommand} busy={busy} />
      </div>

      {showFooterReply && goal?.goalId ? (
        <div className="ax-orca-composer-wrap" style={{ padding: '8px 12px 10px' }}>
          <div className="ax-orca-composer" style={{ padding: '7px 10px', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="text"
                placeholder={`Message worker ${task.name ?? task.taskId}…`}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void sendWorkerReply() } }}
                style={{ flex: '1 1 auto', minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: 'inherit', fontSize: 12.5 }}
              />
              <button
                type="button"
                className="ax-orca-send-btn"
                style={{ width: 24, height: 24, fontSize: 12 }}
                disabled={!reply.trim() || sending}
                onClick={() => { void sendWorkerReply() }}
                aria-label="Send message to worker"
              >
                ↑
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
})
