import React, { useEffect, useState } from 'react'
import * as ReactDOM from 'react-dom'
import { ensureAxioStyles } from '../styles.ts'
import { requestRightSubTab } from '../state/session-mode-store.ts'
import { DiffBoxIcon, GlobeIcon, RepoIcon, SwarmBubbleIcon, TerminalBoxIcon } from './Icons.tsx'

interface WedgeItem {
  readonly id: string
  readonly label: string
  readonly icon: React.ReactNode
  readonly onSelect: () => void
}

const RADIUS_OUTER = 98
const RADIUS_INNER = 39
const CENTER = 110
const VIEW_SIZE = 220

function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function wedgePath(idx: number, total: number, rInner: number, rOuter: number): string {
  const span = 360 / total
  const startDeg = idx * span - span / 2 + 1.2
  const endDeg = idx * span + span / 2 - 1.2
  const p1 = polar(CENTER, CENTER, rOuter, startDeg)
  const p2 = polar(CENTER, CENTER, rOuter, endDeg)
  const p3 = polar(CENTER, CENTER, rInner, endDeg)
  const p4 = polar(CENTER, CENTER, rInner, startDeg)
  const large = span > 180 ? 1 : 0
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${large} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ')
}

function outerRimArcPath(idx: number, total: number, r: number): string {
  const span = 360 / total
  const startDeg = idx * span - span / 2 + 2
  const endDeg = idx * span + span / 2 - 2
  const p1 = polar(CENTER, CENTER, r, startDeg)
  const p2 = polar(CENTER, CENTER, r, endDeg)
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
}

function shouldSuppressRadialMenu(target: EventTarget | null, shiftKey: boolean): boolean {
  if (shiftKey) return false
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('input, textarea, select, [contenteditable="true"], .ax-popover, .ax-flow-node')) return true
  const sel = typeof window !== 'undefined' ? window.getSelection?.()?.toString() : ''
  return Boolean(sel && sel.trim().length > 0)
}

/**
 * Circular 5-wedge Quick-Action Radial Menu (`shell.overlay`):
 * Opens at cursor on right-click outside editable inputs (or Shift+Right-Click anywhere),
 * giving 1-click access to Workspace Files, Live Graph, Worktree Diff, Terminal, and AXIOREN Studio.
 */
export function RadialQuickMenu({
  openRightTab,
  openGraphTab,
  toggleStudioPanel,
}: {
  openRightTab?: (tabId: string) => void
  openGraphTab?: (sid?: string) => void
  toggleStudioPanel?: () => void
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [hoveredIdx, setHoveredIdx] = useState<number>(0)

  useEffect(() => {
    ensureAxioStyles()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onContextMenu = (e: MouseEvent) => {
      if (shouldSuppressRadialMenu(e.target, e.shiftKey)) return
      e.preventDefault()
      const pad = 128
      const vw = window.innerWidth || 1280
      const vh = window.innerHeight || 800
      const x = Math.max(pad, Math.min(vw - pad, e.clientX))
      const y = Math.max(pad, Math.min(vh - pad, e.clientY))
      setHoveredIdx(0)
      setPos({ x, y })
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPos(null)
    }
    window.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (!pos || typeof document === 'undefined' || !document.body) return null

  const items: WedgeItem[] = [
    {
      id: 'files',
      label: 'Open workspace files',
      icon: <RepoIcon size={18} />,
      onSelect: () => { openRightTab?.('files') },
    },
    {
      id: 'graph',
      label: 'Open Topology Graph',
      icon: <GlobeIcon size={18} />,
      onSelect: () => {
        requestRightSubTab('graph')
        openGraphTab?.()
      },
    },
    {
      id: 'diff',
      label: 'Open Worktrees & Diff',
      icon: <DiffBoxIcon size={18} />,
      onSelect: () => {
        requestRightSubTab('worktrees')
        openGraphTab?.()
      },
    },
    {
      id: 'terminal',
      label: 'Open terminal',
      icon: <TerminalBoxIcon size={18} />,
      onSelect: () => { openRightTab?.('terminal') },
    },
    {
      id: 'studio',
      label: 'Open Swarm Board',
      icon: <SwarmBubbleIcon size={18} />,
      onSelect: () => { toggleStudioPanel?.() },
    },
  ]

  const activeItem = items[hoveredIdx] ?? items[0]

  return ReactDOM.createPortal(
    <div
      className="ax-radial-backdrop"
      data-axio-radial-menu="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setPos(null)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        setPos(null)
      }}
    >
      <div
        className="ax-radial-ring"
        style={{ left: pos.x - CENTER, top: pos.y - CENTER }}
      >
        <svg width={VIEW_SIZE} height={VIEW_SIZE} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`} className="ax-radial-svg">
          <circle cx={CENTER} cy={CENTER} r={106} className="ax-radial-outer-bg" />
          {items.map((item, idx) => {
            const active = idx === hoveredIdx
            const iconPt = polar(CENTER, CENTER, (RADIUS_INNER + RADIUS_OUTER) / 2, idx * (360 / items.length))
            return (
              <g
                key={item.id}
                data-axio-radial-wedge={item.id}
                data-active={active ? 'true' : undefined}
                className="ax-radial-wedge"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => {
                  setPos(null)
                  item.onSelect()
                }}
              >
                <path d={wedgePath(idx, items.length, RADIUS_INNER, RADIUS_OUTER)} className="ax-radial-slice" />
                {active ? <path d={outerRimArcPath(idx, items.length, 102)} className="ax-radial-rim" /> : null}
                <foreignObject x={iconPt.x - 12} y={iconPt.y - 12} width={24} height={24} style={{ pointerEvents: 'none' }}>
                  <div className="ax-radial-icon">{item.icon}</div>
                </foreignObject>
              </g>
            )
          })}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={33}
            className="ax-radial-hub"
            onClick={() => setPos(null)}
          />
          <circle cx={CENTER} cy={CENTER} r={3} className="ax-radial-hub-dot" style={{ pointerEvents: 'none' }} />
        </svg>
        <div className="ax-radial-label" data-axio-radial-label="true">
          {activeItem.label}
        </div>
      </div>
    </div>,
    document.body,
  )
}
