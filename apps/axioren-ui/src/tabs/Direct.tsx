/** Direct tab (spec §3.2) — project chat mediated by the bridge `POST /chat`.
 *  One NIM turn per send with the chosen model verbatim; history is held here
 *  (v1); usage per turn comes from the NIM response; provider errors render
 *  inline and never crash the shell. */
import * as React from 'react'
import { bridge, usePoll, type ModelsResponse } from '../api'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  reasoning?: string | null
  usage?: Record<string, unknown> | null
  elapsedMs?: number | null
  model?: string
}

export function DirectTab(): React.JSX.Element {
  const models = usePoll<ModelsResponse>(() => bridge.models(), 60_000)
  const [messages, setMessages] = React.useState<ChatMessage[]>([])
  const [draft, setDraft] = React.useState('')
  const [model, setModel] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const abortRef = React.useRef<AbortController | null>(null)
  const endRef = React.useRef<HTMLDivElement | null>(null)

  const nimModels = React.useMemo(() => {
    const groups = models.data?.groups ?? []
    const flat = groups.flatMap((g) => {
      const list = Array.isArray(g.models) ? (g.models as Array<Record<string, unknown>>) : []
      return list.map(m => String(m.id ?? m.name ?? '')).filter(id => id !== '')
    })
    return [...new Set(flat)]
  }, [models.data])

  React.useEffect(() => {
    if (model === '') {
      const preferred = models.data?.defaultModel
      if (typeof preferred === 'string' && preferred !== '') setModel(preferred)
      else if (nimModels.length > 0) setModel(nimModels[0])
    }
  }, [models.data, nimModels, model])

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, pending])

  const send = async () => {
    const text = draft.trim()
    if (text === '' || pending || model === '') return
    const history: ChatMessage[] = [...messages, { role: 'user', content: text }]
    setMessages(history)
    setDraft('')
    setPending(true)
    setError(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: history.map(m => ({ role: m.role, content: m.content })),
        }),
        signal: controller.signal,
      })
      const body = (await res.json()) as Record<string, unknown>
      if (!res.ok || body.ok !== true) {
        setError(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`)
        return
      }
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: typeof body.message === 'string' && body.message !== '' ? body.message : '(phản hồi rỗng)',
        reasoning: typeof body.reasoning === 'string' ? body.reasoning : null,
        usage: (body.usage as Record<string, unknown> | null) ?? null,
        elapsedMs: typeof body.elapsedMs === 'number' ? body.elapsedMs : null,
        model: typeof body.model === 'string' ? body.model : model,
      }])
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPending(false)
      abortRef.current = null
    }
  }

  const tokenSummary = (m: ChatMessage): string | null => {
    if (m.usage === null || m.usage === undefined) return null
    const total = (m.usage as Record<string, unknown>).total_tokens ?? (m.usage as Record<string, unknown>).totalTokens
    return total !== undefined ? `${String(total)} tok · ${m.elapsedMs !== null ? `${m.elapsedMs}ms` : ''}` : null
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <label className="muted" htmlFor="direct-model">Model:</label>
        <select id="direct-model" value={model} onChange={e => setModel(e.target.value)} disabled={nimModels.length === 0}>
          {models.data?.nimConfigured === false && <option value="">— chưa cấu hình NIM key —</option>}
          {nimModels.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
        {models.error !== null && <span className="muted">catalog lỗi: {models.error}</span>}
      </div>

      <div className="card" style={{ flex: 1, overflowY: 'auto' }}>
        {messages.length === 0 && (
          <p className="muted">
            Chat trực tiếp với model NIM qua bridge (<span className="mono">POST /chat</span>). Mỗi turn hiện usage;
            lỗi provider hiển thị inline. History v1 do UI giữ (session store sau).
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} style={{ marginBottom: 10 }}>
            <div className="muted" style={{ fontSize: 11 }}>
              {m.role === 'user' ? 'Bạn' : `Axioren${m.model !== undefined ? ` · ${m.model}` : ''}`}
              {tokenSummary(m) !== null && <span> · {tokenSummary(m)}</span>}
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
            {m.reasoning !== null && m.reasoning !== undefined && m.reasoning !== '' && (
              <details style={{ marginTop: 4 }}>
                <summary className="muted" style={{ fontSize: 11, cursor: 'pointer' }}>reasoning ({m.reasoning.length} ký tự)</summary>
                <div className="muted mono" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{m.reasoning}</div>
              </details>
            )}
          </div>
        ))}
        {pending && <p className="muted">Đang chờ model…</p>}
        <div ref={endRef} />
      </div>

      {error !== null && <div className="error-box" role="alert">{error}</div>}

      <div className="composer">
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Nhắn cho Axioren… (Enter gửi, Shift+Enter xuống dòng)"
          aria-label="Tin nhắn"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() }
            if (e.key === 'Escape' && pending) abortRef.current?.abort()
          }}
        />
        <div className="row">
          <span className="muted">Esc dừng chờ</span>
          <span style={{ flex: 1 }} />
          {pending
            ? <button onClick={() => abortRef.current?.abort()}>Dừng</button>
            : <button className="primary" onClick={() => void send()} disabled={draft.trim() === '' || model === ''}>Gửi</button>}
        </div>
      </div>
    </div>
  )
}
