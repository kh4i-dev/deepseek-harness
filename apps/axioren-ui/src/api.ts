/**
 * Bridge API client for the Axioren P6 UI.
 *
 * Every request goes to the same-origin `/api` prefix, which the
 * start-axioren.mjs gateway proxies to the jev-hub-bridge command listener
 * with the per-home Bearer token attached server-side. The UI never sees the
 * token, never guesses a port, and never computes lifecycle itself: all state
 * shown here is a projection the bridge returns (spec §1).
 */

import * as React from 'react'

const BASE = '/api'

export class BridgeError extends Error {
  readonly status: number
  readonly code: string | null
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === 'string' ? body.error : typeof body.reason === 'string' ? body.reason : `bridge HTTP ${status}`)
    this.name = 'BridgeError'
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : null
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let parsed: Record<string, unknown> = {}
  try {
    parsed = (await res.json()) as Record<string, unknown>
  } catch {
    /* non-JSON body — surface as a transport error below */
  }
  if (!res.ok) throw new BridgeError(res.status, parsed)
  return parsed as T
}

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body: unknown) => request<T>('POST', path, body)

/** 128-bit hex id for command requestId — getRandomValues is available in every
 *  context (crypto.randomUUID is withheld outside secure contexts). */
function newRequestId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/* ---- response shapes (bridge routes.js — additive reads only) ---- */

export interface GoalRecord {
  goalId: string
  text?: string
  verdict?: string | null
  taskCount?: number
  [key: string]: unknown
}

export interface TaskRecord {
  taskId: string
  goalId?: string
  status?: string
  verdict?: string | null
  statusReason?: string | null
  name?: string
  title?: string
  executor?: string
  model?: string | null
  [key: string]: unknown
}

export interface ProjectionResponse {
  ok: boolean
  instanceId: string
  eventSeq: number
  goals: GoalRecord[]
  tasks: TaskRecord[]
}

export interface GraphV2Node {
  id: string
  kind?: string
  label?: string
  goalId?: string
  status?: string
  taskIds?: string[]
  [key: string]: unknown
}

export interface GraphV2Edge {
  id: string
  kind?: string
  from: string
  to: string
  seq?: number
  taskId?: string
}

export interface GraphV2 {
  nodes: GraphV2Node[]
  edges: GraphV2Edge[]
  tasks?: Record<string, Record<string, unknown>>
}

export interface OrchestrationResponse {
  ok: boolean
  live: boolean
  headSeq: number
  replay: { seq: number; headSeq: number; known: boolean } | null
  outOfRange: boolean
  timeline: Array<{ seq: number; at: string; type: string; goalId: string | null; taskId: string | null }>
  projection: Record<string, unknown>
  views: Record<string, unknown>
  graphV2: GraphV2
  [key: string]: unknown
}

export interface EventsResponse {
  ok: boolean
  events: Array<Record<string, unknown> & { seq: number; type: string; at: string }>
  headSeq: number
}

export interface AdapterProbe {
  ok?: boolean
  state?: string
  detail?: string | null
}

export interface AdapterRecord {
  id: string
  kind?: string
  displayName?: string
  disabled?: boolean
  probe?: AdapterProbe
  [key: string]: unknown
}

export interface PermissionsDockItem {
  id: string
  source?: string
  kind?: string
  status?: string
  title?: string
  detail?: Record<string, unknown>
  createdAt?: string | null
  actions?: string[]
}

export interface PermissionsDockResponse {
  ok: boolean
  version?: number
  fullAccess?: { enabled?: boolean; reason?: string | null; by?: string | null }
  items?: PermissionsDockItem[]
  summary?: { total?: number; pending?: number; blocked?: number; active?: number }
}

export interface AdaptersResponse {
  ok: boolean
  adapters: AdapterRecord[]
}

export interface ModelsResponse {
  ok: boolean
  nimConfigured?: boolean
  defaultModel?: string | null
  groups?: Array<Record<string, unknown> & { id: string; name: string }>
  [key: string]: unknown
}

export interface SwarmMessagesResponse {
  ok: boolean
  goalId?: string | null
  headSeq?: number
  messages: Array<{
    seq: number
    at: string
    goalId?: string
    taskId?: string | null
    from?: string
    to?: string
    topic?: string
    body?: string
  }>
}

export interface HealthResponse {
  ok: boolean
  [key: string]: unknown
}

export interface CommandSurfaceResponse {
  ok: boolean
  surface: { commands: string[]; executors: string[] }
  writer?: string
  eventSeq?: number
  [key: string]: unknown
}

export interface CommandResult {
  ok: boolean
  code?: string
  reason?: string
  [key: string]: unknown
}

/* ---- typed endpoints ---- */

export const bridge = {
  health: () => get<HealthResponse>('/health'),
  projection: () => get<ProjectionResponse>('/projection'),
  orchestration: (seq?: number) => get<OrchestrationResponse>(seq === undefined ? '/orchestration' : `/orchestration?seq=${seq}`),
  events: (since = 0) => get<EventsResponse>(`/events?since=${since}`),
  adapters: () => get<AdaptersResponse>('/adapters'),
  models: () => get<ModelsResponse>('/models'),
  swarmMessages: (goalId?: string) => get<SwarmMessagesResponse>(
    goalId ? `/swarm/messages?goalId=${encodeURIComponent(goalId)}` : '/swarm/messages',
  ),
  permissionsDock: () => get<PermissionsDockResponse>('/permissions/dock'),
  commandSurface: () => get<CommandSurfaceResponse>('/command/surface'),
  projects: () => get<Record<string, unknown>>('/projects'),

  goal: (body: { text: string; goalId?: string; parts?: unknown[]; autoPlan?: boolean }) =>
    post<Record<string, unknown>>('/goal', body),
  plan: (body: Record<string, unknown>) => post<Record<string, unknown>>('/plan', body),
  swarmMessage: (body: Record<string, unknown>) => post<Record<string, unknown>>('/swarm/message', body),

  /** Every UI mutation goes through the narrow command API (routes.js `/command`). */
  command: async (command: string, payload: Record<string, unknown> = {}): Promise<CommandResult> => {
    const requestId = newRequestId()
    return post<CommandResult>('/command', { command, payload: { requestId, ...payload } })
  },

  /** Direct chat v1 — bridge-mediated NIM turn; history is held by the UI. */
  chat: (body: { model: string; messages: Array<{ role: string; content: string }> }) =>
    post<Record<string, unknown>>('/chat', body),
}

interface PollState<T> {
  data: T | null
  error: string | null
  loading: boolean
}

/** Poll a bridge GET on an interval; returns the last value plus error state. */
export function usePoll<T>(fetcher: () => Promise<T>, intervalMs: number, deps: unknown[] = []): PollState<T> {
  const [state, setState] = React.useState<PollState<T>>({ data: null, error: null, loading: true })
  React.useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setInterval> | null = null
    const tick = async () => {
      try {
        const data = await fetcher()
        if (alive) setState({ data, error: null, loading: false })
      } catch (error) {
        if (alive) setState(prev => ({ ...prev, error: error instanceof Error ? error.message : String(error), loading: false }))
      }
    }
    void tick()
    // intervalMs <= 0 means "fetch once per deps change" (event-driven views).
    if (intervalMs > 0) timer = setInterval(tick, intervalMs)
    return () => {
      alive = false
      if (timer !== null) clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, ...deps])
  return state
}
