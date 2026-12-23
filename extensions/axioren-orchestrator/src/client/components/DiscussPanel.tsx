import React, { useCallback, useEffect, useRef, useState } from 'react'
import { commandApi } from '../state/swarm-store.ts'
import { showToast } from '../state/session-mode-store.ts'
import { AxButton, PortalPopover } from './Primitives.tsx'

interface DiscussTurn {
  turnId: string
  participant: string
  text: string
  truncated?: boolean
  tokens?: number | null
}

interface DiscussMinutes {
  decision: string
  options?: { option: string; reason?: string | null }[]
  risks?: string[]
  openQuestions?: string[]
  unparsed?: boolean
  rawText?: string
}

interface Discussion {
  discussId: string
  topic: string
  status: string
  rounds?: number
  maxRounds?: number
  participants?: string[]
  turns?: DiscussTurn[]
  rejections?: { participant?: string; reason?: string | null }[]
  tokensUsed?: number
  minutes?: DiscussMinutes | null
  error?: string | null
  approvedAt?: string | null
  approvedBy?: string | null
  activeTurn?: { turnId: string; participant: string } | null
}

async function listDiscussions(): Promise<Discussion[]> {
  try {
    const res = await fetch('/axio-bridge/discussions', { cache: 'no-store', credentials: 'same-origin' })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; discussions?: Discussion[] } | null
    return res.ok && body?.ok ? (body.discussions ?? []) : []
  } catch {
    return []
  }
}

/**
 * Discuss mode control: starts a bounded OpenCode + Claude Code discussion and shows its
 * transcript and minutes. Approval never dispatches a goal by itself.
 */
export function DiscussControls({ draft = '' }: { draft?: string }) {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [rounds, setRounds] = useState(2)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [discussions, setDiscussions] = useState<Discussion[]>([])
  const anchorRef = useRef<HTMLButtonElement | null>(null)

  const refresh = useCallback(async () => {
    setDiscussions(await listDiscussions())
  }, [])

  useEffect(() => {
    if (!open) return undefined
    void refresh()
    const timer = setInterval(() => { void refresh() }, 1500)
    return () => clearInterval(timer)
  }, [open, refresh])

  const run = useCallback(async (command: string, payload: Record<string, unknown>, okMessage: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await commandApi.send(command, payload)
      const body = res.body as { ok?: boolean; reason?: string; error?: string } | null
      if (body?.ok !== true) {
        setError(body?.reason ?? body?.error ?? `Command failed (HTTP ${res.status})`)
        return false
      }
      showToast('ok', okMessage)
      await refresh()
      return true
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setBusy(false)
    }
  }, [refresh])

  const start = async () => {
    const value = topic.trim()
    if (!value) return
    if (await run('discuss.start', { topic: value, rounds }, 'Discussion started')) setTopic('')
  }

  const latest = discussions[0] ?? null

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="ax-mode-seg-btn"
        data-axio-discuss-toggle="true"
        data-active={open ? 'true' : undefined}
        aria-pressed={open}
        title="Discuss between OpenCode and Claude Code before planning"
        onClick={() => setOpen((value) => !value)}
      >
        <span>Discuss</span>
      </button>
      <PortalPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} prefer="top-start" width={420}>
        <div className="ax-pop-head">
          <span className="ax-pop-title">Discuss - OpenCode + Claude Code</span>
          <AxButton label={busy ? 'Working.' : 'Refresh'} size="sm" disabled={busy} onClick={() => { void refresh() }} />
        </div>
        <div className="ax-pop-body ax-discuss-body">
          <label className="ax-caption" htmlFor="ax-discuss-topic">Topic</label>
          <textarea
            id="ax-discuss-topic"
            className="ax-discuss-input"
            rows={2}
            placeholder={draft.trim() ? `Use composer text: ${draft.trim().slice(0, 80)}` : 'What should OpenCode and Claude Code discuss?'}
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          />
          <div className="ax-discuss-row">
            <label className="ax-caption" htmlFor="ax-discuss-rounds">Rounds (1-3)</label>
            <select
              id="ax-discuss-rounds"
              className="ax-discuss-select"
              value={rounds}
              onChange={(event) => setRounds(Number(event.target.value))}
            >
              {[1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            {draft.trim() ? (
              <AxButton label="Use draft" size="sm" onClick={() => setTopic(draft.trim())} />
            ) : null}
            <AxButton label={busy ? 'Starting.' : 'Start discussion'} size="sm" variant="primary" disabled={busy || !topic.trim()} onClick={() => { void start() }} />
          </div>
          {error ? <div className="ax-discuss-error" role="alert">{error}</div> : null}
          {latest ? (
            <div className="ax-discuss-card" data-discuss-id={latest.discussId}>
              <div className="ax-discuss-row">
                <strong>{latest.topic}</strong>
                <span className="ax-pill" data-tone={latest.status === 'closed' ? 'done' : latest.status === 'running' ? 'accent' : latest.status === 'interrupted' || latest.status === 'stopped' ? 'warning' : 'idle'}>{latest.status}</span>
                {latest.approvedAt ? <span className="ax-caption">approved by {latest.approvedBy ?? 'supervisor'}</span> : null}
                <span style={{ flex: 1 }} />
                {latest.status === 'running' ? (
                  <AxButton label="Stop" size="sm" disabled={busy} onClick={() => { void run('discuss.stop', { discussId: latest.discussId, reason: 'stopped by operator' }, 'Discussion stopped') }} />
                ) : null}
                {latest.status === 'closed' && latest.minutes && !latest.approvedAt ? (
                  <AxButton label="Approve minutes" size="sm" variant="primary" disabled={busy} onClick={() => { void run('discuss.approve', { discussId: latest.discussId }, 'Minutes approved - create a goal explicitly when ready') }} />
                ) : null}
              </div>
              <div className="ax-caption">{`${latest.turns?.length ?? 0} turns - ${latest.tokensUsed ?? 0} tokens${latest.activeTurn ? ` - ${latest.activeTurn.participant} is answering` : ''}`}</div>
              {latest.turns?.map((turn) => (
                <div key={turn.turnId} className="ax-discuss-turn">
                  <div className="ax-caption">{`${turn.participant}${turn.truncated ? ' (truncated)' : ''}`}</div>
                  <div className="ax-discuss-text">{turn.text}</div>
                </div>
              ))}
              {latest.rejections?.length ? latest.rejections.map((entry, index) => (
                <div key={`${latest.discussId}-rej-${index}`} className="ax-discuss-error" role="status">{`${entry.participant ?? 'participant'}: ${entry.reason ?? 'failed'}`}</div>
              )) : null}
              {latest.error ? <div className="ax-discuss-error" role="alert">{latest.error}</div> : null}
              {latest.minutes ? (
                <div className="ax-discuss-minutes">
                  <div className="ax-caption">Minutes - needs your approval</div>
                  {latest.minutes.unparsed ? (
                    <pre className="ax-discuss-text">{latest.minutes.rawText ?? ''}</pre>
                  ) : (
                    <>
                      <div className="ax-discuss-decision">{latest.minutes.decision}</div>
                      {latest.minutes.options?.length ? (
                        <ul>
                          {latest.minutes.options.map((entry, index) => (
                            <li key={`${latest.discussId}-opt-${index}`}>{entry.option}{entry.reason ? ` - ${entry.reason}` : ''}</li>
                          ))}
                        </ul>
                      ) : null}
                      {latest.minutes.risks?.length ? <div className="ax-caption">{`Risks: ${latest.minutes.risks.join('; ')}`}</div> : null}
                      {latest.minutes.openQuestions?.length ? <div className="ax-caption">{`Open questions: ${latest.minutes.openQuestions.join('; ')}`}</div> : null}
                    </>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="ax-caption">No discussions yet. Both participants get read/write tools denied.</div>
          )}
          {discussions.length > 1 ? (
            <details>
              <summary className="ax-caption">{`Earlier discussions (${discussions.length - 1})`}</summary>
              {discussions.slice(1).map((entry) => (
                <div key={entry.discussId} className="ax-caption">{`${entry.topic} - ${entry.status}${entry.approvedAt ? ' - approved' : ''}`}</div>
              ))}
            </details>
          ) : null}
        </div>
      </PortalPopover>
    </>
  )
}
