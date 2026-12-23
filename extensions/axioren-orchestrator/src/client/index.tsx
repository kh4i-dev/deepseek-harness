import React, { useCallback, useEffect, useRef, useState } from 'react'
import { DOT_KIND, ensureAxioStyles } from './styles.ts'
import { commandApi, orchestration, useModelsCatalog, useStoreValue } from './state/swarm-store.ts'
import { discardTaskWorktree, dispatchGoalFromSession, requestRightSubTab, sessionModeStore, setSessionOrchestrate, showToast } from './state/session-mode-store.ts'
import { ActiveMissionStrip, HeaderMissionPill, HeaderModeSwitcher, OrchestratePlaceholder, OrchestrateToolbarControls } from './components/ComposerControls.tsx'
import { RightSidebarGraphTab } from './components/RightSidebarTab.tsx'
import { ProjectGraphStudio } from './components/ProjectGraphStudio.tsx'
import { OrcaWorkspaceIde } from './components/OrcaWorkspaceIde.tsx'
import { PermissionsPopoverBody, ProvidersPopoverBody, NodeInspectorPane, SwarmBoardPane, TaskWorktreeSection, WorktreesPane } from './components/SwarmAndWorktrees.tsx'
import { AxButton, PortalPopover, TimeTravelScrubber, ToastBanner } from './components/Primitives.tsx'
import { TopologyFlow, buildLiveRepoFlowGraph, buildMissionFlowGraph } from './components/TopologyFlow.tsx'
import { RadialQuickMenu } from './components/RadialQuickMenu.tsx'
import { AxCrystalIcon, OrchestrateIcon } from './components/Icons.tsx'

export const __v4 = {
  AxSidebarMark,
  AxSidebarName,
  AxElementMark,
  AxElementWordmark,
  OrchestrateToolbarControls,
  ActiveMissionStrip,
  HeaderMissionPill,
  HeaderModeSwitcher,
  OrchestratePlaceholder,
  OrchestrateWorkspacePanel,
  RightSidebarGraphTab,
  ProjectGraphStudio,
  OrcaWorkspaceIde,
  WorkspaceStatusStrip,
  TopologyFlow,
  buildMissionFlowGraph,
  buildLiveRepoFlowGraph,
  TimeTravelScrubber,
  SwarmBoardPane,
  WorktreesPane,
  NodeInspectorPane,
  TaskWorktreeSection,
  PermissionsPopoverBody,
  ProvidersPopoverBody,
  RadialQuickMenu,
  sessionModeStore,
  setSessionOrchestrate,
  orchestration,
  dispatchGoalFromSession,
  discardTaskWorktree,
}

export const inject = ['slots', 'layout'] as const

function AxSidebarMark() {
  return (
    <span className="ax-brand-hex" data-axio-sidebar-mark="true" aria-hidden="true">
      <AxCrystalIcon size={24} />
    </span>
  )
}

function AxSidebarName() {
  return (
    <span className="ax-brand-word" data-axio-sidebar-name="true">
      AXIOREN<sup className="ax-brand-idx">08</sup>
    </span>
  )
}

function AxElementMark() {
  return (
    <span className="ax-element-tile" data-axio-element-mark="true" aria-hidden="true">
      <span className="ax-el-num">08</span>
      <span className="ax-el-valence" />
      <span className="ax-el-sym">Ax</span>
      <span className="ax-el-mass">8.04</span>
    </span>
  )
}

function AxElementWordmark() {
  return (
    <span className="ax-element-wordmark" data-axio-element-wordmark="true">
      <span className="ax-element-title">AXIOREN</span>
    </span>
  )
}

function SessionGraphHeaderAction({ openGraphTab, onNewSession, sessionId }: { openGraphTab?: (sid?: string) => void; onNewSession?: () => void; sessionId?: string }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <HeaderModeSwitcher sessionId={sessionId} onNewSession={onNewSession} openGraphTab={openGraphTab} />
      <HeaderMissionPill sessionId={sessionId} openGraphTab={openGraphTab} />
      <button
        type="button"
        className="ax-btn ax-btn-sm ax-btn-ghost"
        title="Open AXIOREN Inspector (Topology Graph, Swarm Board & Worktree Diff)"
        data-axio-open-graph="true"
        onClick={() => openGraphTab?.(sessionId)}
      >
        Inspector
      </button>
    </div>
  )
}

function WorkspaceStatusStrip({ wide = true, onOpenInspector }: { wide?: boolean; onOpenInspector?: () => void }) {
  const snapshot = useStoreValue(orchestration, (s) => s)
  const catalog = useModelsCatalog()
  const [open, setOpen] = useState(false)
  const [commands, setCommands] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    orchestration.start()
    return () => orchestration.stop()
  }, [])

  useEffect(() => {
    if (!open) return undefined
    let active = true
    void commandApi.surface().then((res) => {
      if (active && res.available) setCommands(new Set(res.commands))
    })
    return () => { active = false }
  }, [open, snapshot.headSeq])

  const runCommand = useCallback(async (cmd: string, payload: Record<string, unknown>) => {
    setBusy(true)
    try {
      await commandApi.send(cmd, payload)
      await orchestration.refresh()
    } finally {
      setBusy(false)
    }
  }, [])

  const goals = snapshot.data?.views?.board?.goals ?? []
  const latestGoal = goals.at(-1) ?? null
  const latestTasks = latestGoal?.tasks ?? []
  const activeCount = latestTasks.filter((t) => t.status === 'running' || t.status === 'verifying').length
  const summary = snapshot.data?.views?.board?.summary
  // Số đếm lấy từ views.board.summary — CÙNG nguồn với board (toàn bộ lịch sử),
  // không đếm riêng goal mới nhất (tránh lệch giữa strip và board). Board tách
  // blocked/failed nên strip cũng tách khi có failed.
  const blockedCount = summary?.blocked ?? 0
  const failedCount = summary?.failed ?? 0
  const needsAttention = blockedCount + failedCount
  const attentionLabel = blockedCount > 0 && failedCount > 0
    ? `${blockedCount} blocked · ${failedCount} failed`
    : blockedCount > 0
      ? `${blockedCount} blocked`
      : `${failedCount} failed`
  const anyActive = (summary?.active ?? 0) > 0 || activeCount > 0
  const state = snapshot.error
    ? 'disconnected'
    : !snapshot.ok
      ? 'connecting'
      : anyActive
        ? `${Math.max(activeCount, summary?.active ?? 0)} active`
        : needsAttention > 0
          ? attentionLabel
          : 'ready'
  const dotKind = snapshot.error ? 'error' : anyActive ? 'ongoing' : needsAttention > 0 ? 'warning' : 'done'

  const byoa = catalog.byoaAgents ?? []
  const readyCli = byoa.filter((a) => a.available).length
  const taskCount = summary?.tasks ?? 0
  const trailingText = catalog.loaded && byoa.length > 0 ? `${readyCli}/${byoa.length} CLI` : `${taskCount} tasks`

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="ax-status-strip"
        data-axio-status-strip="true"
        data-compact={wide === false ? 'true' : undefined}
        data-active={open ? 'true' : undefined}
        onClick={() => setOpen((v) => !v)}
        aria-label={`AXIOREN Engines (${state})`}
        title={`AXIOREN · ${state} · ${taskCount} total task${taskCount === 1 ? '' : 's'} (click for Providers & CLI Engines)`}
      >
        {wide === false ? (
          <span className="ax-status-mini" data-axio-status-mini="true" aria-hidden="true">
            <OrchestrateIcon size={14} />
            <span className="ax-status-mini-dot" data-kind={dotKind} />
          </span>
        ) : (
          <>
            <span className="ax-dot" data-kind={dotKind} aria-hidden="true" />
            <span className="ax-status-label">{`AXIOREN · ${state}`}</span>
            <span className="ax-caption ax-status-count">{trailingText}</span>
          </>
        )}
      </button>
      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="top-start" width={360}>
        <div className="ax-pop-head">
          <span className="ax-pop-title">Engines &amp; CLI Providers</span>
          {onOpenInspector ? (
            <AxButton
              label="Open Inspector"
              size="sm"
              onClick={() => {
                setOpen(false)
                onOpenInspector()
              }}
            />
          ) : null}
        </div>
        <ProvidersPopoverBody
          catalog={catalog}
          data={snapshot.data}
          commands={commands}
          onCommand={runCommand}
          busy={busy}
        />
      </PortalPopover>
    </>
  )
}

/** The main panel id shared by the sidebar.panellist entry and the synced ui-sidebar navigation row. */
const AXIO_WORKSPACE_PANEL_ID = 'axio-workspace'

/** The sidebar's AXIOREN Orchestrate entry icon; the sidebar owns the button, label, and selected state around it. */
function AxWorkspacePanelIcon({ size }: { size?: number }) {
  return <OrchestrateIcon size={size} />
}

/**
 * AXIOREN Orchestrate main panel (`main` slot, key `axio-workspace` — G5/D2):
 * the synced ui-sidebar navigation row (`panelId: 'axio-workspace'`) opens it
 * through `layout.selectPanel`. The body reuses the composer's Orchestrate
 * components over the session-mode and orchestration stores; the latest
 * Orchestrate-ON session carries the mission strip.
 */
function OrchestrateWorkspacePanel({
  useSessions,
  openGraphTab,
  onNewSession,
  onOpenSession,
}: {
  useSessions?: <R>(selector: (state: { byId?: Record<string, { cwd?: string }> }) => R) => R
  openGraphTab?: (sid?: string) => void
  onNewSession?: () => void
  onOpenSession?: (sessionId: string) => void
}) {
  useEffect(() => {
    ensureAxioStyles()
    orchestration.start()
    return () => orchestration.stop()
  }, [])
  const mode = useStoreValue(sessionModeStore, (s) => s)
  const snapshot = useStoreValue(orchestration, (s) => s)

  const onSessions = Object.keys(mode.orchestrateBySession).filter((id) => mode.orchestrateBySession[id])
  const sessionId = onSessions.at(-1) ?? null
  const missionActive = sessionId !== null && Boolean(
    mode.submittingBySession[sessionId]
    || (mode.planBySession[sessionId]?.parts?.length ?? 0) > 0
    || mode.inlineErrorBySession[sessionId],
  )
  const summary = snapshot.data?.views?.board?.summary
  const recentGoals = (snapshot.data?.views?.board?.goals ?? []).slice(-8).reverse()
  const status = snapshot.error
    ? 'engines disconnected'
    : !snapshot.ok
      ? 'connecting to engines…'
      : `${summary?.active ?? 0} active · ${summary?.tasks ?? 0} tasks total`

  return (
    <div className="ax-orchestrate-panel" data-axio-panel="axio-workspace" data-axio-workspace="true">
      <header className="ax-orchestrate-head">
        <span className="ax-orchestrate-glyph" aria-hidden="true"><OrchestrateIcon size={18} /></span>
        <div className="ax-orchestrate-headtext">
          <h2 className="ax-orchestrate-title">AXIOREN Orchestrate</h2>
          <span className="ax-caption">{status}</span>
        </div>
        <AxButton label="New session" size="sm" variant="primary" onClick={() => onNewSession?.()} />
        <AxButton label="Open Inspector" size="sm" onClick={() => openGraphTab?.(sessionId ?? undefined)} />
      </header>
      <div className="ax-orchestrate-body">
        {sessionId !== null && missionActive ? (
          <ActiveMissionStrip sessionId={sessionId} useSessions={useSessions} openGraphTab={openGraphTab} />
        ) : recentGoals.length > 0 ? null : (
          <div className="ax-empty">
            <h3>No active mission</h3>
            <p>
              {onSessions.length > 0
                ? 'Orchestrate is on for the latest session — describe what to orchestrate in the composer and press Enter to dispatch.'
                : 'Turn on Orchestrate in the composer (Direct | Swarm switcher), then describe a goal to run it across models and isolated worktrees.'}
            </p>
          </div>
        )}
        {recentGoals.length > 0 ? (
          <section aria-label="Recent missions" className="ax-orchestrate-recent">
            <h3 className="ax-caption">Recent missions</h3>
            {recentGoals.map((goal) => {
              const tasks = goal.tasks ?? []
              const done = tasks.filter((t) => t.status === 'done').length
              const lead = tasks.find((t) => t.status === 'running' || t.status === 'verifying')
                ?? tasks.find((t) => t.status !== 'done')
                ?? tasks[0]
              const { sessionId: missionSession } = goal
              return (
                <button
                  key={goal.goalId}
                  type="button"
                  className="ax-dock-worker-row"
                  disabled={!missionSession}
                  title={missionSession ? 'Open this mission in its session' : 'This mission was not started from a session'}
                  onClick={() => { if (missionSession) onOpenSession?.(missionSession) }}
                >
                  <span className="ax-orchestrate-recent-title">
                    <span className="ax-dot" data-kind={DOT_KIND[lead?.status ?? ''] ?? 'idle'} aria-hidden="true" />
                    <span>{goal.text ?? goal.goalId}</span>
                  </span>
                  <span className="ax-caption">{`${done}/${tasks.length} done`}</span>
                </button>
              )
            })}
          </section>
        ) : null}
      </div>
    </div>
  )
}

interface CordisClientLike {
  get(name: string): unknown
  effect(fn: () => void | (() => void), label?: string): void
  inject?(deps: readonly string[], fn: (scope: Record<string, unknown>) => void): void
  logger?: { warn?(msg: string): void }
  slots: {
    inject(slotName: string, fn: () => (() => void) | void): void
    register(opts: Record<string, unknown>, comp: unknown): () => void
  }
}

/** The conversation the shell has open or will restore at boot: ui-workspace persists its selection here. */
function selectedSessionId(): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const saved = JSON.parse(localStorage.getItem('dsh.sessions.current') ?? 'null') as { sessionId?: unknown } | null
    return typeof saved?.sessionId === 'string' ? saved.sessionId : null
  } catch {
    return null
  }
}

export function apply(ctx: CordisClientLike): void {
  ensureAxioStyles()
  if (typeof document !== 'undefined') {
    ctx.effect(() => {
      const prevTitle = document.title
      document.title = 'AXIOREN'
      return () => {
        if (document.title === 'AXIOREN' && prevTitle) document.title = prevTitle
      }
    }, 'axioren-orchestrator: document title')
  }
  const layout = ctx.get('layout') as { selectPanel(key: string | null): void } | undefined
  if (layout === undefined) throw new Error('AXIOREN requires the layout service')

  const openRightTab = (tabId: string) => {
    try {
      const sr = ctx.get('sidebarRight') as { openTab?(id: string): void } | undefined
      if (sr && typeof sr.openTab === 'function') {
        sr.openTab(tabId)
      } else {
        showToast('warn', `Open a session first to view "${tabId}" inspector`)
      }
    } catch (error) {
      showToast('warn', `Open a session first to view "${tabId}" inspector`)
      ctx.logger?.warn?.(`AXIOREN: could not open right tab ${tabId}: ${String(error)}`)
    }
  }

  const openGraphTab = () => openRightTab('axio-graph')

  // The shell hides a session without chat turns from its list, and a Swarm session may have none:
  // the mission is the way back to it.
  const openMissionSession = (sessionId: string) => {
    const uiWs = ctx.get('uiWorkspace') as { openSession?(id: string): void } | undefined
    if (typeof uiWs?.openSession !== 'function') return
    setSessionOrchestrate(sessionId, true)
    uiWs.openSession(sessionId)
  }

  let besideMissionInFlight = false
  /** Create a session beside one that has missions but no chat turns, which the shell would hand out again as new. */
  const startBesideMission = (): boolean => {
    if (besideMissionInFlight) return true
    const current = selectedSessionId()
    const goals = orchestration.getSnapshot().data?.views?.board?.goals ?? []
    if (current === null || !goals.some((goal) => goal.sessionId === current)) return false
    const workspaces = ctx.get('workspaces') as { list: { getSnapshot(): { items: { workspaceId: string; sessionIds: string[] }[] } } } | undefined
    const sessions = ctx.get('sessions') as { create(request: { workspaceId: string }): Promise<string> } | undefined
    const uiWs = ctx.get('uiWorkspace') as { openSession(id: string): void } | undefined
    const workspace = workspaces?.list.getSnapshot().items.find((item) => item.sessionIds.includes(current))
    if (!sessions || !uiWs || !workspace) return false
    besideMissionInFlight = true
    void sessions.create({ workspaceId: workspace.workspaceId }).then(
      (id) => uiWs.openSession(id),
      (error: unknown) => showToast('bad', error instanceof Error ? error.message : String(error)),
    ).finally(() => { besideMissionInFlight = false })
    return true
  }

  const triggerNewSession = () => {
    if (startBesideMission()) return
    try {
      const uiWs = ctx.get('uiWorkspace') as { startSession?(id?: string): void; currentId?: string } | undefined
      if (uiWs && typeof uiWs.startSession === 'function') {
        uiWs.startSession(uiWs.currentId)
        return
      }
    } catch { /* fallback below */ }
    if (typeof document !== 'undefined') {
      const buttons = Array.from(document.querySelectorAll('button'))
      const newBtn = buttons.find((b) => /New Session/i.test(b.textContent ?? ''))
      newBtn?.click()
    }
  }

  const toggleStudioPanel = () => {
    requestRightSubTab('swarm')
    openGraphTab()
  }

  // Single Unified Composer 1B interceptor:
  // When Orchestrate (Swarm) is active for this Session, pressing Enter / clicking DSH's single ↑ button
  // dispatches the Swarm goal seamlessly instead of sending a Direct 1-agent chat turn.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['conversation'], (scope) => {
      const conv = scope.conversation as {
        registerSubmitInterceptor?(
          fn: (p: { sessionId: string; text: string }) => Promise<{ kind: 'success' | 'error'; text?: string } | undefined>,
        ): () => void
      } | undefined
      if (!conv || typeof conv.registerSubmitInterceptor !== 'function') return
      ctx.effect(() => conv.registerSubmitInterceptor!((async ({ sessionId, text }) => {
        const snap = sessionModeStore.getSnapshot()
        if (!snap.orchestrateBySession[sessionId]) return undefined
        const res = await dispatchGoalFromSession({ sessionId, text, openGraphTab })
        if (res.ok) return { kind: 'success' }
        return { kind: 'error', text: res.error }
      })), 'axioren-orchestrator: single-composer orchestrate interceptor')
    })
  }

  // Sidebar footer engine & provider status trigger (Unified Single Shell)
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register(
    { name: 'sidebar.footer.action', id: 'axio-workspace-status', order: 50, inject: () => ({ onOpenInspector: openGraphTab }) },
    WorkspaceStatusStrip,
  ))

  // AXIOREN Orchestrate main panel (G5/D2): the synced ui-sidebar navigation
  // row declares { panelId: 'axio-workspace', label: 'AXIOREN Orchestrate' } —
  // the row shows only when a sidebar.panellist entry carries the same id,
  // and layout.selectPanel accepts only a registered main key.
  ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: AXIO_WORKSPACE_PANEL_ID, inject: () => ({ openGraphTab, onNewSession: triggerNewSession, onOpenSession: openMissionSession }) },
    OrchestrateWorkspacePanel,
  ))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
    { name: 'sidebar.panellist', id: AXIO_WORKSPACE_PANEL_ID, order: -100, label: 'AXIOREN Orchestrate' },
    AxWorkspacePanelIcon,
  ))

  // Phase 1 product landing (reversible): the AXIOREN workspace is the default
  // main panel at first boot. A reload returns to the open conversation instead,
  // which may be streaming or waiting for an approval. layout.selectPanel accepts only registered main keys
  // and the main-slot registration runs inside the slots.inject callback, so
  // retry with a bounded cap (5 s) and stop as soon as the panel is active.
  if (selectedSessionId() === null) ctx.effect(() => {
    let attempts = 0
    const info = (layout as { panelInfo?: { getSnapshot(): { activePanelId: string | null } } }).panelInfo
    const timer = setInterval(() => {
      attempts += 1
      layout.selectPanel(AXIO_WORKSPACE_PANEL_ID)
      const active = info === undefined ? undefined : info.getSnapshot().activePanelId
      if (active === AXIO_WORKSPACE_PANEL_ID || attempts >= 25) clearInterval(timer)
    }, 200)
    return () => clearInterval(timer)
  }, 'axioren-orchestrator: auto-open workspace')

  // Unified Single Composer controls & ambient run progress
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register(
    { name: 'conversation.input.left', id: 'axio-orchestrate-controls', order: 20, inject: () => ({ openGraphTab }) },
    OrchestrateToolbarControls,
  ))

  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'axio-active-mission-strip', order: 10, inject: () => ({ openGraphTab }) },
    ActiveMissionStrip,
  ))

  ctx.slots.inject('conversation.input.placeholder', () => ctx.slots.register(
    {
      name: 'conversation.input.placeholder',
      id: 'axio-orchestrate-placeholder',
      priority: 50,
      select: (owner: { sessionId?: string } | undefined) => owner?.sessionId ?? null,
    },
    OrchestratePlaceholder,
  ))

  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'axio-header-graph', order: 20, inject: () => ({ openGraphTab, onNewSession: triggerNewSession }) },
    SessionGraphHeaderAction,
  ))

  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register(
    { name: 'sidebar.brand.mark', id: 'axio-sidebar-mark', priority: -10 },
    AxSidebarMark,
  ))

  ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register(
    { name: 'sidebar.brand.name', id: 'axio-sidebar-name', priority: -10 },
    AxSidebarName,
  ))

  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register(
    { name: 'conversation.hero.brand.mark', id: 'axio-element-mark', priority: -10 },
    AxElementMark,
  ))

  ctx.slots.inject('conversation.hero.brand.name', () => ctx.slots.register(
    { name: 'conversation.hero.brand.name', id: 'axio-element-name', priority: -10 },
    AxElementWordmark,
  ))

  // App-wide Toast & Radial Quick-Action Menu overlays
  ctx.slots.inject('shell.overlay', () => ctx.slots.register(
    { name: 'shell.overlay', id: 'axio-toast-banner' },
    ToastBanner,
  ))

  ctx.slots.inject('shell.overlay', () => ctx.slots.register(
    { name: 'shell.overlay', id: 'axio-radial-menu', inject: () => ({ openRightTab, openGraphTab, toggleStudioPanel }) },
    RadialQuickMenu,
  ))

  // Right Sidebar Docked Live Topology + Swarm + Worktrees Tab
  if (typeof ctx.inject === 'function') {
    ctx.inject(['sidebarRightTabs'], (scope) => {
      const srt = scope.sidebarRightTabs as { register(def: Record<string, unknown>): () => void }
      const sEffect = scope.effect as ((fn: () => () => void, label: string) => void) | undefined
      const reg = () => srt.register({
        id: 'axio-graph',
        kind: 'axio-graph',
        priority: 'extension',
        title: () => 'AXIOREN Graph',
        guide: [{
          id: 'axio-graph',
          order: 65,
          title: () => 'AXIOREN Graph',
          description: () => 'Live Leader-Worker DAG, Swarm Board & Worktree Diffs',
        }],
      })
      if (typeof sEffect === 'function') sEffect(reg, 'axioren-orchestrator: sidebar-right graph tab')
      else ctx.effect(reg, 'axioren-orchestrator: sidebar-right graph tab')
    })
  }

  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: 'axio-graph' },
    RightSidebarGraphTab,
  ))
}
