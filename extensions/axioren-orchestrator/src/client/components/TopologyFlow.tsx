import React, { useEffect, useMemo, useRef } from 'react'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import dagre from '@dagrejs/dagre'
import type { BridgeGoal, ExecutorInfo, GraphInspectorTarget, ModelsCatalog, ProjectEntry, SwarmExchange } from '../types.ts'
import { AXIO_CONSTANTS, DOT_KIND, STATUS_LABEL, STATUS_TONE, VERDICT_LABEL, VERDICT_TONE, displayStatus } from '../styles.ts'
import { resolveTaskModelOrExecutor, shortModelName } from '../state/swarm-store.ts'
import { AxButton, EmptyState } from './Primitives.tsx'
import { LeaderIcon, OrchestrateIcon, RepoIcon, VerifyGateIcon } from './Icons.tsx'

export interface ComputedFlowGraph {
  readonly isRepoLive: boolean
  readonly nodes: Node<GraphInspectorTarget & { direction: 'TB' | 'LR'; showDiff?: boolean }>[]
  readonly edges: Edge[]
}

const NODE_WIDTH = 232
const NODE_HEIGHT = 96
// React Flow 13 reads a bare number as pixels, so a ratio has to be written as a percentage.
const FIT_VIEW_OPTIONS = { padding: '6%', maxZoom: 1 } as const
const DEFAULT_EDGE_OPTIONS = {
  markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
} as const

function layoutWithDagre(
  rawNodes: Node<GraphInspectorTarget & { direction: 'TB' | 'LR'; showDiff?: boolean }>[],
  rawEdges: Edge[],
  direction: 'TB' | 'LR',
): { nodes: typeof rawNodes; edges: Edge[] } {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: direction, nodesep: 34, ranksep: 58, marginx: 24, marginy: 24 })

  for (const n of rawNodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
  for (const e of rawEdges) {
    if (e.data?.layer === 'swarm') continue
    g.setEdge(e.source, e.target)
  }

  dagre.layout(g)

  const positioned = rawNodes.map((n) => {
    const pos = g.node(n.id) ?? { x: 0, y: 0 }
    return {
      ...n,
      position: { x: Math.round(pos.x - NODE_WIDTH / 2), y: Math.round(pos.y - NODE_HEIGHT / 2) },
    }
  })
  return { nodes: positioned, edges: rawEdges }
}

export function buildLiveRepoFlowGraph({
  project,
  catalog,
  executors,
  direction,
}: {
  project: ProjectEntry | null
  catalog: ModelsCatalog
  executors: readonly ExecutorInfo[]
  direction: 'TB' | 'LR'
}): ComputedFlowGraph {
  if (!project) return { isRepoLive: true, nodes: [], edges: [] }
  const rootId = `repo:${project.path}`
  const nodes: Node<GraphInspectorTarget & { direction: 'TB' | 'LR'; showDiff?: boolean }>[] = []
  const edges: Edge[] = []

  const title = project.title ?? project.name ?? (project.path.split(/[/\\]/).filter(Boolean).pop() || 'Workspace')
  nodes.push({
    id: rootId,
    type: 'repoLive',
    position: { x: 0, y: 0 },
    data: {
      id: rootId,
      kind: 'repo',
      title,
      subtitle: project.isGit ? `git: ${project.branch ?? 'detached'}` : 'shared workspace',
      status: 'ready',
      tone: 'accent',
      meta: project.path,
      project,
      direction,
    },
  })

  const activeProviders = (catalog.groups ?? []).slice(0, 4)
  const readyByoa = (catalog.byoaAgents ?? []).filter((a) => a.available)
  const readyExecutors = executors.filter((e) => !e.disabled && e.availability?.state === 'HEALTHY')

  for (const group of activeProviders) {
    const nid = `provider:${group.id}`
    nodes.push({
      id: nid,
      type: 'repoLive',
      position: { x: 0, y: 0 },
      data: {
        id: nid,
        kind: 'repo',
        title: group.name ?? group.id,
        subtitle: `${group.models?.length ?? 0} model${(group.models?.length ?? 0) === 1 ? '' : 's'} ready`,
        status: 'ready',
        tone: 'ok',
        meta: group.models?.[0]?.id ?? null,
        project,
        direction,
      },
    })
    edges.push({
      id: `${rootId}->${nid}`,
      source: rootId,
      target: nid,
      style: { stroke: AXIO_CONSTANTS.BORDER, strokeWidth: 1.5 },
    })
  }

  for (const agent of readyByoa) {
    const nid = `byoa:${agent.id}`
    nodes.push({
      id: nid,
      type: 'repoLive',
      position: { x: 0, y: 0 },
      data: {
        id: nid,
        kind: 'repo',
        title: agent.displayName ?? agent.id,
        subtitle: 'BYOA CLI ready',
        status: 'ready',
        tone: 'ok',
        meta: agent.detail ?? agent.id,
        project,
        direction,
      },
    })
    edges.push({
      id: `${rootId}->${nid}`,
      source: rootId,
      target: nid,
      style: { stroke: AXIO_CONSTANTS.BORDER, strokeWidth: 1.5 },
    })
  }

  if (activeProviders.length === 0 && readyByoa.length === 0) {
    for (const ex of readyExecutors.slice(0, 3)) {
      const nid = `exec:${ex.id}`
      nodes.push({
        id: nid,
        type: 'repoLive',
        position: { x: 0, y: 0 },
        data: {
          id: nid,
          kind: 'repo',
          title: ex.title ?? ex.id,
          subtitle: ex.availability?.state ?? 'HEALTHY',
          status: 'ready',
          tone: 'ok',
          meta: ex.availability?.detail ?? null,
          project,
          direction,
        },
      })
      edges.push({
        id: `${rootId}->${nid}`,
        source: rootId,
        target: nid,
        style: { stroke: AXIO_CONSTANTS.BORDER, strokeWidth: 1.5 },
      })
    }
  }

  const laidOut = layoutWithDagre(nodes, edges, direction)
  return { isRepoLive: true, ...laidOut }
}

export function buildMissionFlowGraph({
  goal,
  exchanges,
  direction,
  layers,
}: {
  goal: BridgeGoal
  exchanges: readonly SwarmExchange[]
  direction: 'TB' | 'LR'
  layers: { dag: boolean; swarm: boolean; diff: boolean }
}): ComputedFlowGraph {
  const tasks = Array.isArray(goal.tasks) ? goal.tasks : []
  const byId = new Map(tasks.map((t) => [t.taskId, t]))

  const leaderId = `leader:${goal.goalId}`
  const gateId = `gate:${goal.goalId}`
  const allDone = tasks.length > 0 && tasks.every((t) => t.status === 'done')
  const anyRunning = tasks.some((t) => t.status === 'running' || t.status === 'verifying')
  const anyBad = tasks.some((t) => t.status === 'failed' || t.status === 'blocked' || t.status === 'merge_conflict')
  const gatePending = tasks.some((t) => ['accepted', 'running', 'verifying', 'recovering', 'interrupted'].includes(t.status))

  const nodes: Node<GraphInspectorTarget & { direction: 'TB' | 'LR'; showDiff?: boolean }>[] = [
    {
      id: leaderId,
      type: 'leader',
      position: { x: 0, y: 0 },
      data: {
        id: leaderId,
        kind: 'leader',
        title: 'Leader · Planner',
        subtitle: goal.plannerModel ? shortModelName(goal.plannerModel) : 'Auto Planner',
        status: anyRunning ? 'running' : (allDone ? 'done' : (anyBad ? 'blocked' : 'accepted')),
        tone: anyRunning ? 'accent' : (allDone ? 'ok' : (anyBad ? 'bad' : 'muted')),
        meta: `${tasks.length} task${tasks.length === 1 ? '' : 's'}`,
        goal,
        direction,
        showDiff: layers.diff,
      },
    },
  ]

  for (const t of tasks) {
    nodes.push({
      id: t.taskId,
      type: 'worker',
      position: { x: 0, y: 0 },
      data: {
        id: t.taskId,
        kind: 'task',
        title: t.name ?? t.title ?? t.taskId,
        subtitle: resolveTaskModelOrExecutor(t),
        status: displayStatus(t) ?? AXIO_CONSTANTS.UNKNOWN,
        tone: STATUS_TONE[displayStatus(t)] ?? 'muted',
        meta: t.workspace?.branch ?? (t.statusReason ?? (t.dispatcher?.turns != null ? `${t.dispatcher.turns} turns` : null)),
        task: t,
        goal,
        direction,
        showDiff: layers.diff,
      },
    })
  }

  const verifiedCount = tasks.filter((t) => t.verify?.passed === true).length
  if (tasks.length > 0) {
    nodes.push({
      id: gateId,
      type: 'verifyGate',
      position: { x: 0, y: 0 },
      data: {
        id: gateId,
        kind: 'gate',
        title: 'Verify & Merge Gate',
        subtitle: gatePending ? `${verifiedCount}/${tasks.length} verified` : (goal.verdict ? (VERDICT_LABEL[goal.verdict] ?? goal.verdict) : `${verifiedCount}/${tasks.length} verified`),
        status: gatePending ? 'verifying' : (goal.verdict === 'verified' ? 'done' : (goal.verdict ? 'failed' : (anyRunning ? 'verifying' : 'accepted'))),
        tone: gatePending ? 'accent' : (goal.verdict ? (VERDICT_TONE[goal.verdict] ?? 'muted') : (allDone ? 'ok' : 'muted')),
        meta: goal.projectDir ? goal.projectDir.split(/[/\\]/).filter(Boolean).pop() : 'workspace',
        goal,
        direction,
        showDiff: layers.diff,
      },
    })
  }

  const edges: Edge[] = []
  const nodeIds = new Set(nodes.map((n) => n.id))
  const hasDependents = new Set<string>()

  if (layers.dag) {
    for (const t of tasks) {
      const deps = (t.dependencies ?? []).filter((d) => byId.has(d))
      if (deps.length === 0) {
        const active = t.status === 'running'
        edges.push({
          id: `${leaderId}->${t.taskId}`,
          source: leaderId,
          target: t.taskId,
          animated: active,
          data: { layer: 'dag' },
          style: { stroke: active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER, strokeWidth: active ? 2 : 1.5 },
        })
      } else {
        for (const dep of deps) {
          hasDependents.add(dep)
          const up = byId.get(dep)
          const blocking = up?.status !== 'done'
          const active = t.status === 'running'
          edges.push({
            id: `${dep}->${t.taskId}`,
            source: dep,
            target: t.taskId,
            animated: active,
            data: { layer: 'dag' },
            style: {
              stroke: blocking ? AXIO_CONSTANTS.WARN : (active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER),
              strokeWidth: active ? 2 : 1.5,
              strokeDasharray: blocking ? '5 4' : undefined,
            },
          })
        }
      }
    }
    if (tasks.length > 0) {
      for (const t of tasks) {
        if (!hasDependents.has(t.taskId)) {
          const active = t.status === 'verifying'
          edges.push({
            id: `${t.taskId}->${gateId}`,
            source: t.taskId,
            target: gateId,
            animated: active,
            data: { layer: 'dag' },
            style: { stroke: active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER, strokeWidth: 1.5 },
          })
        }
      }
    }
  }

  if (layers.swarm) {
    const taskByName = new Map(tasks.map((t) => [t.name ?? '', t.taskId]))
    const seenSwarm = new Set<string>()
    for (const ex of exchanges) {
      if (ex.kind !== 'swarm') continue
      if (ex.goalId && ex.goalId !== goal.goalId) continue
      const fromId = ex.from && nodeIds.has(ex.from) ? ex.from : (ex.from ? taskByName.get(ex.from) : undefined)
      const toId = ex.to && nodeIds.has(ex.to) ? ex.to : (ex.to ? taskByName.get(ex.to) : undefined)
      if (!fromId || !toId || fromId === toId) continue
      const key = `${fromId}=>${toId}`
      if (seenSwarm.has(key)) continue
      seenSwarm.add(key)
      edges.push({
        id: `swarm:${key}`,
        source: fromId,
        target: toId,
        data: { layer: 'swarm' },
        label: ex.topic ?? 'swarm',
        style: { stroke: AXIO_CONSTANTS.ACCENT, strokeWidth: 1.4, strokeDasharray: '2 4' },
      })
    }
  }

  const laidOut = layoutWithDagre(nodes, edges, direction)
  return { isRepoLive: false, ...laidOut }
}

function nodeRoleIcon(kind: GraphInspectorTarget['kind']) {
  if (kind === 'repo') return <RepoIcon size={13} />
  if (kind === 'leader') return <LeaderIcon size={13} />
  if (kind === 'gate') return <VerifyGateIcon size={13} />
  return <OrchestrateIcon size={13} />
}

function CustomCardNode({ data, selected }: NodeProps<Node<GraphInspectorTarget & { direction: 'TB' | 'LR'; showDiff?: boolean }>>) {
  const isTB = data.direction !== 'LR'
  const statusText = STATUS_LABEL[data.status] ?? data.status
  return (
    <div className="ax-flow-node" data-tone={data.tone} data-selected={selected ? 'true' : undefined} data-axio-graph-node={data.id}>
      <Handle type="target" position={isTB ? Position.Top : Position.Left} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500, fontSize: 12, minWidth: 0 }}>
          <span className="ax-node-icon">{nodeRoleIcon(data.kind)}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.title}</span>
        </span>
        <span className="ax-caption" data-tone={data.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, flex: '0 0 auto' }}>
          <span className="ax-dot" data-kind={DOT_KIND[data.status] ?? 'idle'} />
          <span>{statusText}</span>
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span className="ax-pill">{data.subtitle}</span>
        {data.showDiff !== false && data.task?.artifact?.files?.length ? (
          <span className="ax-caption ax-mono" style={{ fontSize: 11 }}>
            {`${data.task.artifact.files.length} file${data.task.artifact.files.length === 1 ? '' : 's'}`}
          </span>
        ) : null}
      </div>
      {data.meta ? (
        <div className="ax-caption ax-mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>
          {data.meta}
        </div>
      ) : null}
      <Handle type="source" position={isTB ? Position.Bottom : Position.Right} />
    </div>
  )
}

const NODE_TYPES = {
  repoLive: CustomCardNode,
  leader: CustomCardNode,
  worker: CustomCardNode,
  verifyGate: CustomCardNode,
}

function FlowViewportSync({ trigger, wrapRef }: { trigger: string; wrapRef: React.RefObject<HTMLDivElement | null> }) {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []
    const scheduleFit = (delay = 25) => {
      const id = setTimeout(() => {
        const el = wrapRef.current
        if (!el || el.clientWidth < 40 || el.clientHeight < 40) return
        try {
          void fitView({ ...FIT_VIEW_OPTIONS, duration: 120 })
        } catch { /* ignore unmount */ }
      }, delay)
      timers.push(id)
    }

    if (nodesInitialized) {
      scheduleFit(25)
      scheduleFit(220)
    } else {
      scheduleFit(60)
    }

    const el = wrapRef.current
    if (!el || typeof ResizeObserver !== 'function') {
      return () => { timers.forEach(clearTimeout) }
    }
    let lastW = Math.round(el.clientWidth)
    let lastH = Math.round(el.clientHeight)
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (!box) return
      const w = Math.round(box.width)
      const h = Math.round(box.height)
      const becameVisible = (lastW < 40 || lastH < 40) && w >= 40 && h >= 40
      if (becameVisible || Math.abs(w - lastW) > 6 || Math.abs(h - lastH) > 6) {
        lastW = w
        lastH = h
        if (w >= 40 && h >= 40) {
          scheduleFit(40)
          scheduleFit(200)
        }
      }
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      timers.forEach(clearTimeout)
    }
  }, [fitView, nodesInitialized, trigger, wrapRef])
  return null
}

export function TopologyFlow({
  goal,
  project,
  catalog,
  executors,
  exchanges,
  selectedNodeId,
  onSelectNode,
  layers = { dag: true, swarm: true, diff: true },
  direction = 'TB',
  viewportKey = '',
  onToggleDirection,
  compact = false,
}: {
  goal: BridgeGoal | null
  project: ProjectEntry | null
  catalog: ModelsCatalog
  executors: readonly ExecutorInfo[]
  exchanges: readonly SwarmExchange[]
  selectedNodeId?: string | null
  onSelectNode?: (target: GraphInspectorTarget) => void
  layers?: { dag: boolean; swarm: boolean; diff: boolean }
  direction?: 'TB' | 'LR'
  viewportKey?: string
  onToggleDirection?: () => void
  compact?: boolean
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const graph = useMemo(() => {
    if (goal) return buildMissionFlowGraph({ goal, exchanges, direction, layers })
    return buildLiveRepoFlowGraph({ project, catalog, executors, direction })
  }, [goal, project, catalog, executors, exchanges, direction, layers])

  const nodesWithSelection = useMemo(
    () => graph.nodes.map((n) => ({ ...n, selected: selectedNodeId === n.id })),
    [graph.nodes, selectedNodeId],
  )

  if (nodesWithSelection.length === 0) {
    return (
      <EmptyState
        what="No workspace graph yet"
        hint="Open a workspace session and enable Orchestrate to visualize your live Leader-Worker DAG."
      />
    )
  }

  // Non-DOM test environment fallback (node:vm without ResizeObserver)
  const canRenderFlow = typeof window !== 'undefined' && typeof (window as { ResizeObserver?: unknown }).ResizeObserver === 'function'
  if (!canRenderFlow) {
    return (
      <div ref={wrapRef} className="ax-flow-wrap" data-axio-topology-canvas={goal?.goalId ?? project?.path ?? 'live'}>
        {nodesWithSelection.map((n) => (
          <div key={n.id} data-axio-graph-node={n.id}>{n.data.title}</div>
        ))}
      </div>
    )
  }

  const syncKey = `${goal?.goalId ?? project?.path ?? 'live'}:${direction}:${nodesWithSelection.length}:${compact ? 'c' : 'f'}:${viewportKey}`

  return (
    <div ref={wrapRef} className="ax-flow-wrap" data-axio-topology-canvas={goal?.goalId ?? project?.path ?? 'live'}>
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodesWithSelection}
          edges={graph.edges}
          nodeTypes={NODE_TYPES}
          defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          onNodeClick={(_ev, node) => { onSelectNode?.(node.data) }}
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          minZoom={0.25}
          maxZoom={1.75}
          proOptions={{ hideAttribution: true }}
        >
          <FlowViewportSync trigger={syncKey} wrapRef={wrapRef} />
          <Background gap={18} size={1} color="var(--dsw-alias-border-l2, rgba(255,255,255,0.08))" />
          <Controls showInteractive={false} />
          {!compact && nodesWithSelection.length > 6 ? <MiniMap pannable zoomable style={{ width: 120, height: 78 }} /> : null}
        </ReactFlow>
      </ReactFlowProvider>
      {onToggleDirection ? (
        <div style={{ position: 'absolute', right: 10, top: 10, zIndex: 5 }}>
          <AxButton label={direction} size="sm" onClick={onToggleDirection} title="Toggle Top-Bottom / Left-Right DAG layout" />
        </div>
      ) : null}
    </div>
  )
}
