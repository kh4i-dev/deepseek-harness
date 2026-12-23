import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as ReactDOM from 'react-dom'
import { AXIO_CONSTANTS, DOT_KIND, STATUS_LABEL, STATUS_TONE, VERDICT_LABEL, VERDICT_TONE } from '../styles.ts'
import { dismissToast, sessionModeStore } from '../state/session-mode-store.ts'
import { useStoreValue } from '../state/swarm-store.ts'

export function AxButton({
  label,
  icon,
  onClick,
  variant = 'outline',
  size,
  disabled,
  title,
  type = 'button',
  active,
  attributes,
}: {
  label: string
  icon?: React.ReactNode
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  variant?: 'outline' | 'primary' | 'ghost'
  size?: 'sm'
  disabled?: boolean
  title?: string
  type?: 'button' | 'submit'
  active?: boolean
  attributes?: Record<string, string | undefined>
}) {
  const cls = ['ax-btn', variant !== 'outline' ? `ax-btn-${variant}` : null, size === 'sm' ? 'ax-btn-sm' : null]
    .filter(Boolean)
    .join(' ')
  return (
    <button
      type={type}
      className={cls}
      disabled={disabled}
      title={title}
      onClick={onClick}
      data-active={active ? 'true' : undefined}
      {...(attributes ?? {})}
    >
      {icon ?? null}
      <span>{label}</span>
    </button>
  )
}

export function StatusChip({ status }: { status?: string | null }) {
  const known = status != null && status !== AXIO_CONSTANTS.UNKNOWN
  const tone = (status && STATUS_TONE[status]) ?? 'muted'
  const dot = (status && DOT_KIND[status]) ?? 'idle'
  return (
    <span className="ax-chip" data-tone={tone}>
      <span className="ax-dot" data-kind={dot} aria-hidden="true" />
      {known ? (STATUS_LABEL[status] ?? status) : 'Pending'}
    </span>
  )
}

export function VerdictChip({ verdict }: { verdict?: string | null }) {
  if (!verdict) return null
  return <span className="ax-chip" data-tone={VERDICT_TONE[verdict] ?? 'muted'}>{VERDICT_LABEL[verdict] ?? verdict}</span>
}

export function KeyVal({ rows }: { rows: ({ key: string; value: React.ReactNode; tone?: string } | null | false | undefined)[] }) {
  const visible = rows.filter((r): r is { key: string; value: React.ReactNode; tone?: string } => Boolean(r))
  return (
    <dl className="ax-kv">
      {visible.map((r) => (
        <div key={r.key} className="ax-kv-row">
          <dt>{r.key}</dt>
          <dd data-tone={r.tone}>{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EmptyState({ what, hint, action }: { what: string; hint: string; action?: React.ReactNode }) {
  return (
    <div className="ax-empty" data-axio-empty="true">
      <h3>{what}</h3>
      <p>{hint}</p>
      {action ?? null}
    </div>
  )
}

export function UnifiedDiffView({ patch }: { patch?: string | null }) {
  if (typeof patch !== 'string' || !patch.trim()) {
    return <div className="ax-caption" style={{ padding: '6px 0' }}>No worktree diff changes yet.</div>
  }
  const lines = patch.slice(0, 14000).split('\n')
  return (
    <div className="ax-diff-box" data-axio-worktree-patch="true">
      {lines.map((line, i) => {
        const cls = line.startsWith('+') && !line.startsWith('+++')
          ? 'ax-diff-line ax-diff-add'
          : line.startsWith('-') && !line.startsWith('---')
            ? 'ax-diff-line ax-diff-del'
            : (line.startsWith('@@') || line.startsWith('diff --git'))
              ? 'ax-diff-line ax-diff-hunk'
              : 'ax-diff-line'
        return <div key={i} className={cls}>{line || ' '}</div>
      })}
    </div>
  )
}

export function PortalPopover({
  open,
  anchorRef,
  onClose,
  prefer = 'bottom-start',
  width = 340,
  children,
}: {
  open: boolean
  anchorRef: React.RefObject<HTMLElement | null>
  onClose: () => void
  prefer?: 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'
  width?: number
  children: React.ReactNode
}) {
  const popRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState({ left: 12, top: 12, visible: false })

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined
    const place = () => {
      const el = anchorRef?.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      // Measure the real popover height (the model picker can be 442px, above the old 420px guess).
      const measuredH = popRef.current?.offsetHeight || 340
      const estH = Math.min(Math.max(measuredH, 120), Math.max(120, vh - 20))
      const estW = Math.min(width, vw - 24)
      const openUp = prefer.startsWith('top')
        ? (rect.top - estH - 8 > 8 || rect.bottom + estH > vh - 12)
        : (rect.bottom + estH > vh - 12 && rect.top - estH > 8)
      const top = openUp ? Math.max(10, rect.top - estH - 6) : Math.min(vh - estH - 10, rect.bottom + 6)
      const rawLeft = prefer.endsWith('end') ? rect.right - estW : rect.left
      const left = Math.max(10, Math.min(vw - estW - 10, rawLeft))
      setPos({ left, top, visible: true })
    }
    place()
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (target && anchorRef?.current?.contains(target)) return
      if (target && popRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, anchorRef, onClose, prefer, width])

  if (!open) return null
  const content = (
    <div
      ref={popRef}
      className="ax-popover"
      role="dialog"
      style={{ left: pos.left, top: pos.top, width, visibility: pos.visible ? 'visible' : 'hidden' }}
    >
      {children}
    </div>
  )
  if (typeof ReactDOM?.createPortal === 'function' && typeof document !== 'undefined') {
    return ReactDOM.createPortal(content, document.body)
  }
  return content
}

export function TimeTravelScrubber({
  timeline,
  headSeq,
  mode,
  replaySeq,
  onSelectSeq,
  onResumeLive,
}: {
  timeline?: readonly { seq: number }[]
  headSeq?: number | null
  mode?: 'live' | 'replay'
  replaySeq?: number | null
  onSelectSeq?: (seq: number) => void
  onResumeLive?: () => void
}) {
  const seqs = useMemo(() => (timeline ?? []).map((e) => Number(e.seq)).filter((n) => Number.isFinite(n)), [timeline])
  const minSeq = seqs.length > 0 ? seqs[0] : 0
  const maxSeq = Math.max(minSeq, Number(headSeq ?? seqs.at(-1) ?? 0))
  const current = mode === 'replay' && replaySeq != null ? Math.min(maxSeq, Math.max(minSeq, Number(replaySeq))) : maxSeq

  return (
    <div className="ax-scrubber" data-axio-scrubber="true">
      <button
        type="button"
        className="ax-btn ax-btn-sm ax-btn-ghost"
        title={mode === 'replay' ? 'Resume live stream' : 'Pause at latest event'}
        onClick={() => {
          if (mode === 'replay') onResumeLive?.()
          else if (maxSeq > 0) onSelectSeq?.(maxSeq)
        }}
      >
        {mode === 'replay' ? '▶' : '❚❚'}
      </button>
      <input
        type="range"
        min={minSeq}
        max={Math.max(minSeq, maxSeq)}
        value={current}
        disabled={maxSeq <= minSeq}
        aria-label="Event sequence time-travel scrubber"
        onChange={(e) => {
          const val = Number(e.target.value)
          if (val >= maxSeq) onResumeLive?.()
          else onSelectSeq?.(val)
        }}
      />
      {mode === 'replay' ? (
        <button
          type="button"
          className="ax-pill-btn"
          data-active="true"
          onClick={() => onResumeLive?.()}
          title="Click to resume live stream"
        >
          {`REPLAY #${current} · Live ↻`}
        </button>
      ) : (
        <span className="ax-pill" data-tone="accent">
          <span className="ax-dot" data-kind="ongoing" />
          {`LIVE · #${maxSeq}`}
        </span>
      )}
    </div>
  )
}

export function ToastBanner() {
  const toast = useStoreValue(sessionModeStore, (s) => s.toast)
  if (!toast) return null
  return (
    <div className="ax-toast" role="status" data-axio-toast="true" data-tone={toast.tone}>
      <span className="ax-dot" data-kind={toast.tone === 'ok' ? 'done' : toast.tone === 'bad' ? 'error' : 'ongoing'} />
      <span>{toast.text}</span>
      <button type="button" className="ax-btn ax-btn-sm ax-btn-ghost" onClick={dismissToast} aria-label="Dismiss notification">
        ✕
      </button>
    </div>
  )
}
