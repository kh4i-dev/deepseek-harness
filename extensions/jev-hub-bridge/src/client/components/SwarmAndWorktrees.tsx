import React, { useEffect, useMemo, useState } from 'react'
import type { BridgeGoal, BridgeTask, ExecutorInfo, GraphInspectorTarget, ModelsCatalog, OrchestrationSnapshotData, SwarmExchange } from '../types.ts'
import { AVAILABILITY_TONE, AXIO_CONSTANTS, DOT_KIND, STATUS_TONE, displayStatus } from '../styles.ts'
import { fmtBytes, resolveTaskModelOrExecutor } from '../state/swarm-store.ts'
import { discardTaskWorktree, showToast } from '../state/session-mode-store.ts'
import { AxButton, EmptyState, KeyVal, StatusChip, UnifiedDiffView } from './Primitives.tsx'

export function SwarmBoardPane({
  goalId,
  exchanges,
  filterTaskId = null,
  onPosted,
}: {
  goalId?: string | null
  exchanges: readonly SwarmExchange[]
  filterTaskId?: string | null
  onPosted?: () => void
}) {
  const [bodyText, setBodyText] = useState('')
  const [topic, setTopic] = useState<'contract' | 'handoff' | 'blocker'>('contract')
  const [posting, setPosting] = useState(false)

  const items = useMemo(() => {
    return exchanges.filter((ex) => {
      if (goalId && ex.goalId && ex.goalId !== goalId) return false
      if (filterTaskId && ex.taskId !== filterTaskId) return false
      return true
    }).slice(-60).reverse()
  }, [exchanges, goalId, filterTaskId])

  const sendMessage = async () => {
    if (!goalId || !bodyText.trim() || posting) return
    setPosting(true)
    try {
      const res = await fetch('/axio-bridge/swarm/message', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ goalId, taskId: filterTaskId, from: 'operator', to: filterTaskId ?? 'all', topic, body: bodyText.trim() }),
      })
      if (res.ok) {
        setBodyText('')
        onPosted?.()
      } else {
        const failure = (await res.json().catch(() => null)) as { error?: string } | null
        showToast('bad', failure?.error ?? `Message not sent (HTTP ${res.status})`)
      }
    } catch (error: unknown) {
      showToast('bad', `Message not sent: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setPosting(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="ax-scroll" style={{ flex: '1 1 auto' }}>
        {items.length === 0 ? (
          <div className="ax-caption" style={{ padding: '14px 12px' }}>
            {goalId ? 'No swarm exchanges recorded for this mission yet.' : 'Start an Orchestrate run to stream agent-to-agent messages.'}
          </div>
        ) : items.map((ex, idx) => {
          const isFailover = ex.topic === 'failover'
          const isBlocker = ex.topic === 'blocker'
          return (
            <div key={`${ex.seq ?? idx}-${ex.kind}`} className="ax-swarm-item">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500, minWidth: 0 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`${ex.from ?? 'worker'} → ${ex.to ?? 'all'}`}</span>
                  {ex.topic ? (
                    <span className="ax-pill" data-tone={isFailover ? 'warn' : (isBlocker ? 'bad' : 'muted')}>
                      {ex.topic}
                    </span>
                  ) : null}
                </span>
                <span className="ax-caption ax-mono">{`#${ex.seq ?? '—'}`}</span>
              </div>
              <div className="ax-caption">{ex.summary ?? ''}</div>
            </div>
          )
        })}
      </div>
      {goalId ? (
        <div style={{ display: 'flex', gap: 6, padding: '8px 10px', borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`, flex: '0 0 auto' }}>
          <select
            aria-label="Message topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value as 'contract' | 'handoff' | 'blocker')}
            style={{ borderRadius: 7, border: `1px solid ${AXIO_CONSTANTS.BORDER}`, background: 'transparent', color: 'inherit', fontSize: 12, padding: '0 6px' }}
          >
            <option value="contract">contract</option>
            <option value="handoff">handoff</option>
            <option value="blocker">blocker</option>
          </select>
          <input
            type="text"
            aria-label="Message swarm workers"
            placeholder="Message swarm workers…"
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void sendMessage() } }}
            style={{ flex: '1 1 auto', minWidth: 0, height: 28, borderRadius: 7, border: `1px solid ${AXIO_CONSTANTS.BORDER}`, background: 'transparent', color: 'inherit', padding: '0 8px', fontSize: 12 }}
          />
          <AxButton label="Send" size="sm" variant="primary" disabled={!bodyText.trim() || posting} onClick={() => { void sendMessage() }} />
        </div>
      ) : null}
    </div>
  )
}

const MERGEABLE_STATUS: ReadonlySet<string> = new Set(['done', 'merge_conflict'])
const ACTIVE_STATUS: ReadonlySet<string> = new Set(['accepted', 'running', 'verifying', 'recovering', 'interrupted'])

export function WorktreesPane({
  goal,
  commands,
  onCommand,
  busy,
}: {
  goal: BridgeGoal | null
  commands: Set<string>
  onCommand: (cmd: string, payload: Record<string, unknown>) => Promise<void> | void
  busy: boolean
}) {
  const tasks = goal?.tasks ?? []
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() => tasks[0]?.taskId ?? null)
  const [diffBody, setDiffBody] = useState<{ ok?: boolean; patch?: string; error?: string } | null>(null)

  const targetId = tasks.some((t) => t.taskId === selectedTaskId) ? selectedTaskId : (tasks[0]?.taskId ?? null)
  const targetStatus = tasks.find((t) => t.taskId === targetId)?.status

  useEffect(() => {
    if (!targetId || typeof fetch !== 'function') { setDiffBody(null); return undefined }
    let cancelled = false
    setDiffBody(null)
    fetch(`/axio-bridge/tasks/${encodeURIComponent(targetId)}/diff`, { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => r.json().catch(() => null))
      .then((b: { ok?: boolean; patch?: string; error?: string } | null) => { if (!cancelled) setDiffBody(b ?? { ok: false, error: 'the server sent no readable answer' }) })
      .catch((error: unknown) => { if (!cancelled) setDiffBody({ ok: false, error: String(error) }) })
    return () => { cancelled = true }
  }, [targetId, targetStatus])

  if (tasks.length === 0) {
    return <EmptyState what="No worktrees yet" hint="Dispatch an Orchestrate run to inspect isolated git worktree diffs and merge cleanly." />
  }

  const activeTask = tasks.find((t) => t.taskId === targetId) ?? tasks[0]
  const fence = Math.max(1, Number(activeTask?.attempts?.count ?? 1))
  const hasWorktree = Boolean(activeTask?.workspace?.branch) && activeTask?.workspace?.status !== 'released' && activeTask?.merge?.status !== 'merged'
  const canMerge = hasWorktree && commands.has('task.merge') && MERGEABLE_STATUS.has(activeTask?.status ?? '')
  const canDiscard = hasWorktree && !ACTIVE_STATUS.has(activeTask?.status ?? '')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, overflowY: 'auto', flex: '1 1 auto' }}>
      {tasks.map((t) => (
        <button
          type="button"
          key={t.taskId}
          className="ax-rail-item"
          data-active={t.taskId === targetId ? 'true' : undefined}
          onClick={() => setSelectedTaskId(t.taskId)}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 500, fontSize: 12 }}>{t.name ?? t.taskId}</span>
            <StatusChip status={displayStatus(t)} />
          </div>
          <div className="ax-caption ax-mono">{t.workspace?.branch ?? 'Shared workspace (no branch)'}</div>
        </button>
      ))}
      {activeTask ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`, paddingTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 500, fontSize: 12 }}>{`Diff · ${activeTask.name ?? activeTask.taskId}`}</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {canMerge ? (
                <AxButton label="Merge" size="sm" variant="primary" disabled={busy} onClick={() => onCommand('task.merge', { taskId: activeTask.taskId, expectedFence: fence })} />
              ) : null}
              {canDiscard ? (
                <AxButton
                  label="Discard"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => { void discardTaskWorktree(activeTask.taskId, activeTask.workspace?.branch) }}
                />
              ) : null}
            </div>
          </div>
          {activeTask.merge?.status === 'merged' ? <div className="ax-caption" data-tone="ok">{`Merged into ${activeTask.merge.targetBranch ?? 'the base branch'}`}</div> : null}
          {diffBody === null ? <div className="ax-caption" role="status">Loading diff…</div>
            : diffBody.ok === false ? <div className="ax-caption" role="alert" data-tone="bad">{`Diff unavailable: ${diffBody.error ?? 'unknown error'}`}</div>
              : <UnifiedDiffView patch={diffBody.patch} />}
        </div>
      ) : null}
    </div>
  )
}

export function TaskWorktreeSection({
  task,
  replaySeq,
  commands,
  onCommand,
  busy,
}: {
  task: BridgeTask
  replaySeq: number | null
  commands: Set<string>
  onCommand?: (cmd: string, payload: Record<string, unknown>) => void
  busy: boolean
}) {
  const [diffState, setDiffState] = useState<{ ok: boolean; body: { ok?: boolean; branch?: string; patch?: string } | null } | null>(null)
  const [checkpointsState, setCheckpointsState] = useState<{ ok: boolean; body: { checkpoints?: { turn?: number; ref?: string | null; sha?: string | null }[] } | null } | null>(null)
  const taskId = task.taskId

  useEffect(() => {
    if (!taskId || replaySeq != null || typeof fetch !== 'function') return undefined
    let cancelled = false
    fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/diff`, { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => r.json().catch(() => null).then((body) => ({ ok: r.ok, body })))
      .then((res) => { if (!cancelled) setDiffState(res) })
      .catch(() => { if (!cancelled) setDiffState(null) })
    fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/checkpoints`, { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => r.json().catch(() => null).then((body) => ({ ok: r.ok, body })))
      .then((res) => { if (!cancelled) setCheckpointsState(res) })
      .catch(() => { if (!cancelled) setCheckpointsState(null) })
    return () => { cancelled = true }
  }, [taskId, replaySeq, task.status])

  const ws = task.workspace ?? null
  const merge = task.merge ?? null
  const diffBody = diffState?.body ?? null
  const checkpoints = Array.isArray(checkpointsState?.body?.checkpoints) ? checkpointsState.body.checkpoints : (task.checkpoints ?? [])
  const fence = Math.max(1, Number(task.attempts?.count ?? 1))
  const hasWorktree = Boolean(ws?.branch || diffBody?.branch) && ws?.status !== 'released' && replaySeq == null && merge?.status !== 'merged'
  const canMerge = hasWorktree && commands.has('task.merge') && MERGEABLE_STATUS.has(task.status)
  const canDiscard = hasWorktree && !ACTIVE_STATUS.has(task.status)
  const canRollback = commands.has('task.rollback') && replaySeq == null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-axio-detail-worktree="true">
      <KeyVal
        rows={[
          ws ? { key: 'Workspace', value: `${ws.mode ?? 'shared'}${ws.branch ? ` · ${ws.branch}` : ''}` } : null,
          merge ? { key: 'Merge', tone: merge.status === 'merged' ? 'ok' : merge.status === 'merge_conflict' ? 'bad' : undefined, value: merge.status ?? 'pending' } : null,
        ]}
      />
      {canMerge || canDiscard ? (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {canMerge ? <AxButton
            label="Merge to base"
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => onCommand?.('task.merge', { taskId, expectedFence: fence })}
            attributes={{ 'data-axio-task-cmd': `${taskId}:task.merge` }}
          /> : null}
          {canDiscard ? <AxButton
            label="Discard"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => { void discardTaskWorktree(taskId, ws?.branch ?? diffBody?.branch) }}
            attributes={{ 'data-axio-task-cmd': `${taskId}:task.discard` }}
          /> : null}
        </div>
      ) : null}
      {diffBody?.ok ? <UnifiedDiffView patch={diffBody.patch} /> : null}
      {checkpoints.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="ax-caption">{`Checkpoints (${checkpoints.length})`}</div>
          {checkpoints.slice(-4).map((cp, idx) => (
            <div key={cp.ref ?? cp.sha ?? idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span className="ax-mono">{`t${cp.turn ?? '?'} · ${String(cp.sha ?? '').slice(0, 7)}`}</span>
              {canRollback ? (
                <AxButton
                  label="Rollback"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => onCommand?.('task.rollback', { taskId, expectedFence: fence, toCheckpoint: cp.turn, sha: cp.sha })}
                  attributes={{ 'data-axio-task-cmd': `${taskId}:task.rollback` }}
                />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function NodeInspectorPane({
  node,
  goal,
  exchanges,
  replaySeq,
  commands,
  stoppable,
  onCommand,
  busy,
  onClose,
  onRefresh,
}: {
  node: GraphInspectorTarget | null
  goal: BridgeGoal | null
  exchanges: readonly SwarmExchange[]
  replaySeq: number | null
  commands: Set<string>
  stoppable: readonly { taskId: string; expectedFence: number; expectedStateVersion: number }[]
  onCommand: (cmd: string, payload: Record<string, unknown>) => void
  busy: boolean
  onClose?: () => void
  onRefresh?: () => void
}) {
  if (!node) return null
  const task = (node.task?.taskId ? goal?.tasks?.find((t) => t.taskId === node.task?.taskId) : null) ?? node.task ?? null
  const stopInfo = task ? stoppable.find((s) => s.taskId === task.taskId) : null
  const canStop = Boolean(task && commands.has('worker.stop') && task.status === 'running' && stopInfo)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="ax-subtabs">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className="ax-dot" data-kind={DOT_KIND[task ? displayStatus(task) : node.status] ?? 'idle'} />
          <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.title}</span>
        </div>
        {onClose ? <AxButton label="✕" size="sm" variant="ghost" onClick={onClose} /> : null}
      </div>
      <div className="ax-scroll" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12, flex: '1 1 auto' }}>
        {task ? (
          <>
            <KeyVal
              rows={[
                { key: 'Status', value: <StatusChip status={displayStatus(task)} /> },
                { key: 'Model / Executor', value: resolveTaskModelOrExecutor(task) },
                { key: 'Attempts', value: `${task.attempts?.count ?? 0}/${task.attempts?.max ?? '?'}` },
                { key: 'Verify', tone: task.verify?.passed === true ? 'ok' : task.verify?.passed === false ? 'bad' : undefined, value: task.verify?.passed === true ? 'PASS' : task.verify?.passed === false ? 'FAIL' : (task.verify?.source ?? 'Pending') },
                task.review?.verdict ? { key: 'Review', tone: task.review.verdict === 'approved' ? 'ok' : 'bad', value: task.review.verdict } : null,
              ]}
            />
            {task.statusReason ? (
              <div
                className="ax-caption"
                data-tone={displayStatus(task) === 'failed' || displayStatus(task) === 'blocked' || displayStatus(task) === 'merge_conflict' ? 'bad' : undefined}
                style={{
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08))',
                  border: `1px solid ${AXIO_CONSTANTS.BORDER}`,
                }}
              >
                {task.statusReason}
              </div>
            ) : null}
            {canStop && stopInfo ? (
              <div>
                <AxButton
                  label="Stop Worker"
                  size="sm"
                  disabled={busy}
                  onClick={() => onCommand('worker.stop', { taskId: task.taskId, expectedFence: stopInfo.expectedFence })}
                />
              </div>
            ) : null}
            <TaskWorktreeSection task={task} replaySeq={replaySeq} commands={commands} onCommand={onCommand} busy={busy} />
            <div style={{ borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`, paddingTop: 10 }}>
              <div className="ax-caption" style={{ marginBottom: 6 }}>Node Swarm Activity</div>
              <SwarmBoardPane goalId={goal?.goalId} exchanges={exchanges} filterTaskId={task.taskId} onPosted={onRefresh} />
            </div>
          </>
        ) : (
          <KeyVal
            rows={[
              { key: 'Role', value: node.kind === 'repo' ? 'Live Workspace Resource' : node.kind === 'leader' ? 'Planner & Coordinator' : 'Verification & Merge Gate' },
              { key: 'Detail', value: node.subtitle },
              { key: 'Scope', value: node.meta ?? 'Workspace-wide' },
            ]}
          />
        )}
      </div>
    </div>
  )
}

export function ProvidersPopoverBody({
  catalog,
  data,
  commands,
  onCommand,
  busy,
}: {
  catalog: ModelsCatalog
  data: OrchestrationSnapshotData | null
  commands: Set<string>
  onCommand: (cmd: string, payload: Record<string, unknown>) => void
  busy: boolean
}) {
  const [liveAdapters, setLiveAdapters] = useState<readonly ExecutorInfo[] | null>(null)
  useEffect(() => {
    if (typeof fetch !== 'function') return undefined
    let cancelled = false
    fetch('/axio-bridge/adapters', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { ok?: boolean; adapters?: ExecutorInfo[] } | null) => {
        if (!cancelled && b?.ok && Array.isArray(b.adapters)) setLiveAdapters(b.adapters)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [data?.headSeq])

  const executors = liveAdapters ?? data?.views?.apps?.executors ?? []
  const groups = catalog.groups ?? []

  return (
    <div className="ax-popover-body" style={{ padding: 10, gap: 10 }}>
      <div className="ax-popover-sec" style={{ paddingLeft: 0 }}>DSH Live LLM Providers</div>
      {groups.length === 0 ? (
        <div className="ax-caption">No active providers in DSH catalog. Configure API keys in Settings → Models.</div>
      ) : groups.map((g) => (
        <div key={g.id} className="ax-dock-worker-row">
          <span style={{ fontWeight: 500 }}>{g.name ?? g.id}</span>
          <span className="ax-pill" data-tone="ok">{`${g.models?.length ?? 0} models`}</span>
        </div>
      ))}
      <div className="ax-popover-sec" style={{ paddingLeft: 0, marginTop: 4 }}>BYOA &amp; Runtime Executors</div>
      {executors.map((ex) => {
        const probing = liveAdapters === null && ex.probe == null && ex.availability == null
        const rawState = ex.probe?.state ?? ex.availability?.state ?? (ex.available === true ? 'HEALTHY' : (ex.available === false ? 'OFFLINE' : 'UNCHECKED'))
        const disabled = ex.disabled === true
        const avLabel = disabled
          ? 'Disabled'
          : probing
            ? 'Checking…'
            : rawState === 'HEALTHY'
              ? 'Ready'
              : rawState === 'OFFLINE'
                ? 'Offline'
                : rawState === 'UNSUPPORTED'
                  ? 'Unsupported'
                  : 'Unchecked'
        const versionHint = typeof ex.probe?.version === 'string' && ex.probe.version.trim()
          ? ex.probe.version.trim().slice(0, 28)
          : null
        return (
          <div key={ex.id} className="ax-dock-worker-row" data-axio-provider-row={ex.id}>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ex.displayName ?? ex.title ?? ex.id}</span>
              {versionHint ? <span className="ax-caption ax-mono" style={{ fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{versionHint}</span> : null}
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: '0 0 auto' }}>
              <span className="ax-pill" data-tone={disabled ? 'warn' : (AVAILABILITY_TONE[rawState] ?? 'muted')}>
                {avLabel}
              </span>
              {commands.has('adapter.test') ? (
                <AxButton label="Probe" size="sm" variant="ghost" disabled={busy} onClick={() => onCommand('adapter.test', { adapterId: ex.id })} />
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function PermissionsPopoverBody({
  data,
  commands,
  onCommand,
  busy,
}: {
  data: OrchestrationSnapshotData | null
  commands: Set<string>
  onCommand: (cmd: string, payload: Record<string, unknown>) => void
  busy: boolean
}) {
  const [liveDock, setLiveDock] = useState<{ fullAccess?: { enabled?: boolean }; items?: { id: string; title?: string; status?: string }[] } | null>(null)
  const [reason, setReason] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (typeof fetch !== 'function') return undefined
    let cancelled = false
    fetch('/axio-bridge/permissions/dock', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { ok?: boolean; fullAccess?: { enabled?: boolean }; items?: { id: string; title?: string; status?: string }[] } | null) => {
        if (!cancelled && b?.ok) setLiveDock(b)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [data?.headSeq])

  const dock = liveDock ?? data?.views?.permissionDock ?? { fullAccess: { enabled: false }, items: [] }
  const isFullAccess = dock.fullAccess?.enabled === true
  const canToggle = commands.has('sandbox.toggleFullAccess')
  const items = Array.isArray(dock.items) ? dock.items : []

  return (
    <div className="ax-popover-body" style={{ padding: 10, gap: 10 }} data-axio-permission-dock="true">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 500 }}>Sandbox Full Access</div>
          <div className="ax-caption">{isFullAccess ? 'Unconfined write mode' : 'Restricted OS containment'}</div>
        </div>
        <AxButton
          label={isFullAccess ? 'Disable' : 'Enable'}
          size="sm"
          variant={isFullAccess ? 'outline' : 'primary'}
          disabled={busy || !canToggle}
          onClick={() => setConfirmOpen((v) => !v)}
          attributes={{ 'data-axio-full-access-toggle': 'true' }}
        />
      </div>
      {confirmOpen ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            type="text"
            placeholder="Audited reason…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={{ height: 28, borderRadius: 7, border: `1px solid ${AXIO_CONSTANTS.BORDER}`, background: 'transparent', color: 'inherit', padding: '0 8px', fontSize: 12 }}
          />
          <AxButton
            label="Confirm"
            size="sm"
            variant="primary"
            disabled={busy || !reason.trim()}
            onClick={() => {
              onCommand('sandbox.toggleFullAccess', { enabled: !isFullAccess, reason: reason.trim() })
              setReason('')
              setConfirmOpen(false)
            }}
          />
        </div>
      ) : null}
      {items.length > 0 ? items.map((item) => (
        <div key={item.id} className="ax-dock-worker-row" data-axio-permission-item={item.id}>
          <span>{item.title ?? item.id}</span>
          <span className="ax-pill" data-tone={item.status === 'blocked' ? 'bad' : 'ok'}>{item.status ?? 'pending'}</span>
        </div>
      )) : (
        <div className="ax-caption">{fmtBytes(0) ? 'No pending approval items.' : 'No pending approval items.'}</div>
      )}
    </div>
  )
}
