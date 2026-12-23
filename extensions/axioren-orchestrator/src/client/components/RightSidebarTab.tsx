import React, { useCallback, useEffect, useState } from 'react'
import type { GraphInspectorTarget, ProjectEntry } from '../types.ts'
import { AXIO_CONSTANTS, ensureAxioStyles } from '../styles.ts'
import { commandApi, filterGoalsForWorkspace, orchestration, useModelsCatalog, useProjects, useStoreValue } from '../state/swarm-store.ts'
import { requestRightSubTab, sessionModeStore, showToast } from '../state/session-mode-store.ts'
import { TimeTravelScrubber } from './Primitives.tsx'
import { TopologyFlow } from './TopologyFlow.tsx'
import { NodeInspectorPane, SwarmBoardPane, WorktreesPane } from './SwarmAndWorktrees.tsx'
import { GraphIcon, SwarmIcon, WorktreeIcon } from './Icons.tsx'

export function RightSidebarGraphTab({
  sessionId,
  useSessions,
}: {
  sessionId?: string
  useSessions?: <R>(selector: (state: { byId?: Record<string, { cwd?: string }> }) => R) => R
}) {
  useEffect(() => {
    ensureAxioStyles()
    orchestration.start()
    return () => orchestration.stop()
  }, [])

  const snap = useStoreValue(orchestration, (s) => s)
  const catalog = useModelsCatalog()
  const projects = useProjects()
  const [subTab, setSubTab] = useState<'graph' | 'swarm' | 'worktrees'>('graph')
  const requestedRightSubTab = useStoreValue(sessionModeStore, (s) => s.requestedRightSubTab)
  useEffect(() => {
    if (!requestedRightSubTab) return
    setSubTab(requestedRightSubTab)
    requestRightSubTab(null)
  }, [requestedRightSubTab])
  const [selectedNode, setSelectedNode] = useState<GraphInspectorTarget | null>(null)
  const [direction, setDirection] = useState<'TB' | 'LR'>('TB')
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
  }, [snap.headSeq])

  const sessionCwd = typeof useSessions === 'function' && sessionId
    ? useSessions((s) => s.byId?.[sessionId]?.cwd ?? null)
    : null

  const allGoals = snap.data?.views?.board?.goals ?? []
  const projectGoals = filterGoalsForWorkspace(allGoals, sessionCwd)
  const goal = (projectGoals.length > 0 ? projectGoals : allGoals).at(-1) ?? null
  const exchanges = snap.data?.views?.agents?.exchanges ?? []
  const executors = snap.data?.views?.apps?.executors ?? []

  const activeProject: ProjectEntry | null = sessionCwd
    ? (projects.workspaces.find((w) => w.path.toLowerCase() === sessionCwd.toLowerCase()) ?? { path: sessionCwd, title: sessionCwd.split(/[/\\]/).filter(Boolean).pop(), isGit: true })
    : (projects.active ?? projects.workspaces[0] ?? null)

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

  if (selectedNode) {
    return (
      <div className="ax-sidebar-tab">
        <NodeInspectorPane
          node={selectedNode}
          goal={goal}
          exchanges={exchanges}
          replaySeq={snap.replaySeq}
          commands={commands}
          stoppable={stoppable}
          onCommand={runCommand}
          busy={busy}
          onClose={() => setSelectedNode(null)}
          onRefresh={() => { void orchestration.refresh() }}
        />
      </div>
    )
  }

  return (
    <div className="ax-sidebar-tab" data-axio-right-graph="true">
      <div className="ax-subtabs">
        <div className="ax-seg" role="tablist">
          <button type="button" role="tab" aria-selected={subTab === 'graph' ? 'true' : 'false'} onClick={() => setSubTab('graph')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <GraphIcon size={12} />
            <span>Graph</span>
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'swarm' ? 'true' : 'false'} onClick={() => setSubTab('swarm')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <SwarmIcon size={12} />
            <span>{`Swarm (${exchanges.filter((e) => !goal || !e.goalId || e.goalId === goal.goalId).length})`}</span>
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'worktrees' ? 'true' : 'false'} onClick={() => setSubTab('worktrees')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <WorktreeIcon size={12} />
            <span>{`Worktrees (${(goal?.tasks ?? []).filter((t) => t?.workspace?.dir && t.workspace?.status !== 'released').length})`}</span>
          </button>
        </div>
      </div>

      {subTab === 'graph' ? (
        <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, width: '100%', height: '100%' }}>
          <div style={{ flex: '1 1 0', minHeight: 260, width: '100%', position: 'relative', display: 'flex' }}>
            <TopologyFlow
              goal={goal}
              project={activeProject}
              catalog={catalog}
              executors={executors}
              exchanges={exchanges}
              selectedNodeId={null}
              onSelectNode={(node) => setSelectedNode(node)}
              direction={direction}
              onToggleDirection={() => setDirection((d) => (d === 'TB' ? 'LR' : 'TB'))}
              compact
            />
          </div>
          <div style={{ flex: '0 1 auto', minHeight: 110, maxHeight: 220, borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <SwarmBoardPane goalId={goal?.goalId} exchanges={exchanges} onPosted={() => { void orchestration.refresh() }} />
          </div>
          <TimeTravelScrubber
            timeline={snap.data?.timeline ?? snap.journalEvents}
            headSeq={snap.headSeq}
            mode={snap.mode}
            replaySeq={snap.replaySeq}
            onSelectSeq={(seq) => { void orchestration.setReplaySeq(seq) }}
            onResumeLive={() => { void orchestration.resumeLive() }}
          />
        </div>
      ) : subTab === 'swarm' ? (
        <SwarmBoardPane goalId={goal?.goalId} exchanges={exchanges} onPosted={() => { void orchestration.refresh() }} />
      ) : (
        <WorktreesPane goal={goal} commands={commands} onCommand={runCommand} busy={busy} />
      )}
    </div>
  )
}
