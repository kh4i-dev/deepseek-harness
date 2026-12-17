/** Graph tab (spec §3.4) — two-level orchestration graph from the bridge
 *  `graphV2` projection (goals → routers → executors; drill into a worker for
 *  its tasks), rendered with React Flow: zoom controls, drag-the-background
 *  panning, and Enter/Space node opening. The UI never computes lifecycle —
 *  node/edge/status all come from the journal fold. */
import * as React from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { bridge, usePoll, type GraphV2Node, type OrchestrationResponse } from '../api'
import type { ShellState } from '../App'

interface AxioNodeData extends Record<string, unknown> {
  label: string
  nodeId: string
  kind: string
  status?: string
  activate: (id: string) => void
}

type AxioFlowNode = Node<AxioNodeData, 'axioNode'>

const STATUS_CLASS: Record<string, string> = {
  done: 'done',
  verified: 'done',
  running: 'running',
  failed: 'failed',
  blocked: 'failed',
  cancelled: 'failed',
  paused: 'paused',
}

function StatusNode({ data }: NodeProps<AxioFlowNode>): React.JSX.Element {
  return (
    <div
      className={`rf-node${data.status !== undefined ? ` ${STATUS_CLASS[data.status] ?? ''}` : ''}`}
      tabIndex={0}
      role="button"
      aria-label={`${data.kind} ${data.label}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          data.activate(data.nodeId)
        }
      }}
      onClick={() => data.activate(data.nodeId)}
    >
      <Handle type="target" position={Position.Left} className="rf-handle" />
      <span className="rf-node-kind">{data.kind}{data.status !== undefined ? ` · ${data.status}` : ''}</span>
      <span className="rf-node-label">{data.label}</span>
      <Handle type="source" position={Position.Right} className="rf-handle" />
    </div>
  )
}

const nodeTypes = { axioNode: StatusNode }

const COLUMN_OF: Record<string, number> = { goal: 0, router: 1, executor: 2, verify: 3, review: 4, verdict: 5 }
const NODE_W = 190
const NODE_H = 52
const COL_GAP = 90
const ROW_GAP = 20

interface LaidNode extends GraphV2Node {
  x: number
  y: number
}

interface Props {
  shell: ShellState
}

export function GraphTab({ shell }: Props): React.JSX.Element {
  const orch = usePoll<OrchestrationResponse>(() => bridge.orchestration(), 4_000)
  const [drill, setDrill] = React.useState<string | null>(null)

  const graph = orch.data?.graphV2
  const nodes = graph?.nodes ?? []
  const edges = graph?.edges ?? []

  const laid = React.useMemo<LaidNode[]>(() => {
    const byColumn = new Map<number, GraphV2Node[]>()
    for (const n of nodes) {
      const column = COLUMN_OF[n.kind ?? ''] ?? 9
      const list = byColumn.get(column) ?? []
      list.push(n)
      byColumn.set(column, list)
    }
    const result: LaidNode[] = []
    for (const [column, list] of [...byColumn.entries()].sort((a, b) => a[0] - b[0])) {
      list.forEach((n, i) => {
        result.push({ ...n, x: column * (NODE_W + COL_GAP), y: i * (NODE_H + ROW_GAP) })
      })
    }
    if (drill !== null) {
      const executor = nodes.find(n => n.id === drill)
      const taskIds = executor?.taskIds ?? []
      const baseX = 6 * (NODE_W + COL_GAP)
      taskIds.forEach((taskId, i) => {
        result.push({
          id: `task:${taskId}`,
          kind: 'task',
          label: taskId,
          status: String(graph?.tasks?.[taskId]?.status ?? 'UNKNOWN'),
          goalId: executor?.goalId,
          x: baseX,
          y: i * (NODE_H + ROW_GAP),
        })
      })
    }
    return result
  }, [nodes, drill, graph])

  const activate = React.useCallback((id: string) => {
    const node = nodes.find(n => n.id === id) ?? laid.find(n => n.id === id)
    if (node === undefined) return
    if (node.kind === 'executor') {
      setDrill(prev => (prev === node.id ? null : node.id))
      return
    }
    if (node.kind === 'task') {
      const taskId = node.id.startsWith('task:') ? node.id.slice('task:'.length) : node.id
      shell.setSelection({ kind: 'task', id: taskId })
      return
    }
    if (node.kind === 'goal' && node.goalId !== undefined) shell.setSelection({ kind: 'goal', id: node.goalId })
  }, [nodes, laid, shell])

  const rfNodes = React.useMemo<AxioFlowNode[]>(() => laid.map(n => ({
    id: n.id,
    type: 'axioNode' as const,
    position: { x: n.x, y: n.y },
    data: { label: n.label ?? n.id, nodeId: n.id, kind: n.kind ?? 'node', status: n.status, activate },
  })), [laid, activate])

  const rfEdges = React.useMemo<Edge[]>(() => {
    const visible = new Set(laid.map(n => n.id))
    const result: Edge[] = []
    for (const e of edges) {
      if (!visible.has(e.from) || !visible.has(e.to)) continue
      result.push({ id: e.id, source: e.from, target: e.to })
    }
    if (drill !== null) {
      const executor = nodes.find(n => n.id === drill)
      for (const taskId of executor?.taskIds ?? []) {
        result.push({ id: `ui-drill:${taskId}`, source: drill, target: `task:${taskId}`, animated: true })
      }
    }
    return result
  }, [edges, laid, drill, nodes])

  if (nodes.length === 0 && orch.error === null) {
    return (
      <div className="card">
        <h3>Graph</h3>
        <p className="muted">Chưa có node nào — graph dựng từ sự kiện thật (goal accepted / route decided / task dispatched).</p>
        <button className="primary" onClick={() => shell.navigate('orchestrate')}>Đến Work (Orchestrate)</button>
      </div>
    )
  }

  return (
    <div className="card" style={{ margin: 0, padding: 0, overflow: 'hidden' }}>
      <div className="row" style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)' }}>
        <span className="muted">
          {nodes.length} nodes · {edges.length} edges
          {drill !== null ? ` · drill: ${drill} (Enter/Space mở node)` : ''}
        </span>
        <span className="spacer" style={{ flex: 1 }} />
        {drill !== null && <button onClick={() => setDrill(null)}>Đóng mức 2</button>}
      </div>
      <div style={{ height: '62vh' }}>
        <ReactFlowProvider>
          <GraphFlow
            rfNodes={rfNodes}
            rfEdges={rfEdges}
            focusKey={`${drill ?? ''}:${nodes.length}`}
          />
        </ReactFlowProvider>
      </div>
    </div>
  )
}

function GraphFlow({ rfNodes, rfEdges, focusKey }: {
  rfNodes: AxioFlowNode[]
  rfEdges: Edge[]
  focusKey: string
}): React.JSX.Element {
  const { fitView } = useReactFlow()
  React.useEffect(() => {
    void fitView({ padding: 0.2, duration: 200 })
  }, [focusKey, fitView])
  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      fitView
      onInit={(instance) => { void instance.fitView({ padding: 0.2 }) }}
      proOptions={{ hideAttribution: true }}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  )
}
