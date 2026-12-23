import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { BridgeGoal, BridgeTask, ExecutorInfo, ModelsCatalog, OrchestrationSnapshotData, ProjectEntry } from '../types.ts'
import { DOT_KIND, EX_SHORT_NAME, displayStatus } from '../styles.ts'
import { filterGoalsForWorkspace, normalizePathKey, resolveTaskModelOrExecutor } from '../state/swarm-store.ts'
import { PortalPopover } from './Primitives.tsx'
import { PermissionsPopoverBody, ProvidersPopoverBody } from './SwarmAndWorktrees.tsx'
import { GraphIcon, LeaderIcon, ProviderIcon, SandboxIcon, SwarmIcon, WorktreeIcon } from './Icons.tsx'

export type RightPaneMode = 'worker' | 'graph' | 'swarm' | 'worktrees'

function fmtRelTime(iso?: string | null): string {
  if (!iso) return 'now'
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return 'now'
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  return `${Math.floor(hr / 24)}d`
}

const KNOWN_BYOA_IDS = ['codex', 'antigravity', 'opencode', 'claude-code', 'gemini-cli'] as const

export interface UnifiedSidebarProps {
  connectionOk: boolean
  workspaces: readonly ProjectEntry[]
  activeWorkspace: ProjectEntry | null
  allGoals: readonly BridgeGoal[]
  currentGoal: BridgeGoal | null
  tasks: readonly BridgeTask[]
  primaryTaskId: string | null
  secondTaskId: string | null
  effectiveRightMode: RightPaneMode
  rightMode: RightPaneMode
  exchangesCount: number
  summaryTasks?: number
  activeCount: number
  targetApp: string
  executors: readonly ExecutorInfo[]
  catalog: ModelsCatalog
  snapshotData: OrchestrationSnapshotData | null
  commands: Set<string>
  busy: boolean
  fullAccessEnabled: boolean
  providersOpen: boolean
  sandboxOpen: boolean
  setProvidersOpen: React.Dispatch<React.SetStateAction<boolean>>
  setSandboxOpen: React.Dispatch<React.SetStateAction<boolean>>
  onSelectRightMode: (mode: RightPaneMode) => void
  onSelectWorkspace: (wsPath: string) => void
  onSelectMission: (wsPath: string, goalId: string, firstTaskId: string | null, secondTaskId: string | null) => void
  onSelectWorker: (wsPath: string, goalId: string, taskId: string) => void
  onSelectTargetApp: (appId: string) => void
  onCommand: (cmd: string, payload: Record<string, unknown>) => Promise<void> | void
}

export const UnifiedSidebar = memo(function UnifiedSidebar({
  connectionOk,
  workspaces,
  activeWorkspace,
  allGoals,
  currentGoal,
  tasks,
  primaryTaskId,
  secondTaskId,
  effectiveRightMode,
  rightMode,
  exchangesCount,
  summaryTasks,
  activeCount,
  targetApp,
  executors,
  catalog,
  snapshotData,
  commands,
  busy,
  fullAccessEnabled,
  providersOpen,
  sandboxOpen,
  setProvidersOpen,
  setSandboxOpen,
  onSelectRightMode,
  onSelectWorkspace,
  onSelectMission,
  onSelectWorker,
  onSelectTargetApp,
  onCommand,
}: UnifiedSidebarProps) {
  const [rawFilter, setRawFilter] = useState('')
  const [filterText, setFilterText] = useState('')
  const providersAnchorRef = useRef<HTMLButtonElement | null>(null)
  const sandboxAnchorRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setFilterText(rawFilter), 120)
    return () => clearTimeout(timer)
  }, [rawFilter])

  const workspaceList = useMemo(() => {
    const q = filterText.trim().toLowerCase()
    return workspaces.filter((w) => !q || (w.title ?? '').toLowerCase().includes(q) || (w.path ?? '').toLowerCase().includes(q))
  }, [workspaces, filterText])

  const agentApps = useMemo(() => {
    const byoaMap = new Map((catalog.byoaAgents ?? []).map((a) => [a.id, a]))
    const execMap = new Map((executors ?? []).map((e) => [e.id, e]))
    const items: { id: string; label: string; ready: boolean; title: string }[] = [
      {
        id: 'native',
        label: 'AXIOREN',
        ready: catalog.nimConfigured || (catalog.models?.length ?? 0) > 0,
        title: 'AXIOREN Native Swarm Coordinator & Dispatcher',
      },
    ]
    for (const id of KNOWN_BYOA_IDS) {
      const fromCatalog = byoaMap.get(id)
      const fromExec = execMap.get(id)
      const ready = Boolean(fromCatalog?.available) || fromExec?.availability?.state === 'HEALTHY'
      items.push({
        id,
        label: EX_SHORT_NAME[id] ?? id,
        ready,
        title: `${fromCatalog?.displayName ?? EX_SHORT_NAME[id] ?? id} (${ready ? 'CLI detected' : 'Not detected in PATH'})`,
      })
    }
    return items
  }, [catalog.byoaAgents, catalog.nimConfigured, catalog.models, executors])

  const readyByoaCount = agentApps.filter((a) => a.id !== 'native' && a.ready).length

  return (
    <aside className="ax-orca-sidebar" data-axio-orca-sidebar="true">
      <div className="ax-orca-search">
        <input
          type="text"
          placeholder="Search workspaces & tasks…"
          value={rawFilter}
          onChange={(e) => setRawFilter(e.target.value)}
        />
      </div>

      <nav className="ax-orca-nav" aria-label="Workspace views">
        <button
          type="button"
          className="ax-orca-nav-row"
          data-active={effectiveRightMode === 'worker' ? 'true' : undefined}
          onClick={() => onSelectRightMode('worker')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <LeaderIcon size={13} />
            <span>Tasks</span>
          </span>
          <span className="ax-mono ax-caption">{summaryTasks ?? tasks.length}</span>
        </button>
        <button
          type="button"
          className="ax-orca-nav-row"
          data-active={effectiveRightMode === 'graph' ? 'true' : undefined}
          onClick={() => onSelectRightMode('graph')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <GraphIcon size={13} />
            <span>Topology Graph</span>
          </span>
          <span className="ax-mono ax-caption">{activeCount > 0 ? `${activeCount} live` : 'DAG'}</span>
        </button>
        <button
          type="button"
          className="ax-orca-nav-row"
          data-active={effectiveRightMode === 'swarm' ? 'true' : undefined}
          onClick={() => onSelectRightMode('swarm')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <SwarmIcon size={13} />
            <span>Swarm Board</span>
          </span>
          <span className="ax-mono ax-caption">{exchangesCount}</span>
        </button>
        <button
          type="button"
          className="ax-orca-nav-row"
          data-active={effectiveRightMode === 'worktrees' ? 'true' : undefined}
          onClick={() => onSelectRightMode('worktrees')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <WorktreeIcon size={13} />
            <span>Worktrees &amp; Diff</span>
          </span>
          <span className="ax-mono ax-caption">{tasks.filter((t) => Boolean(t.workspace?.branch)).length}</span>
        </button>
      </nav>

      {/* External App Steering & BYOA CLI Availability */}
      <div className="ax-byoa-section" data-axio-byoa-panel="true">
        <div className="ax-byoa-title">
          <span>Agents &amp; Apps</span>
          <span className="ax-mono">{`${readyByoaCount}/5 CLI`}</span>
        </div>
        <div className="ax-byoa-grid">
          {agentApps.map((app) => {
            const active = targetApp === app.id
            return (
              <button
                key={app.id}
                type="button"
                className="ax-byoa-chip"
                data-active={active ? 'true' : undefined}
                data-byoa-id={app.id}
                title={app.title}
                onClick={() => onSelectTargetApp(app.id)}
              >
                <span className="ax-byoa-chip-name">{app.label}</span>
                <span className="ax-dot" data-kind={app.ready ? 'done' : 'idle'} />
              </button>
            )
          })}
        </div>
      </div>

      <div className="ax-orca-projects">
        <div className="ax-orca-host-bar">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="ax-dot" data-kind={connectionOk ? 'done' : 'warning'} />
            <span>Local Machine</span>
          </span>
          <span className="ax-mono ax-caption">{workspaceList.length}</span>
        </div>

        {workspaceList.map((ws) => {
          const isWsSelected = Boolean(activeWorkspace && normalizePathKey(ws.path) === normalizePathKey(activeWorkspace.path))
          const wsGoals = filterGoalsForWorkspace(allGoals, ws.path)
          const q = filterText.trim().toLowerCase()
          const filteredGoals = wsGoals.filter((g) => {
            if (!q) return true
            return (g.text ?? '').toLowerCase().includes(q)
              || (g.tasks ?? []).some((t) => (t.name ?? t.taskId).toLowerCase().includes(q))
          })
          const wsLabel = ws.title ?? ws.name ?? (ws.path.split(/[/\\]/).filter(Boolean).pop() || 'workspace')
          return (
            <div key={ws.path} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                className="ax-orca-proj-head"
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectWorkspace(ws.path)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{wsLabel}</span>
                <span className="ax-caption ax-mono">{ws.isGit ? (ws.branch ?? 'git') : 'dir'}</span>
              </div>

              {filteredGoals.length === 0 ? (
                <div className="ax-orca-wt-card" data-active={isWsSelected ? 'true' : undefined} onClick={() => onSelectWorkspace(ws.path)}>
                  <div className="ax-orca-wt-title">
                    <span className="ax-dot" data-kind="idle" />
                    <span>Ready for mission</span>
                  </div>
                  <div className="ax-orca-wt-branch">{ws.isGit ? `branch/${ws.branch ?? 'main'}` : ws.path}</div>
                </div>
              ) : filteredGoals.slice(-5).reverse().map((g) => {
                const isGoalSelected = currentGoal?.goalId === g.goalId
                const gTasks = g.tasks ?? []
                const gRunning = gTasks.some((t) => t.status === 'running' || t.status === 'verifying')
                const gBad = gTasks.some((t) => t.status === 'blocked' || t.status === 'failed' || t.status === 'merge_conflict')
                const gDot = gRunning ? 'ongoing' : (gBad ? 'error' : (g.verdict === 'verified' ? 'done' : 'idle'))
                const branchTag = gTasks.find((t) => t.workspace?.branch)?.workspace?.branch ?? (ws.isGit ? (ws.branch ?? 'main') : 'shared')
                return (
                  <div
                    key={g.goalId}
                    className="ax-orca-wt-card"
                    data-active={isGoalSelected ? 'true' : undefined}
                    data-goal-id={g.goalId}
                    onClick={() => {
                      onSelectMission(ws.path, g.goalId, gTasks[0]?.taskId ?? null, gTasks[1]?.taskId ?? null)
                    }}
                  >
                    <div className="ax-orca-wt-title">
                      <span className="ax-dot" data-kind={gDot} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 auto' }}>
                        {(g.text ?? g.goalId).slice(0, 42)}
                      </span>
                      <span className="ax-caption">{fmtRelTime(g.verdictAt ?? g.createdAt)}</span>
                    </div>
                    <div className="ax-orca-wt-branch">{branchTag}</div>

                    {gTasks.map((t) => {
                      const isTaskActive = rightMode === 'worker' && (primaryTaskId === t.taskId || secondTaskId === t.taskId)
                      return (
                        <button
                          key={t.taskId}
                          type="button"
                          className="ax-orca-worker-sub"
                          data-active={isTaskActive ? 'true' : undefined}
                          onClick={(ev) => {
                            ev.stopPropagation()
                            onSelectWorker(ws.path, g.goalId, t.taskId)
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span className="ax-dot" data-kind={DOT_KIND[displayStatus(t)] ?? 'idle'} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name ?? t.taskId}</span>
                          </span>
                          <span className="ax-caption ax-mono" style={{ fontSize: 10.5, whiteSpace: 'nowrap', flex: '0 0 auto', maxWidth: 96, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {resolveTaskModelOrExecutor(t)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>

      <div className="ax-orca-sb-foot">
        <button
          ref={providersAnchorRef}
          type="button"
          className="ax-pill-btn"
          data-active={providersOpen ? 'true' : undefined}
          onClick={() => setProvidersOpen((v) => !v)}
        >
          <ProviderIcon size={12} />
          <span>Providers</span>
        </button>
        <button
          ref={sandboxAnchorRef}
          type="button"
          className="ax-pill-btn"
          data-active={sandboxOpen ? 'true' : undefined}
          onClick={() => setSandboxOpen((v) => !v)}
        >
          <SandboxIcon size={12} />
          <span>{fullAccessEnabled ? 'Full access' : 'Sandbox'}</span>
        </button>
        <PortalPopover open={providersOpen} anchorRef={providersAnchorRef} onClose={() => setProvidersOpen(false)} prefer="top-start" width={360}>
          <ProvidersPopoverBody catalog={catalog} data={snapshotData} commands={commands} onCommand={onCommand} busy={busy} />
        </PortalPopover>
        <PortalPopover open={sandboxOpen} anchorRef={sandboxAnchorRef} onClose={() => setSandboxOpen(false)} prefer="top-start" width={360}>
          <PermissionsPopoverBody data={snapshotData} commands={commands} onCommand={onCommand} busy={busy} />
        </PortalPopover>
      </div>
    </aside>
  )
})
