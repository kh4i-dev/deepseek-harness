import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AXIO_CONSTANTS, DOT_KIND, EX_SHORT_NAME, STATUS_LABEL, STATUS_TONE, displayStatus, ensureAxioStyles } from '../styles.ts'
import {
  commandApi,
  filterGoalsForWorkspace,
  orchestration,
  resolveTaskModelOrExecutor,
  shortModelName,
  useModelsCatalog,
  useStoreValue,
} from '../state/swarm-store.ts'
import {
  assignSessionPlanPart,
  dispatchGoalFromSession,
  recordSessionCwd,
  sessionModeStore,
  setOrchestratePrefs,
  setSessionInlineError,
  setSessionOrchestrate,
  setSessionPlan,
  showToast,
  toggleSessionOrchestrate,
} from '../state/session-mode-store.ts'
import { AxButton, PortalPopover } from './Primitives.tsx'
import { PlanIcon, PoolIcon } from './Icons.tsx'
import { ModelCooldowns } from './ModelCooldowns.tsx'
import { PlanPartAssignment } from './PlanPartAssignment.tsx'
import { workerPoolForDispatch } from '../state/plan-assignment.ts'
import { DiscussControls } from './DiscussPanel.tsx'

type UseSessionsHook = <R>(selector: (state: { byId?: Record<string, { cwd?: string }> }) => R) => R
type UseInputHook = <R>(selector: (state: { draft?: string } | undefined) => R) => R

/**
 * Single-Composer Unified Mode Controls (`conversation.input.left`):
 * Sits cleanly inside DSH's native `InputBar` bottom row on ONE single line.
 * Shows segmented `[Direct | Swarm]` switcher, and when Swarm is active, a single
 * consolidated `Swarm Config` popover holding Leader, Worker Pool, Worktree, Target Engine, and Plan Preview.
 */
export function OrchestrateToolbarControls({
  sessionId,
  useSessions,
  useInput,
}: {
  sessionId?: string
  useSessions?: UseSessionsHook
  useInput?: UseInputHook
  openGraphTab?: (sid?: string) => void
}) {
  useEffect(() => { ensureAxioStyles() }, [])
  const state = useStoreValue(sessionModeStore, (s) => s)
  const snap = useStoreValue(orchestration, (s) => s)
  const catalog = useModelsCatalog()
  const [planning, setPlanning] = useState(false)
  const [cfgOpen, setCfgOpen] = useState(false)
  const [cfgTab, setCfgTab] = useState<'env' | 'leader' | 'pool'>('env')
  const [query, setQuery] = useState('')
  const cfgAnchorRef = useRef<HTMLButtonElement | null>(null)
  const [modelOpen, setModelOpen] = useState(false)
  const [modelQuery, setModelQuery] = useState('')
  const modelAnchorRef = useRef<HTMLButtonElement | null>(null)

  const isOn = Boolean(sessionId && state.orchestrateBySession[sessionId])
  const sessionCwd = typeof useSessions === 'function'
    ? useSessions((s) => (sessionId ? (s.byId?.[sessionId]?.cwd ?? null) : null))
    : null
  const draft = typeof useInput === 'function' ? (useInput((s) => s?.draft ?? '') ?? '') : ''

  useEffect(() => {
    if (sessionId) recordSessionCwd(sessionId, sessionCwd)
  }, [sessionId, sessionCwd])

  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    document.documentElement.dataset.axioMode = isOn ? 'swarm' : 'direct'
    return () => {
      if (document.documentElement.dataset.axioMode === 'swarm') {
        document.documentElement.dataset.axioMode = 'direct'
      }
    }
  }, [isOn])

  const effectiveLeader = state.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null
  const goals = useMemo(() => filterGoalsForWorkspace(snap.data?.views?.board?.goals, sessionCwd), [snap.data, sessionCwd])
  const activeCount = goals.reduce(
    (sum, g) => sum + (g.tasks ?? []).filter((t) => t.status === 'running' || t.status === 'verifying').length,
    0,
  )

  const handlePlan = async () => {
    if (!sessionId || !draft.trim() || planning) return
    setPlanning(true)
    setSessionInlineError(sessionId, null)
    try {
      const targetApp = state.targetApp === 'native' ? null : state.targetApp
      const pool = workerPoolForDispatch(state.workerPool, effectiveLeader, targetApp)
      const res = await fetch('/axio-bridge/plan', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: draft.trim(),
          cwd: sessionCwd,
          plannerModel: effectiveLeader,
          plannerFallback: targetApp ? `byoa:${targetApp}` : null,
          models: pool,
          maxParts: Math.max(4, pool.length + 1),
        }),
      })
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; plan?: { text: string; parts: []; plannerModel?: string } } | null
      if (!res.ok || body?.ok !== true || !body.plan) {
        const msg = body?.error ?? `Plan failed (HTTP ${res.status})`
        setSessionInlineError(sessionId, msg)
      } else {
        setSessionPlan(sessionId, body.plan)
        setCfgOpen(false)
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      setSessionInlineError(sessionId, msg)
    } finally {
      setPlanning(false)
    }
  }

  const leaderLabel = effectiveLeader
    ? (effectiveLeader.startsWith('byoa:') ? `CLI:${effectiveLeader.slice(5)}` : shortModelName(effectiveLeader))
    : 'Auto'
  const poolLabel = state.workerPool.length > 0 ? `${state.workerPool.length} models` : state.workspaceMode
  const groups = catalog.groups ?? []
  const byoaAgents = catalog.byoaAgents ?? []
  const poolSet = new Set(state.workerPool)
  const togglePoolItem = (id: string) => {
    const next = new Set(poolSet)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setOrchestratePrefs({ workerPool: [...next] })
  }
  const q = query.trim().toLowerCase()
  const filteredGroups = groups
    .map((g) => ({
      ...g,
      models: (g.models ?? []).filter((m) => !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q)),
    }))
    .filter((g) => g.models.length > 0)
  const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q))
  const allReadyModelIds = (catalog.models ?? []).filter((m) => m.available !== false).map((m) => m.id)
  const readyByoaIds = byoaAgents.filter((a) => a.available).map((a) => `byoa:${a.id}`)

  return (
    <div className="ax-toolbar-inline" data-axio-inline-toolbar="true">
      <div className="ax-mode-seg" role="group" aria-label="Execution mode" data-axio-mode-segment="true">
        <button
          type="button"
          className="ax-mode-seg-btn"
          data-axio-mode-direct="true"
          data-active={!isOn ? 'true' : undefined}
          aria-pressed={!isOn}
          title="Direct single-agent chat turn"
          onClick={() => {
            if (sessionId) setSessionOrchestrate(sessionId, false)
            setCfgOpen(false)
          }}
        >
          <span>Direct</span>
        </button>
        <button
          type="button"
          className="ax-mode-seg-btn"
          data-axio-orchestrate-toggle="true"
          data-active={isOn ? 'true' : undefined}
          aria-pressed={isOn}
          title="Swarm multi-agent orchestration with isolated worktrees"
          onClick={() => {
            if (sessionId) setSessionOrchestrate(sessionId, true)
          }}
        >
          <span className="ax-dot" data-kind={activeCount > 0 ? 'ongoing' : (isOn ? 'done' : 'idle')} />
          <span>Swarm</span>
          {activeCount > 0 ? <span className="ax-pill" data-tone="accent">{String(activeCount)}</span> : null}
        </button>
        <DiscussControls draft={draft} />
      </div>

      {isOn ? (
        <>
          <button
            ref={modelAnchorRef}
            type="button"
            className="ax-pill-btn"
            data-axio-model-picker="true"
            data-active={modelOpen ? 'true' : undefined}
            title="Pick the swarm leader model from the provider catalog"
            onClick={() => { setModelQuery(''); setModelOpen((v) => !v) }}
          >
            <span className="ax-caption">Model</span>
            <span>{effectiveLeader ? shortModelName(effectiveLeader) : 'Auto'}</span>
            <span className="ax-caption">▾</span>
          </button>
          <PortalPopover open={modelOpen} anchorRef={modelAnchorRef} onClose={() => setModelOpen(false)} prefer="bottom-start" width={320}>
            <div className="ax-pop-head">
              <span className="ax-pop-title">Pick model</span>
            </div>
            <div className="ax-popover-search">
              <input
                type="text"
                placeholder="Search provider models…"
                value={modelQuery}
                onChange={(e) => setModelQuery(e.target.value)}
              />
            </div>
            <div className="ax-popover-body">
              {(() => {
                const mq = modelQuery.trim().toLowerCase()
                const sections = (catalog.groups ?? [])
                  .map((g) => ({
                    ...g,
                    models: (g.models ?? []).filter((m) => !mq || (m.name ?? m.id).toLowerCase().includes(mq) || m.id.toLowerCase().includes(mq)),
                  }))
                  .filter((g) => g.models.length > 0)
                if (sections.length === 0) {
                  return <div className="ax-caption" style={{ padding: '6px 10px' }}>No provider models yet — configure the NIM key (AXIO_NIM_KEY / NENE_KEY_NVIDIA) or a host catalog.</div>
                }
                return sections.map((g) => (
                  <React.Fragment key={`pick:${g.id}`}>
                    <div className="ax-popover-sec">{g.name ?? g.id}</div>
                    {g.models.map((m) => (
                      <button
                        key={`pick:${g.id}:${m.id}`}
                        type="button"
                        className="ax-pop-item"
                        aria-selected={effectiveLeader === m.id ? 'true' : 'false'}
                        onClick={() => { setOrchestratePrefs({ leaderModel: m.id }); setModelOpen(false) }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div>{`${effectiveLeader === m.id ? '✓ ' : ''}${m.name ?? m.id}`}</div>
                          <div className="ax-pop-sub">{m.role ?? m.providerName ?? m.id}</div>
                        </div>
                      </button>
                    ))}
                  </React.Fragment>
                ))
              })()}
            </div>
          </PortalPopover>
          <button
            ref={cfgAnchorRef}
            type="button"
            className="ax-pill-btn ax-swarm-cfg-btn"
            data-axio-swarm-config="true"
            data-active={cfgOpen ? 'true' : undefined}
            title="Configure Swarm Leader, Worker Pool, Worktree Mode, CLI Engine, and Plan Preview"
            onClick={() => setCfgOpen((v) => !v)}
          >
            <PoolIcon size={12} />
            <span className="ax-swarm-cfg-label">{`${state.targetApp === 'native' ? leaderLabel : (EX_SHORT_NAME[state.targetApp] ?? state.targetApp)} · ${poolLabel}`}</span>
            <span className="ax-caption">▾</span>
          </button>

          <PortalPopover open={cfgOpen} anchorRef={cfgAnchorRef} onClose={() => setCfgOpen(false)} prefer="top-start" width={360}>
            <div className="ax-pop-head">
              <div className="ax-seg" role="tablist" aria-label="Swarm configuration tabs">
                <button type="button" role="tab" aria-selected={cfgTab === 'env' ? 'true' : 'false'} onClick={() => setCfgTab('env')}>Swarm</button>
                <button type="button" role="tab" aria-selected={cfgTab === 'leader' ? 'true' : 'false'} onClick={() => { setQuery(''); setCfgTab('leader') }}>Leader</button>
                <button type="button" role="tab" aria-selected={cfgTab === 'pool' ? 'true' : 'false'} onClick={() => { setQuery(''); setCfgTab('pool') }}>Pool</button>
              </div>
              <AxButton
                label={planning ? 'Planning…' : 'Preview Plan'}
                size="sm"
                variant="primary"
                disabled={!draft.trim() || planning}
                onClick={() => { void handlePlan() }}
                attributes={{ 'data-axio-plan-preview': 'true' }}
              />
            </div>

            {cfgTab === 'env' ? (
              <div className="ax-pop-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="ax-caption">Models &amp; Delegation</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <AxButton
                      label={`Leader: ${leaderLabel}`}
                      size="sm"
                      onClick={() => { setQuery(''); setCfgTab('leader') }}
                      attributes={{ 'data-axio-leader-trigger': 'true', style: { flex: '1 1 0', justifyContent: 'space-between' } }}
                    />
                    <AxButton
                      label={`Pool: ${state.workerPool.length > 0 ? state.workerPool.length : 'Auto'}`}
                      size="sm"
                      onClick={() => { setQuery(''); setCfgTab('pool') }}
                      attributes={{ 'data-axio-pool-trigger': 'true', style: { flex: '1 1 0', justifyContent: 'space-between' } }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="ax-caption">Workspace Isolation (Worktree)</span>
                  <div className="ax-seg" style={{ width: '100%' }}>
                    {(['auto', 'worktree', 'shared'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={state.workspaceMode === m ? 'true' : 'false'}
                        aria-selected={state.workspaceMode === m ? 'true' : 'false'}
                        style={{ flex: '1 1 0', textTransform: 'capitalize' }}
                        onClick={() => setOrchestratePrefs({ workspaceMode: m })}
                        data-axio-worktree-cycle={m === 'auto' ? 'true' : undefined}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="ax-caption">Target CLI Engine</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    <AxButton
                      label="AXIOREN Native"
                      size="sm"
                      active={state.targetApp === 'native'}
                      onClick={() => setOrchestratePrefs({ targetApp: 'native' })}
                    />
                    {byoaAgents.map((a) => (
                      <AxButton
                        key={a.id}
                        label={`${a.displayName ?? a.id}${a.available ? '' : ' (off)'}`}
                        size="sm"
                        active={state.targetApp === a.id}
                        disabled={!a.available}
                        onClick={() => setOrchestratePrefs({ targetApp: a.id })}
                      />
                    ))}
                  </div>
                </div>

                <ModelCooldowns />

                <div className="ax-caption" style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 2 }}>
                  <PlanIcon size={12} />
                  <span>{draft.trim() ? 'Press Enter to dispatch Swarm, or Preview Plan first.' : 'Type a task in composer to unlock Preview Plan.'}</span>
                </div>
              </div>
            ) : (
              <>
                <div className="ax-popover-search">
                  <input
                    type="text"
                    placeholder={cfgTab === 'leader' ? 'Search Leader model or custom ID…' : 'Filter worker models or add custom ID…'}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && query.trim()) {
                        e.preventDefault()
                        if (cfgTab === 'leader') {
                          setOrchestratePrefs({ leaderModel: query.trim() })
                          setQuery('')
                          setCfgTab('env')
                        } else {
                          togglePoolItem(query.trim())
                          setQuery('')
                        }
                      }
                    }}
                  />
                </div>
                {cfgTab === 'pool' ? (
                  <div style={{ display: 'flex', gap: 6, padding: '6px 10px', borderBottom: `1px solid ${AXIO_CONSTANTS.BORDER}` }}>
                    <AxButton
                      label="Use All Ready"
                      size="sm"
                      variant="ghost"
                      disabled={allReadyModelIds.length + readyByoaIds.length === 0}
                      onClick={() => setOrchestratePrefs({ workerPool: [...new Set([...allReadyModelIds.slice(0, 4), ...readyByoaIds])] })}
                    />
                    <AxButton
                      label="Clear Pool"
                      size="sm"
                      variant="ghost"
                      disabled={poolSet.size === 0}
                      onClick={() => setOrchestratePrefs({ workerPool: [] })}
                    />
                  </div>
                ) : null}
                <div className="ax-popover-body">
                  {filteredGroups.map((g) => (
                    <React.Fragment key={g.id}>
                      <div className="ax-popover-sec">{g.name ?? g.id}</div>
                      {g.models.map((m) => {
                        const selected = cfgTab === 'leader' ? effectiveLeader === m.id : poolSet.has(m.id)
                        return (
                          <button
                            key={`${g.id}:${m.id}`}
                            type="button"
                            className="ax-pop-item"
                            aria-selected={selected ? 'true' : 'false'}
                            onClick={() => {
                              if (cfgTab === 'leader') {
                                setOrchestratePrefs({ leaderModel: m.id })
                                setCfgTab('env')
                              } else {
                                togglePoolItem(m.id)
                              }
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div>{`${selected ? (cfgTab === 'leader' ? '✓ ' : '☑ ') : (cfgTab === 'pool' ? '☐ ' : '')}${m.name ?? m.id}`}</div>
                              <div className="ax-pop-sub">{m.description ?? m.id}</div>
                            </div>
                          </button>
                        )
                      })}
                    </React.Fragment>
                  ))}
                  {filteredByoa.length > 0 ? (
                    <React.Fragment key="byoa">
                      <div className="ax-popover-sec">BYOA CLI Agents</div>
                      {filteredByoa.map((a) => {
                        const bid = `byoa:${a.id}`
                        const selected = cfgTab === 'leader' ? effectiveLeader === bid : poolSet.has(bid)
                        return (
                          <button
                            key={bid}
                            type="button"
                            className="ax-pop-item"
                            disabled={!a.available}
                            aria-selected={selected ? 'true' : 'false'}
                            title={!a.available ? `${a.displayName ?? a.id} CLI is not installed on PATH` : undefined}
                            style={!a.available ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                            onClick={() => {
                              if (!a.available) return
                              if (cfgTab === 'leader') {
                                setOrchestratePrefs({ leaderModel: bid })
                                setCfgTab('env')
                              } else {
                                togglePoolItem(bid)
                              }
                            }}
                          >
                            <div>
                              <div>{`${selected ? '✓ ' : ''}${a.displayName ?? a.id}`}</div>
                              <div className="ax-pop-sub">{a.detail ?? a.id}</div>
                            </div>
                            <span className="ax-pill" data-tone={a.available ? 'ok' : 'warn'}>
                              {a.available ? 'CLI ready' : 'Missing'}
                            </span>
                          </button>
                        )
                      })}
                    </React.Fragment>
                  ) : null}
                </div>
              </>
            )}
          </PortalPopover>
        </>
      ) : null}
    </div>
  )
}

const NEEDS_ATTENTION: ReadonlySet<string> = new Set(['blocked', 'failed', 'merge_conflict', 'interrupted'])

/** One row per worker; a worker that needs the operator also says why. */
function MissionTaskRows({ tasks }: { tasks: readonly BridgeTask[] }) {
  return (
    <div className="ax-dock-workers" data-scroll="true">
      {tasks.map((t) => (
        <div key={t.taskId} className="ax-dock-worker-row">
          <span className="ax-mission-name">
            <span className="ax-dot" data-kind={DOT_KIND[displayStatus(t)] ?? 'idle'} aria-hidden="true" />
            <span title={t.name ?? t.taskId}>{t.name ?? t.taskId}</span>
          </span>
          <div className="ax-worker-meta">
            <span className="ax-caption ax-mono">{resolveTaskModelOrExecutor(t)}</span>
            <span data-tone={STATUS_TONE[displayStatus(t)] ?? 'muted'}>{STATUS_LABEL[displayStatus(t)] ?? displayStatus(t)}</span>
          </div>
          {t.statusReason && NEEDS_ATTENTION.has(t.status) ? (
            <span className="ax-caption ax-mission-reason" title={t.statusReason}>{t.statusReason}</span>
          ) : null}
        </div>
      ))}
    </div>
  )
}

/**
 * Stop every worker of one mission that the command plane still reports as stoppable. The fence names the
 * exact attempt. A state version is the head of the whole journal, so the first stop would void the rest.
 */
async function stopRunningTasks(tasks: readonly BridgeTask[]): Promise<void> {
  const surface = await commandApi.surface()
  if (!surface.available) {
    showToast('bad', `Stop failed: ${surface.reason ?? 'command plane unavailable'}`)
    return
  }
  const stoppable = surface.stoppable.filter((item) => tasks.some((t) => t.taskId === item.taskId))
  // A task that is being verified has no worker left to stop.
  if (stoppable.length === 0) showToast('warn', 'No worker is running; the checks finish on their own')
  for (const item of stoppable) {
    const res = await commandApi.send('worker.stop', {
      taskId: item.taskId,
      expectedFence: item.expectedFence,
    })
    if (!res.body?.ok) showToast('bad', res.body?.reason ?? res.body?.error ?? 'Stop failed')
  }
  void orchestration.refresh()
}

/**
 * Compact header mission pill + popover (`conversation.session.header.actions`).
 * Keeps the Direct Chat composer clean by placing Leader & worker status in the top session header.
 */
export function HeaderMissionPill({
  sessionId,
  openGraphTab,
  onOpenIde,
}: {
  sessionId?: string
  openGraphTab?: (sid?: string) => void
  onOpenIde?: () => void
}) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const snap = useStoreValue(orchestration, (s) => s)
  const leaderModel = useStoreValue(sessionModeStore, (s) => s.leaderModel)
  const catalog = useModelsCatalog()
  const effectiveLeader = leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null

  const goals = snap.data?.views?.board?.goals ?? []
  const latestGoal = sessionId ? (goals.findLast?.((g) => g.sessionId === sessionId) ?? null) : (goals.at(-1) ?? null)
  const tasks = latestGoal?.tasks ?? []
  if (!latestGoal || tasks.length === 0) return null

  const runningTasks = tasks.filter((t) => t.status === 'running' || t.status === 'verifying')
  const doneTasks = tasks.filter((t) => t.status === 'done')
  const blockedTasks = tasks.filter((t) => t.status === 'blocked' || t.status === 'merge_conflict' || t.status === 'failed')
  const dotKind = runningTasks.length > 0 ? 'ongoing' : (blockedTasks.length > 0 ? 'error' : 'done')

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="ax-pill-btn"
        data-axio-header-mission-pill="true"
        data-active={open ? 'true' : undefined}
        onClick={() => setOpen((v) => !v)}
        title={`Leader: ${shortModelName(latestGoal.plannerModel ?? effectiveLeader)} · ${doneTasks.length}/${tasks.length} done`}
      >
        <span className="ax-dot" data-kind={dotKind} />
        <span>{`Leader · ${doneTasks.length}/${tasks.length}`}</span>
        <span className="ax-caption">▾</span>
      </button>

      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="bottom-end" width={360}>
        <div className="ax-pop-head">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span className="ax-dot" data-kind={dotKind} />
            <span className="ax-pop-title">{`Leader: ${shortModelName(latestGoal.plannerModel ?? effectiveLeader)}`}</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <AxButton label="Graph" size="sm" onClick={() => { setOpen(false); openGraphTab?.(sessionId) }} />
            {onOpenIde ? <AxButton label="IDE" size="sm" onClick={() => { setOpen(false); onOpenIde() }} /> : null}
            {runningTasks.length > 0 ? <AxButton label="Stop" size="sm" onClick={() => { void stopRunningTasks(tasks) }} /> : null}
          </div>
        </div>
        <div className="ax-pop-body">
          {tasks.length > 0 ? (
            <div className="ax-seg-bar" style={{ marginBottom: 8 }} aria-hidden="true">
              {doneTasks.length > 0 ? <span data-kind="ok" style={{ width: `${(doneTasks.length / tasks.length) * 100}%` }} /> : null}
              {runningTasks.length > 0 ? <span data-kind="ongoing" style={{ width: `${(runningTasks.length / tasks.length) * 100}%` }} /> : null}
              {blockedTasks.length > 0 ? <span data-kind="bad" style={{ width: `${(blockedTasks.length / tasks.length) * 100}%` }} /> : null}
            </div>
          ) : null}
          <MissionTaskRows tasks={tasks} />
          <ModelCooldowns />
        </div>
      </PortalPopover>
    </>
  )
}

/**
 * Compact Mode & Preset switcher in Session header (`conversation.session.header.actions`).
 * Lets users switch to a new session for Standard/PTC/Minimal/Creator presets, toggle Direct/Swarm, or open Right Inspector.
 */
export function HeaderModeSwitcher({
  sessionId,
  onNewSession,
  openGraphTab,
}: {
  sessionId?: string
  onNewSession?: () => void
  openGraphTab?: (sid?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const orchestrateOn = useStoreValue(sessionModeStore, (s) => Boolean(sessionId && s.orchestrateBySession[sessionId]))

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="ax-pill-btn"
        data-axio-mode-switcher="true"
        data-active={open ? 'true' : undefined}
        onClick={() => setOpen((v) => !v)}
        title="Switch Agent preset (via New Session), toggle Direct/Swarm, or open Inspector"
      >
        <span>{orchestrateOn ? 'Swarm' : 'Direct'}</span>
        <span className="ax-caption">▾</span>
      </button>

      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="bottom-end" width={295}>
        <div className="ax-pop-head">
          <span className="ax-pop-title">Mode &amp; Inspector</span>
        </div>
        <div className="ax-pop-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ax-caption">
            Agent presets (Standard / PTC / Minimal / Creator) are chosen on New Session.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <AxButton
              label="New Session (Switch Preset)"
              variant="primary"
              onClick={() => {
                setOpen(false)
                onNewSession?.()
              }}
              attributes={{ 'data-axio-mode-new-session': 'true' }}
            />
            {sessionId ? (
              <AxButton
                label={orchestrateOn ? 'Switch to Direct (1-Agent)' : 'Switch to Swarm (Multi-Agent)'}
                active={orchestrateOn}
                onClick={() => {
                  toggleSessionOrchestrate(sessionId)
                  setOpen(false)
                }}
                attributes={{ 'data-axio-mode-toggle-orch': 'true' }}
              />
            ) : null}
            {openGraphTab ? (
              <AxButton
                label="Open Inspector (Graph / Swarm / Diff)"
                onClick={() => {
                  setOpen(false)
                  openGraphTab(sessionId)
                }}
                attributes={{ 'data-axio-mode-open-inspector': 'true' }}
              />
            ) : null}
          </div>
        </div>
      </PortalPopover>
    </>
  )
}

/**
 * Plan preview, dispatch error and mission progress above the composer (`conversation.input.dock`).
 * Only Swarm mode shows it: a swarm goal adds no chat message, so without the progress card the main
 * pane looked empty while workers ran. Direct chat keeps the header pill alone.
 */
export function ActiveMissionStrip({
  sessionId,
  useSessions,
  useInput,
  inputActions,
  openGraphTab,
}: {
  sessionId?: string
  useSessions?: UseSessionsHook
  useInput?: UseInputHook
  inputActions?: { setDraft?: (t: string) => void }
  openGraphTab?: (sid?: string) => void
}) {
  useEffect(() => {
    ensureAxioStyles()
    orchestration.start()
    return () => orchestration.stop()
  }, [])

  const state = useStoreValue(sessionModeStore, (s) => s)
  const catalog = useModelsCatalog()

  const sessionCwd = typeof useSessions === 'function'
    ? useSessions((s) => (sessionId ? (s.byId?.[sessionId]?.cwd ?? null) : null))
    : null
  const draft = typeof useInput === 'function' ? (useInput((s) => s?.draft ?? '') ?? '') : ''

  const planned = sessionId ? (state.planBySession[sessionId] ?? null) : null
  const inlineError = sessionId ? (state.inlineErrorBySession[sessionId] ?? null) : null
  const submitting = Boolean(sessionId && state.submittingBySession[sessionId])
  const goals = useStoreValue(orchestration, (s) => s.data?.views?.board?.goals) ?? []
  const mission = sessionId ? (goals.findLast((g) => g.sessionId === sessionId) ?? null) : null
  const missionTasks = mission?.tasks ?? []
  const effectiveLeader = state.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null

  if (!sessionId || !state.orchestrateBySession[sessionId]) return null
  if (!submitting && !planned && !inlineError && missionTasks.length === 0) return null

  return (
    <div className="ax-dock-wrap" data-axio-active-strip="true">
      {submitting ? (
        <div className="ax-dock-card" data-axio-submitting="true">
          <div className="ax-dock-head">
            <div className="ax-dock-title">
              <span className="ax-dot" data-kind="ongoing" />
              <span className="ax-dock-title-text">
                {state.targetApp && state.targetApp !== 'native'
                  ? `Starting ${EX_SHORT_NAME[state.targetApp] ?? state.targetApp} CLI…`
                  : `Decomposing DAG & starting Swarm (${shortModelName(effectiveLeader)})…`}
              </span>
            </div>
            <span className="ax-caption">{state.targetApp && state.targetApp !== 'native' ? 'Dispatching' : 'Planning'}</span>
          </div>
          <div className="ax-progress-bar" aria-hidden="true"><span /></div>
        </div>
      ) : null}

      {missionTasks.length > 0 && !submitting && !planned ? (
        <section className="ax-dock-card" data-axio-mission-card="true" aria-label="Mission progress">
          <div className="ax-dock-head">
            <div className="ax-dock-title">
              <span className="ax-dock-title-text" title={mission?.text}>{mission?.text ?? mission?.goalId}</span>
            </div>
            <div className="ax-dock-actions">
              <span className="ax-caption">{`${missionTasks.filter((t) => t.status === 'done').length}/${missionTasks.length} done`}</span>
              {missionTasks.some((t) => t.status === 'running') ? (
                <AxButton label="Stop" size="sm" onClick={() => { void stopRunningTasks(missionTasks) }} />
              ) : null}
              <AxButton label="Inspector" size="sm" onClick={() => openGraphTab?.(sessionId)} />
            </div>
          </div>
          <MissionTaskRows tasks={missionTasks} />
          <ModelCooldowns />
        </section>
      ) : null}

      {planned?.parts?.length ? (
        <div className="ax-dock-card" data-axio-plan-card="true">
          <div className="ax-dock-head">
            <span className="ax-caption">
              {`DAG Preview (${planned.parts.length} steps · ${shortModelName(planned.plannerModel)}) — press Enter or ↑ in chat to run`}
            </span>
            <div className="ax-dock-actions">
              <AxButton
                label={submitting ? 'Starting…' : 'Dispatch Now'}
                size="sm"
                variant="primary"
                disabled={submitting || !sessionId}
                onClick={() => {
                  if (!sessionId) return
                  const text = draft.trim() || planned.text
                  void dispatchGoalFromSession({ sessionId, text, cwdOverride: sessionCwd, openGraphTab }).then((r) => {
                    if (r.ok) inputActions?.setDraft?.('')
                  })
                }}
              />
              <AxButton label="✕" size="sm" variant="ghost" onClick={() => sessionId && setSessionPlan(sessionId, null)} />
            </div>
          </div>
          <div className="ax-dock-workers">
            {planned.parts.map((p, idx) => {
              const targetHint = p.spec?.writes?.length ? p.spec.writes.slice(0, 2).map((w) => w.path).join(', ') : null
              const depHint = p.dependsOn?.length ? `after ${p.dependsOn.join(', ')}` : null
              return (
                <div key={p.name ?? idx} className="ax-dock-worker-row">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`${idx + 1}. ${p.title ?? p.name}`}</span>
                    {targetHint || depHint ? (
                      <span className="ax-caption ax-mono" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[targetHint, depHint].filter(Boolean).join(' · ')}
                      </span>
                    ) : null}
                  </div>
                  <PlanPartAssignment
                    part={p}
                    listId={`axio-dock-models-${idx}`}
                    targetApp={state.targetApp}
                    catalog={catalog}
                    disabled={submitting}
                    onAssign={(next) => assignSessionPlanPart(sessionId, idx, next)}
                  />
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {inlineError ? (
        <div className="ax-dock-card" data-axio-inline-error="true">
          <div className="ax-dock-head">
            <span className="ax-caption" data-tone="bad">{inlineError}</span>
            <div className="ax-dock-actions">
              {sessionId && draft.trim() ? (
                <AxButton
                  label="Retry"
                  size="sm"
                  onClick={() => {
                    void dispatchGoalFromSession({ sessionId, text: draft, cwdOverride: sessionCwd, openGraphTab }).then((r) => {
                      if (r.ok) inputActions?.setDraft?.('')
                    })
                  }}
                />
              ) : null}
              <AxButton label="✕" size="sm" variant="ghost" onClick={() => sessionId && setSessionInlineError(sessionId, null)} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Chain placeholder (`conversation.input.placeholder`) inside DSH's single native editor when Orchestrate is ON. */
export function OrchestratePlaceholder({
  sessionId,
  matched,
  next,
}: {
  sessionId?: string
  matched?: string
  next?: () => React.ReactNode
}) {
  const sid = sessionId ?? matched
  const isOn = useStoreValue(sessionModeStore, (s) => Boolean(sid && s.orchestrateBySession[sid]))
  if (!isOn) {
    return next ? <>{next()}</> : <span>Describe what you want to build, / commands, @ files or sessions</span>
  }
  return <span>Describe what to orchestrate across multiple models &amp; isolated worktrees…</span>
}
