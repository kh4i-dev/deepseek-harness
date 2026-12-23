import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { GraphInspectorTarget, ProjectEntry } from '../types.ts'
import { ensureAxioStyles } from '../styles.ts'
import {
  commandApi,
  filterGoalsForWorkspace,
  normalizePathKey,
  orchestration,
  useModelsCatalog,
  useProjects,
  useStoreValue,
} from '../state/swarm-store.ts'
import {
  dispatchGoalFromSession,
  requestRightSubTab,
  selectMissionForProject,
  sessionModeStore,
  setOrchestratePrefs,
  setSessionInlineError,
  assignSessionPlanPart,
  setSessionPlan,
  showToast,
} from '../state/session-mode-store.ts'
import { TimeTravelScrubber } from './Primitives.tsx'
import { workerPoolForDispatch } from '../state/plan-assignment.ts'
import { TopologyFlow } from './TopologyFlow.tsx'
import { SwarmBoardPane, WorktreesPane } from './SwarmAndWorktrees.tsx'
import { PaneErrorBoundary } from './PaneErrorBoundary.tsx'
import { UnifiedSidebar, type RightPaneMode } from './UnifiedSidebar.tsx'
import { CoordinatorPane } from './CoordinatorPane.tsx'
import { WorkerSplitPane } from './WorkerSplitPane.tsx'
import { TelemetryFooter } from './TelemetryFooter.tsx'
import { DiffIcon, GraphIcon, SwarmIcon, WorktreeIcon } from './Icons.tsx'

type LayoutMode = 'focus' | 'split' | 'dual'

export function OrcaWorkspaceIde({
  openProjectChat,
  openRightTab,
}: {
  openProjectChat?: (workspace: ProjectEntry | null) => void
  openRightTab?: (tabId: string) => void
}) {
  useEffect(() => {
    ensureAxioStyles()
    orchestration.start()
    return () => orchestration.stop()
  }, [])

  // Granular selector-equality subscriptions avoid cascading re-renders across panes
  const connectionOk = useStoreValue(orchestration, (s) => s.ok)
  const snapError = useStoreValue(orchestration, (s) => s.error)
  const headSeq = useStoreValue(orchestration, (s) => s.headSeq)
  const replaySeq = useStoreValue(orchestration, (s) => s.replaySeq)
  const snapData = useStoreValue(orchestration, (s) => s.data)

  const selectedMissionByProject = useStoreValue(sessionModeStore, (s) => s.selectedMissionByProject)
  const leaderModel = useStoreValue(sessionModeStore, (s) => s.leaderModel)
  const workerPool = useStoreValue(sessionModeStore, (s) => s.workerPool)
  const workspaceMode = useStoreValue(sessionModeStore, (s) => s.workspaceMode)
  const targetApp = useStoreValue(sessionModeStore, (s) => s.targetApp)
  const requestedRightSubTab = useStoreValue(sessionModeStore, (s) => s.requestedRightSubTab)

  const studioSessionId = 'orca-studio'
  const submitting = useStoreValue(sessionModeStore, (s) => Boolean(s.submittingBySession[studioSessionId]))
  const planned = useStoreValue(sessionModeStore, (s) => s.planBySession[studioSessionId] ?? null)
  const inlineError = useStoreValue(sessionModeStore, (s) => s.inlineErrorBySession[studioSessionId] ?? null)

  const catalog = useModelsCatalog()
  const projectsHook = useProjects()

  const [selectedProjectPath, setSelectedProjectPath] = useState<string | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [secondaryTaskId, setSecondaryTaskId] = useState<string | null>(null)
  const [selectedGraphTarget, setSelectedGraphTarget] = useState<GraphInspectorTarget | null>(null)
  const [rightMode, setRightMode] = useState<RightPaneMode>('worker')
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('dual')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [direction, setDirection] = useState<'TB' | 'LR'>('TB')
  const [draft, setDraft] = useState('')
  const [planning, setPlanning] = useState(false)
  const [providersOpen, setProvidersOpen] = useState(false)
  const [sandboxOpen, setSandboxOpen] = useState(false)
  const [commands, setCommands] = useState<Set<string>>(() => new Set())
  const [stoppable, setStoppable] = useState<{ taskId: string; expectedFence: number; expectedStateVersion: number }[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    void commandApi.surface().then((res) => {
      if (!active || !res.available) return
      setCommands(new Set(res.commands))
      setStoppable(res.stoppable)
    })
    return () => { active = false }
  }, [headSeq])

  // Sync radial menu sub-tab requests cleanly into right pane (and exit Focus if needed)
  useEffect(() => {
    if (!requestedRightSubTab) return
    setRightMode(requestedRightSubTab)
    setLayoutMode((m) => (m === 'focus' ? 'split' : m))
    requestRightSubTab(null)
  }, [requestedRightSubTab])

  const allGoals = snapData?.views?.board?.goals ?? []
  const exchanges = snapData?.views?.agents?.exchanges ?? []
  const executors = snapData?.views?.apps?.executors ?? []
  const fullAccessEnabled = snapData?.views?.permissionDock?.fullAccess?.enabled === true
  const summaryTasks = snapData?.views?.board?.summary?.tasks

  const activeWorkspace = useMemo(() => {
    if (selectedProjectPath) {
      const target = normalizePathKey(selectedProjectPath)
      const hit = projectsHook.workspaces.find((w) => normalizePathKey(w.path) === target)
      if (hit) return hit
    }
    return projectsHook.workspaces.find((w) => w.active) ?? projectsHook.workspaces[0] ?? null
  }, [selectedProjectPath, projectsHook.workspaces])

  const activeKey = normalizePathKey(activeWorkspace?.path) || 'all'
  const projectGoals = useMemo(
    () => (activeWorkspace ? filterGoalsForWorkspace(allGoals, activeWorkspace.path) : [...allGoals]),
    [allGoals, activeWorkspace],
  )
  const selectedGoalId = selectedMissionByProject[activeKey]
  const currentGoal = projectGoals.find((g) => g.goalId === selectedGoalId) ?? projectGoals.at(-1) ?? null
  const tasks = currentGoal?.tasks ?? []

  const effectiveLeader = leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null

  const primaryTask = useMemo(
    () => tasks.find((t) => t.taskId === selectedTaskId) ?? tasks[0] ?? null,
    [tasks, selectedTaskId],
  )
  const effectiveRightMode: RightPaneMode = rightMode === 'worker' && !primaryTask ? 'graph' : rightMode
  const showDualStack = layoutMode === 'dual'
  const secondTask = useMemo(() => {
    if (!showDualStack || tasks.length < 2) return null
    const explicit = tasks.find((t) => t.taskId === secondaryTaskId && t.taskId !== primaryTask?.taskId)
    return explicit ?? tasks.find((t) => t.taskId !== primaryTask?.taskId) ?? null
  }, [showDualStack, tasks, secondaryTaskId, primaryTask])

  const runCommand = useCallback(async (cmd: string, payload: Record<string, unknown>) => {
    setBusy(true)
    try {
      const res = await commandApi.send(cmd, payload)
      if (res.body?.ok !== true || res.status >= 400) {
        showToast('bad', res.body?.reason ?? res.body?.error ?? `Command failed (HTTP ${res.status})`)
      }
      await orchestration.refresh()
    } finally {
      setBusy(false)
    }
  }, [])

  const handlePlan = useCallback(async () => {
    if (!draft.trim() || planning) return
    setPlanning(true)
    setSessionInlineError(studioSessionId, null)
    try {
      const plannerFallback = targetApp === 'native' ? null : targetApp
      const pool = workerPoolForDispatch(workerPool, effectiveLeader, plannerFallback)
      const res = await fetch('/axio-bridge/plan', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: draft.trim(),
          cwd: activeWorkspace?.path ?? null,
          plannerModel: effectiveLeader,
          plannerFallback: plannerFallback ? `byoa:${plannerFallback}` : null,
          models: pool,
          maxParts: Math.max(4, pool.length + 1),
        }),
      })
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; plan?: { text: string; parts: []; plannerModel?: string } } | null
      if (!res.ok || body?.ok !== true || !body.plan) {
        const msg = body?.error ?? `Plan failed (HTTP ${res.status})`
        setSessionInlineError(studioSessionId, msg)
      } else {
        setSessionPlan(studioSessionId, body.plan)
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      setSessionInlineError(studioSessionId, msg)
    } finally {
      setPlanning(false)
    }
  }, [draft, planning, workerPool, effectiveLeader, activeWorkspace, targetApp])

  const handleDispatch = useCallback(async () => {
    const text = draft.trim() || planned?.text || ''
    if (!text || submitting) return
    const res = await dispatchGoalFromSession({
      sessionId: studioSessionId,
      text,
      cwdOverride: activeWorkspace?.path ?? null,
      openGraphTab: () => setRightMode('graph'),
    })
    if (res.ok) setDraft('')
  }, [draft, planned, submitting, activeWorkspace])

  const handleSelectWorkspace = useCallback((wsPath: string) => {
    setSelectedProjectPath(wsPath)
  }, [])

  const handleSelectMission = useCallback((wsPath: string, goalId: string, firstTaskId: string | null, nextSecondTaskId: string | null) => {
    setSelectedProjectPath(wsPath)
    selectMissionForProject(normalizePathKey(wsPath) || 'all', goalId)
    setSelectedTaskId(firstTaskId)
    setSecondaryTaskId(nextSecondTaskId)
    setRightMode('worker')
  }, [])

  const handleSelectWorker = useCallback((wsPath: string, goalId: string, taskId: string) => {
    setSelectedProjectPath(wsPath)
    selectMissionForProject(normalizePathKey(wsPath) || 'all', goalId)
    setSelectedTaskId(taskId)
    setRightMode('worker')
    setLayoutMode((m) => (m === 'focus' ? 'split' : m))
  }, [])

  const handleSelectRightMode = useCallback((mode: RightPaneMode) => {
    setRightMode(mode)
    setLayoutMode((m) => (m === 'focus' ? 'split' : m))
  }, [])

  const handleOpenSettings = useCallback(() => {
    openProjectChat?.(activeWorkspace)
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const buttons = Array.from(document.querySelectorAll('button'))
        const settingsBtn = buttons.find((b) => !b.hasAttribute('data-axio-settings-btn') && (b.textContent ?? '').trim() === 'Settings')
        settingsBtn?.click()
      }, 60)
    }
  }, [openProjectChat, activeWorkspace])

  const totalTokensUsed = useMemo(
    () => tasks.reduce((sum, t) => sum + (Number(t.usage?.usedTokens ?? t.dispatcher?.usedTokens) || 0), 0),
    [tasks],
  )
  const activeCount = useMemo(
    () => tasks.filter((t) => t.status === 'running' || t.status === 'verifying').length,
    [tasks],
  )
  const blockedCount = useMemo(
    () => tasks.filter((t) => t.status === 'blocked' || t.status === 'failed' || t.status === 'merge_conflict').length,
    [tasks],
  )

  const wsLabel = activeWorkspace?.title ?? activeWorkspace?.name ?? 'Axioren'

  return (
    <div className="ax-orca-shell" data-axio-orca-ide="true" data-axio-project-studio="true">
      {/* Unified macOS Sequoia Window Chrome Topbar */}
      <header className="ax-mac-topbar" data-axio-mac-topbar="true">
        <div className="ax-mac-topbar-left">
          <div className="ax-mac-lights" aria-hidden="true">
            <span className="ax-mac-light" data-tone="close" />
            <span className="ax-mac-light" data-tone="min" />
            <span className="ax-mac-light" data-tone="max" />
          </div>
          <div className="ax-orca-brand">
            <span className="ax-orca-brand-badge">A</span>
            <span>AXIOREN</span>
          </div>
          <button
            type="button"
            className="ax-btn ax-btn-sm ax-btn-ghost"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          >
            ◧
          </button>
        </div>

        <div className="ax-mac-topbar-center">
          <span className="ax-mac-breadcrumb" title={activeWorkspace?.path ?? ''}>
            <span style={{ color: '#ececef', fontWeight: 500 }}>{wsLabel}</span>
            {currentGoal ? (
              <>
                <span>/</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(currentGoal.text ?? currentGoal.goalId).slice(0, 38)}
                </span>
              </>
            ) : null}
          </span>

          <div className="ax-mac-segmented" role="tablist" aria-label="Workspace layout mode">
            {(['focus', 'split', 'dual'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={layoutMode === m}
                className="ax-mac-seg-btn"
                data-active={layoutMode === m ? 'true' : undefined}
                data-axio-layout-btn={m}
                onClick={() => setLayoutMode(m)}
              >
                {m === 'focus' ? 'Focus' : (m === 'split' ? 'Split' : 'Dual')}
              </button>
            ))}
          </div>
        </div>

        <div className="ax-mac-topbar-right">
          <button
            type="button"
            className="ax-orca-tab"
            data-active={layoutMode !== 'focus' && effectiveRightMode === 'graph' ? 'true' : undefined}
            onClick={() => handleSelectRightMode('graph')}
            title="Live Topology Graph"
          >
            <GraphIcon size={12} />
            <span>Graph</span>
          </button>
          <button
            type="button"
            className="ax-orca-tab"
            data-active={layoutMode !== 'focus' && effectiveRightMode === 'swarm' ? 'true' : undefined}
            onClick={() => handleSelectRightMode('swarm')}
            title="Swarm Board"
          >
            <SwarmIcon size={12} />
            <span>{`Swarm (${exchanges.length})`}</span>
          </button>
          <button
            type="button"
            className="ax-orca-tab"
            data-active={layoutMode !== 'focus' && effectiveRightMode === 'worktrees' ? 'true' : undefined}
            onClick={() => handleSelectRightMode('worktrees')}
            title="Worktrees & Diff"
          >
            <WorktreeIcon size={12} />
            <span>Worktrees</span>
          </button>
          {openProjectChat ? (
            <button
              type="button"
              className="ax-btn ax-btn-sm ax-btn-ghost"
              onClick={() => openProjectChat(activeWorkspace)}
              title="Switch to 1-Agent Direct Chat"
              data-axio-direct-chat="true"
            >
              Direct Chat ↗
            </button>
          ) : null}
          {openProjectChat ? (
            <button
              type="button"
              className="ax-btn ax-btn-sm ax-btn-ghost"
              onClick={handleOpenSettings}
              title="Open AXIOREN / DSH Settings"
              data-axio-settings-btn="true"
            >
              Settings
            </button>
          ) : null}
        </div>
      </header>

      <div className="ax-orca-body" data-layout-mode={layoutMode}>
        {/* Single Translucent macOS Sidebar */}
        {sidebarOpen ? (
          <PaneErrorBoundary boundaryId="sidebar" title="Sidebar failed to render" resetKey={activeKey}>
            <UnifiedSidebar
              connectionOk={connectionOk}
              workspaces={projectsHook.workspaces ?? []}
              activeWorkspace={activeWorkspace}
              allGoals={allGoals}
              currentGoal={currentGoal}
              tasks={tasks}
              primaryTaskId={primaryTask?.taskId ?? null}
              secondTaskId={secondTask?.taskId ?? null}
              effectiveRightMode={effectiveRightMode}
              rightMode={rightMode}
              exchangesCount={exchanges.length}
              summaryTasks={summaryTasks}
              activeCount={activeCount}
              targetApp={targetApp}
              executors={executors}
              catalog={catalog}
              snapshotData={snapData}
              commands={commands}
              busy={busy}
              fullAccessEnabled={fullAccessEnabled}
              providersOpen={providersOpen}
              sandboxOpen={sandboxOpen}
              setProvidersOpen={setProvidersOpen}
              setSandboxOpen={setSandboxOpen}
              onSelectRightMode={handleSelectRightMode}
              onSelectWorkspace={handleSelectWorkspace}
              onSelectMission={handleSelectMission}
              onSelectWorker={handleSelectWorker}
              onSelectTargetApp={(appId) => setOrchestratePrefs({ targetApp: appId })}
              onCommand={runCommand}
            />
          </PaneErrorBoundary>
        ) : null}

        {/* Center Coordinator Thread + Docked Composer */}
        <PaneErrorBoundary boundaryId="coordinator" title="Coordinator pane error" resetKey={currentGoal?.goalId ?? activeKey}>
          <CoordinatorPane
            currentGoal={currentGoal}
            tasks={tasks}
            activeCount={activeCount}
            blockedCount={blockedCount}
            effectiveLeader={effectiveLeader}
            catalog={catalog}
            workerPool={workerPool}
            workspaceMode={workspaceMode}
            targetApp={targetApp}
            fullAccessEnabled={fullAccessEnabled}
            draft={draft}
            planning={planning}
            submitting={submitting}
            planned={planned}
            inlineError={inlineError}
            setDraft={setDraft}
            onSelectTask={(taskId) => {
              setSelectedTaskId(taskId)
              handleSelectRightMode('worker')
            }}
            onNewMission={() => {
              setSessionPlan(studioSessionId, null)
              setDraft('')
            }}
            onPlan={() => { void handlePlan() }}
            onDispatch={() => { void handleDispatch() }}
            onClearPlan={() => setSessionPlan(studioSessionId, null)}
            onAssignPart={(index, next) => assignSessionPlanPart(studioSessionId, index, next)}
            onOpenSandbox={() => setSandboxOpen(true)}
            onCycleWorkspaceMode={() => {
              const order = ['auto', 'worktree', 'shared'] as const
              setOrchestratePrefs({ workspaceMode: order[(order.indexOf(workspaceMode) + 1) % order.length] })
            }}
            onChangeLeader={(m) => setOrchestratePrefs({ leaderModel: m })}
            onChangePool={(next) => setOrchestratePrefs({ workerPool: next })}
            onChangeTargetApp={(appId) => setOrchestratePrefs({ targetApp: appId })}
          />
        </PaneErrorBoundary>

        {/* Right Split-Anything Column (Single Worker, Stacked Dual-Worker, Graph, Swarm, or Worktrees) */}
        <section className="ax-orca-pane-right" data-axio-orca-right="true">
          <PaneErrorBoundary boundaryId="right-pane" title="Right workspace pane error" resetKey={`${effectiveRightMode}:${primaryTask?.taskId ?? ''}:${secondTask?.taskId ?? ''}`}>
            {effectiveRightMode === 'worker' && primaryTask ? (
              <>
                <div className="ax-orca-split-half">
                  <WorkerSplitPane
                    task={primaryTask}
                    goal={currentGoal}
                    exchanges={exchanges}
                    replaySeq={replaySeq}
                    commands={commands}
                    stoppable={stoppable}
                    onCommand={runCommand}
                    busy={busy}
                    onRefresh={() => { void orchestration.refresh() }}
                    showFooterReply={!secondTask}
                    headerActions={(
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <button
                          type="button"
                          className="ax-orca-tab"
                          onClick={() => setRightMode('graph')}
                          title="Switch to Live Topology Graph"
                        >
                          <GraphIcon size={12} />
                          <span>Graph</span>
                        </button>
                        <button
                          type="button"
                          className="ax-orca-tab"
                          onClick={() => setRightMode('worktrees')}
                          title="Switch to Worktrees & Diff"
                        >
                          <DiffIcon size={12} />
                          <span>Diff</span>
                        </button>
                        {tasks.length >= 2 ? (
                          <button
                            type="button"
                            className="ax-orca-tab"
                            data-active={layoutMode === 'dual' ? 'true' : undefined}
                            onClick={() => setLayoutMode((m) => (m === 'dual' ? 'split' : 'dual'))}
                            title="Toggle stacked dual-worker panes"
                          >
                            ⊞
                          </button>
                        ) : null}
                      </div>
                    )}
                  />
                </div>
                {secondTask ? (
                  <div className="ax-orca-split-half">
                    <WorkerSplitPane
                      task={secondTask}
                      goal={currentGoal}
                      exchanges={exchanges}
                      replaySeq={replaySeq}
                      commands={commands}
                      stoppable={stoppable}
                      onCommand={runCommand}
                      busy={busy}
                      onRefresh={() => { void orchestration.refresh() }}
                      headerActions={tasks.length > 2 ? (
                        <select
                          value={secondTask.taskId}
                          onChange={(e) => setSecondaryTaskId(e.target.value)}
                          style={{ height: 22, borderRadius: 5, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'inherit', fontSize: 11 }}
                        >
                          {tasks.filter((t) => t.taskId !== primaryTask.taskId).map((t) => (
                            <option key={t.taskId} value={t.taskId} style={{ background: '#161617' }}>{t.name ?? t.taskId}</option>
                          ))}
                        </select>
                      ) : null}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
                <div className="ax-orca-tabstrip">
                  <div className="ax-orca-tabs">
                    {primaryTask ? (
                      <button
                        type="button"
                        className="ax-orca-tab"
                        data-active={effectiveRightMode === 'worker' ? 'true' : undefined}
                        onClick={() => setRightMode('worker')}
                      >
                        <span>{primaryTask.name ?? 'Worker'}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ax-orca-tab"
                      data-active={effectiveRightMode === 'graph' ? 'true' : undefined}
                      onClick={() => setRightMode('graph')}
                    >
                      <GraphIcon size={12} />
                      <span>Graph</span>
                    </button>
                    <button
                      type="button"
                      className="ax-orca-tab"
                      data-active={effectiveRightMode === 'swarm' ? 'true' : undefined}
                      onClick={() => setRightMode('swarm')}
                    >
                      <SwarmIcon size={12} />
                      <span>{`Swarm (${exchanges.length})`}</span>
                    </button>
                    <button
                      type="button"
                      className="ax-orca-tab"
                      data-active={effectiveRightMode === 'worktrees' ? 'true' : undefined}
                      onClick={() => setRightMode('worktrees')}
                    >
                      <WorktreeIcon size={12} />
                      <span>Worktrees</span>
                    </button>
                  </div>
                  {openRightTab ? (
                    <button
                      type="button"
                      className="ax-btn ax-btn-sm ax-btn-ghost"
                      onClick={() => openRightTab('axio-graph')}
                      title="Also dock in right sidebar"
                    >
                      Dock ↗
                    </button>
                  ) : null}
                </div>

                {effectiveRightMode === 'graph' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 }}>
                    <TopologyFlow
                      goal={currentGoal}
                      project={activeWorkspace}
                      catalog={catalog}
                      executors={executors}
                      exchanges={exchanges}
                      selectedNodeId={selectedGraphTarget?.id ?? null}
                      onSelectNode={(target) => {
                        setSelectedGraphTarget(target)
                        if (target.task?.taskId) {
                          setSelectedTaskId(target.task.taskId)
                          setRightMode('worker')
                        }
                      }}
                      direction={direction}
                      viewportKey={`orca:${activeKey}:${effectiveRightMode}:${layoutMode}`}
                      onToggleDirection={() => setDirection((d) => (d === 'TB' ? 'LR' : 'TB'))}
                    />
                    <TimeTravelScrubber
                      headSeq={headSeq}
                      replaySeq={replaySeq}
                      onSeek={(seq) => { void orchestration.seek(seq) }}
                    />
                  </div>
                ) : null}

                {effectiveRightMode === 'swarm' ? (
                  <SwarmBoardPane
                    goalId={currentGoal?.goalId ?? null}
                    exchanges={exchanges}
                    onPosted={() => { void orchestration.refresh() }}
                  />
                ) : null}

                {effectiveRightMode === 'worktrees' ? (
                  <WorktreesPane
                    goal={currentGoal}
                    commands={commands}
                    onCommand={runCommand}
                    busy={busy}
                  />
                ) : null}
              </div>
            )}
          </PaneErrorBoundary>
        </section>
      </div>

      <TelemetryFooter
        hasError={Boolean(snapError)}
        activeCount={activeCount}
        catalog={catalog}
        totalTokensUsed={totalTokensUsed}
        replaySeq={replaySeq}
        headSeq={headSeq}
        onRefresh={() => { void orchestration.refresh() }}
      />
    </div>
  )
}
