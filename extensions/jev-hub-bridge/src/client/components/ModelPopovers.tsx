import React, { Fragment, useRef, useState } from 'react'
import type { ModelsCatalog } from '../types.ts'
import { AXIO_CONSTANTS } from '../styles.ts'
import { shortModelName } from '../state/swarm-store.ts'
import { AxButton, PortalPopover } from './Primitives.tsx'
import { LeaderIcon, PoolIcon } from './Icons.tsx'

export function DynamicLeaderPopover({
  value,
  catalog,
  onChange,
}: {
  value: string | null
  catalog: ModelsCatalog
  onChange: (modelId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const anchorRef = useRef<HTMLButtonElement | null>(null)

  const groups = catalog.groups ?? []
  const byoaAgents = catalog.byoaAgents ?? []
  const isByoa = typeof value === 'string' && value.startsWith('byoa:')
  const label = value
    ? (isByoa ? `CLI: ${value.slice(5)}` : shortModelName(value))
    : 'Leader'

  const q = query.trim().toLowerCase()
  const filteredGroups = groups
    .map((g) => ({
      ...g,
      models: (g.models ?? []).filter((m) =>
        !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (g.name ?? g.id).toLowerCase().includes(q)),
    }))
    .filter((g) => g.models.length > 0)

  const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q))

  return (
    <div style={{ display: 'inline-flex' }}>
      <button
        ref={anchorRef}
        type="button"
        className="ax-pill-btn"
        data-active={open ? 'true' : undefined}
        data-axio-leader-trigger="true"
        onClick={() => setOpen((v) => !v)}
        title="Choose Orchestrator Leader / Planner model"
      >
        <LeaderIcon size={12} />
        <span>{`Leader: ${label} ▾`}</span>
      </button>
      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="top-start" width={350}>
        <div className="ax-popover-search">
          <input
            type="text"
            placeholder="Search configured models or enter custom ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim()) {
                e.preventDefault()
                onChange(query.trim())
                setQuery('')
                setOpen(false)
              }
            }}
          />
        </div>
        <div className="ax-popover-body">
          {query.trim() ? (
            <button
              type="button"
              className="ax-pop-item"
              onClick={() => { onChange(query.trim()); setQuery(''); setOpen(false) }}
            >
              <span>{`Use model ID "${query.trim()}"`}</span>
              <span className="ax-pill">Custom</span>
            </button>
          ) : null}
          {filteredGroups.length === 0 && filteredByoa.length === 0 ? (
            <div className="ax-caption" style={{ padding: '12px 10px' }}>
              {catalog.loaded
                ? 'No provider models advertised yet. Configure a provider in Settings → Models or enter a custom model ID.'
                : 'Loading models from DSH host…'}
            </div>
          ) : null}
          {filteredGroups.map((g) => (
            <Fragment key={g.id}>
              <div className="ax-popover-sec">{g.name ?? g.id}</div>
              {g.models.map((m) => (
                <button
                  type="button"
                  key={`${g.id}:${m.id}`}
                  className="ax-pop-item"
                  aria-selected={value === m.id ? 'true' : 'false'}
                  onClick={() => { onChange(m.id); setOpen(false) }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div>{`${value === m.id ? '✓ ' : ''}${m.name ?? m.id}`}</div>
                    <div className="ax-pop-sub">{m.description ?? m.id}</div>
                  </div>
                  {m.badge ? <span className="ax-pill">{m.badge}</span> : null}
                </button>
              ))}
            </Fragment>
          ))}
          {filteredByoa.length > 0 ? (
            <Fragment key="byoa">
              <div className="ax-popover-sec">BYOA CLI Agents</div>
              {filteredByoa.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  className="ax-pop-item"
                  disabled={!a.available}
                  aria-selected={value === `byoa:${a.id}` ? 'true' : 'false'}
                  title={!a.available ? `${a.displayName} CLI is not installed on PATH` : undefined}
                  style={!a.available ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                  onClick={() => { if (!a.available) return; onChange(`byoa:${a.id}`); setOpen(false) }}
                >
                  <div>
                    <div>{`${value === `byoa:${a.id}` ? '✓ ' : ''}${a.displayName}`}</div>
                    <div className="ax-pop-sub">{a.detail ?? a.id}</div>
                  </div>
                  <span className="ax-pill" data-tone={a.available ? 'ok' : 'warn'}>
                    {a.available ? 'CLI ready' : 'Missing'}
                  </span>
                </button>
              ))}
            </Fragment>
          ) : null}
        </div>
      </PortalPopover>
    </div>
  )
}

export function DynamicPoolPopover({
  pool,
  leaderModel,
  catalog,
  onChangePool,
}: {
  pool: readonly string[]
  leaderModel: string | null
  catalog: ModelsCatalog
  onChangePool: (next: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const anchorRef = useRef<HTMLButtonElement | null>(null)

  const groups = catalog.groups ?? []
  const byoaAgents = catalog.byoaAgents ?? []
  const selectedSet = new Set(pool)

  const toggleItem = (id: string) => {
    const next = new Set(selectedSet)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChangePool([...next])
  }

  const allReadyModelIds = (catalog.models ?? []).filter((m) => m.available !== false).map((m) => m.id)
  const readyByoaIds = byoaAgents.filter((a) => a.available).map((a) => `byoa:${a.id}`)

  const q = query.trim().toLowerCase()
  const filteredGroups = groups
    .map((g) => ({
      ...g,
      models: (g.models ?? []).filter((m) => !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q)),
    }))
    .filter((g) => g.models.length > 0)
  const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q))

  const poolSummary = selectedSet.size > 0
    ? `Pool: ${selectedSet.size}`
    : `Pool: Auto`

  return (
    <div style={{ display: 'inline-flex' }}>
      <button
        ref={anchorRef}
        type="button"
        className="ax-pill-btn"
        data-active={open ? 'true' : undefined}
        data-axio-pool-trigger="true"
        onClick={() => setOpen((v) => !v)}
        title="Choose multi-model Worker Pool"
      >
        <PoolIcon size={12} />
        <span>{`${poolSummary} ▾`}</span>
      </button>
      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="top-start" width={370}>
        <div className="ax-popover-search">
          <input
            type="text"
            placeholder="Filter worker models or add custom ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim()) {
                e.preventDefault()
                toggleItem(query.trim())
                setQuery('')
              }
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, padding: '6px 8px', borderBottom: `1px solid ${AXIO_CONSTANTS.BORDER}` }}>
          <AxButton
            label="Use All Ready"
            size="sm"
            variant="ghost"
            disabled={allReadyModelIds.length + readyByoaIds.length === 0}
            onClick={() => onChangePool([...new Set([...allReadyModelIds.slice(0, 4), ...readyByoaIds])])}
          />
          <AxButton
            label="Clear Pool"
            size="sm"
            variant="ghost"
            disabled={selectedSet.size === 0}
            onClick={() => onChangePool([])}
          />
        </div>
        <div className="ax-popover-body">
          {filteredGroups.length === 0 && filteredByoa.length === 0 ? (
            <div className="ax-caption" style={{ padding: '12px 10px' }}>No configured provider models found.</div>
          ) : null}
          {filteredGroups.map((g) => (
            <Fragment key={g.id}>
              <div className="ax-popover-sec">{g.name ?? g.id}</div>
              {g.models.map((m) => {
                const active = selectedSet.has(m.id)
                return (
                  <button
                    type="button"
                    key={`${g.id}:${m.id}`}
                    className="ax-pop-item"
                    aria-selected={active ? 'true' : 'false'}
                    onClick={() => toggleItem(m.id)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div>{`${active ? '☑ ' : '☐ '}${m.name ?? m.id}`}</div>
                      <div className="ax-pop-sub">{m.description ?? m.id}</div>
                    </div>
                    {leaderModel === m.id ? <span className="ax-pill" data-tone="accent">Leader</span> : null}
                  </button>
                )
              })}
            </Fragment>
          ))}
          {filteredByoa.length > 0 ? (
            <Fragment key="byoa">
              <div className="ax-popover-sec">BYOA CLI Executors</div>
              {filteredByoa.map((a) => {
                const id = `byoa:${a.id}`
                const active = selectedSet.has(id)
                return (
                  <button
                    type="button"
                    key={id}
                    className="ax-pop-item"
                    disabled={!a.available}
                    aria-selected={active ? 'true' : 'false'}
                    title={!a.available ? `${a.displayName} CLI is not installed on PATH` : undefined}
                    style={!a.available ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                    onClick={() => { if (a.available) toggleItem(id) }}
                  >
                    <div>
                      <div>{`${active ? '☑ ' : '☐ '}${a.displayName}`}</div>
                      <div className="ax-pop-sub">{a.detail ?? a.id}</div>
                    </div>
                    <span className="ax-pill" data-tone={a.available ? 'ok' : 'warn'}>
                      {a.available ? 'CLI ready' : 'Missing'}
                    </span>
                  </button>
                )
              })}
            </Fragment>
          ) : null}
        </div>
      </PortalPopover>
    </div>
  )
}
