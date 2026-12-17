/** Graph tab (spec §3.4) — two-level orchestration graph from the bridge
 *  `graphV2` projection (goals → routers → executors; drill into a worker for
 *  its tasks). v1 renders dependency-free SVG with zoom controls, drag panning,
 *  and Enter/Space node opening; React Flow adoption is a separate dependency
 *  decision (repo rule: no unapproved installs). The UI never computes
 *  lifecycle — node/edge/status all come from the journal fold. */
import * as React from 'react'
import { bridge, usePoll, type GraphV2Node, type OrchestrationResponse } from '../api'
import type { ShellState } from '../App'

interface Props {
  shell: ShellState
}

const COLUMN_OF: Record<string, number> = { goal: 0, router: 1, executor: 2 }
const NODE_W = 176
const NODE_H = 46
const COL_GAP = 80
const ROW_GAP = 16

const STATUS_FILL: Record<string, string> = {
  done: 'var(--ok)',
  verified: 'var(--ok)',
  running: 'var(--accent)',
  failed: 'var(--danger)',
  blocked: 'var(--danger)',
  cancelled: 'var(--danger)',
  paused: 'var(--warn)',
}

interface LaidNode extends GraphV2Node {
  x: number
  y: number
  column: number
}

export function GraphTab({ shell }: Props): React.JSX.Element {
  const orch = usePoll<OrchestrationResponse>(() => bridge.orchestration(), 4_000)
  const [drill, setDrill] = React.useState<string | null>(null)
  const [view, setView] = React.useState({ scale: 1, tx: 24, ty: 24 })
  const dragRef = React.useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const svgRef = React.useRef<SVGSVGElement | null>(null)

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
        result.push({ ...n, column, x: column * (NODE_W + COL_GAP), y: i * (NODE_H + ROW_GAP) })
      })
    }
    // Level 2: tasks of the drilled executor, one column right of it.
    if (drill !== null) {
      const executor = nodes.find(n => n.id === drill)
      const taskIds = executor?.taskIds ?? []
      const baseX = 3 * (NODE_W + COL_GAP)
      taskIds.forEach((taskId, i) => {
        result.push({
          id: `task:${taskId}`,
          kind: 'task',
          label: taskId,
          status: String(graph?.tasks?.[taskId]?.status ?? 'UNKNOWN'),
          goalId: executor?.goalId,
          x: baseX,
          y: i * (NODE_H + ROW_GAP),
          column: 3,
        })
      })
    }
    return result
  }, [nodes, drill, graph])

  const positionById = React.useMemo(() => {
    const map = new Map<string, LaidNode>()
    for (const n of laid) map.set(n.id, n)
    return map
  }, [laid])

  const activate = (n: LaidNode) => {
    if (n.kind === 'executor') {
      setDrill(drill === n.id ? null : n.id)
      return
    }
    if (n.kind === 'task') {
      const taskId = n.id.startsWith('task:') ? n.id.slice('task:'.length) : n.id
      shell.setSelection({ kind: 'task', id: taskId })
      return
    }
    if (n.kind === 'goal' && n.goalId !== undefined) shell.setSelection({ kind: 'goal', id: n.goalId })
  }

  const zoomBy = (factor: number) => {
    setView((v) => {
      const scale = Math.min(2.5, Math.max(0.4, v.scale * factor))
      const applied = scale / v.scale
      // Keep the viewport centre fixed while scaling.
      const cx = 400
      const cy = 300
      return { scale, tx: cx - (cx - v.tx) * applied, ty: cy - (cy - v.ty) * applied }
    })
  }

  const fit = () => {
    if (laid.length === 0) { setView({ scale: 1, tx: 24, ty: 24 }); return }
    const maxX = Math.max(...laid.map(n => n.x)) + NODE_W
    const maxY = Math.max(...laid.map(n => n.y)) + NODE_H
    const scale = Math.min(1.6, Math.max(0.4, Math.min(760 / maxX, 560 / maxY)))
    setView({ scale, tx: 24, ty: 24 })
  }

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
        <span className="muted">{nodes.length} nodes · {edges.length} edges{drill !== null ? ` · drill: ${drill}` : ''}</span>
        <span className="spacer" style={{ flex: 1 }} />
        <button onClick={() => zoomBy(1.2)} aria-label="Phóng to">+</button>
        <button onClick={() => zoomBy(1 / 1.2)} aria-label="Thu nhỏ">−</button>
        <button onClick={fit}>Fit</button>
        {drill !== null && <button onClick={() => setDrill(null)}>Đóng mức 2</button>}
      </div>
      <svg
        ref={svgRef}
        role="img"
        aria-label="Orchestration graph"
        style={{ width: '100%', height: '62vh', display: 'block', cursor: dragRef.current !== null ? 'grabbing' : 'grab', touchAction: 'none' }}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current
          if (drag === null) return
          setView(v => ({ ...v, tx: drag.tx + (e.clientX - drag.x), ty: drag.ty + (e.clientY - drag.y) }))
        }}
        onPointerUp={() => { dragRef.current = null }}
        onPointerLeave={() => { dragRef.current = null }}
      >
        <g transform={`translate(${view.tx},${view.ty}) scale(${view.scale})`}>
          {edges.map((edge) => {
            const from = positionById.get(edge.from)
            const to = positionById.get(edge.to)
            if (from === undefined || to === undefined) return null
            const x1 = from.x + NODE_W
            const y1 = from.y + NODE_H / 2
            const x2 = to.x
            const y2 = to.y + NODE_H / 2
            const midX = (x1 + x2) / 2
            return (
              <path
                key={edge.id}
                d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth={1.4}
              />
            )
          })}
          {laid.map(n => (
            <g
              key={n.id}
              tabIndex={0}
              role="button"
              aria-label={`${n.kind ?? 'node'} ${n.label ?? n.id}`}
              style={{ cursor: 'pointer', outline: 'none' }}
              transform={`translate(${n.x},${n.y})`}
              onClick={() => activate(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(n) }
              }}
              onFocus={(e) => { e.currentTarget.querySelectorAll('rect')[0]?.setAttribute('stroke', 'var(--accent)') }}
              onBlur={(e) => { e.currentTarget.querySelectorAll('rect')[0]?.setAttribute('stroke', 'var(--border-strong)') }}
            >
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={8}
                fill="var(--panel-2)"
                stroke="var(--border-strong)"
                strokeWidth={1.2}
              />
              <rect width={4} height={NODE_H} rx={2} fill={STATUS_FILL[n.status ?? ''] ?? 'var(--text-muted)'} />
              <text x={12} y={18} fill="var(--text-muted)" fontSize={10}>
                {n.kind ?? 'node'}
                {n.status !== undefined ? ` · ${n.status}` : ''}
              </text>
              <text x={12} y={34} fill="var(--text)" fontSize={11}>
                {(n.label ?? n.id).slice(0, 26)}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}
