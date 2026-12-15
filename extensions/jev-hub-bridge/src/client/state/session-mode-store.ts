import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PlanPreview, ToastMessage } from '../types.ts'
import { orchestration, readModelsCatalogSnapshot } from './swarm-store.ts'

export interface SessionModeState {
  orchestrateBySession: Record<string, boolean>
  cwdBySession: Record<string, string | null>
  planBySession: Record<string, PlanPreview | null>
  selectedMissionByProject: Record<string, string>
  leaderModel: string | null
  workerPool: string[]
  workspaceMode: 'auto' | 'worktree' | 'shared'
  targetApp: string
  submittingBySession: Record<string, boolean>
  inlineErrorBySession: Record<string, string | null>
  toast: ToastMessage | null
  requestedRightSubTab: 'graph' | 'swarm' | 'worktrees' | null
}

let initialPrefs: Pick<SessionModeState, 'leaderModel' | 'workerPool' | 'workspaceMode' | 'targetApp'> = {
  leaderModel: null,
  workerPool: [],
  workspaceMode: 'auto',
  targetApp: 'native',
}

try {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem('axio.pool.v4')
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<typeof initialPrefs>
      initialPrefs = {
        leaderModel: typeof parsed.leaderModel === 'string' ? parsed.leaderModel : null,
        workerPool: Array.isArray(parsed.workerPool) ? parsed.workerPool : [],
        workspaceMode: parsed.workspaceMode === 'worktree' || parsed.workspaceMode === 'shared' ? parsed.workspaceMode : 'auto',
        targetApp: typeof parsed.targetApp === 'string' && parsed.targetApp.trim() ? parsed.targetApp : 'native',
      }
    }
  }
} catch { /* storage blocked */ }

let toastTimer: ReturnType<typeof setTimeout> | null = null
let toastSeq = 0

export const sessionModeStore = createSnapshotStore<SessionModeState>({
  orchestrateBySession: {},
  cwdBySession: {},
  planBySession: {},
  selectedMissionByProject: {},
  submittingBySession: {},
  inlineErrorBySession: {},
  toast: null,
  requestedRightSubTab: null,
  ...initialPrefs,
})

function persistPrefs(): void {
  try {
    if (typeof localStorage === 'undefined') return
    const s = sessionModeStore.getSnapshot()
    localStorage.setItem('axio.pool.v4', JSON.stringify({
      leaderModel: s.leaderModel,
      workerPool: s.workerPool,
      workspaceMode: s.workspaceMode,
      targetApp: s.targetApp,
    }))
  } catch { /* ignore */ }
}

export function showToast(tone: ToastMessage['tone'], text: string): void {
  const id = ++toastSeq
  sessionModeStore.update((d) => { d.toast = { id, tone, text } })
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    if (sessionModeStore.getSnapshot().toast?.id === id) {
      sessionModeStore.update((d) => { d.toast = null })
    }
  }, 4000)
}

export function dismissToast(): void {
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null }
  sessionModeStore.update((d) => { d.toast = null })
}

export function toggleSessionOrchestrate(sessionId: string): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.orchestrateBySession = { ...d.orchestrateBySession, [sessionId]: !d.orchestrateBySession[sessionId] }
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
  })
}

export function setSessionOrchestrate(sessionId: string, enabled: boolean): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.orchestrateBySession = { ...d.orchestrateBySession, [sessionId]: enabled }
    if (!enabled) {
      d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
    }
  })
}

export function recordSessionCwd(sessionId: string, cwd: string | null): void {
  if (!sessionId) return
  const current = sessionModeStore.getSnapshot().cwdBySession[sessionId]
  if (current === cwd) return
  sessionModeStore.update((d) => {
    d.cwdBySession = { ...d.cwdBySession, [sessionId]: cwd }
  })
}

export function setOrchestratePrefs(patch: Partial<Pick<SessionModeState, 'leaderModel' | 'workerPool' | 'workspaceMode' | 'targetApp'>>): void {
  sessionModeStore.update((d) => Object.assign(d, patch))
  persistPrefs()
}

export function setSessionPlan(sessionId: string, plan: PlanPreview | null): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.planBySession = { ...d.planBySession, [sessionId]: plan }
  })
}

export function setSessionInlineError(sessionId: string, error: string | null): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: error }
  })
}

export function selectMissionForProject(projectKey: string, goalId: string): void {
  sessionModeStore.update((d) => {
    d.selectedMissionByProject = { ...d.selectedMissionByProject, [projectKey]: goalId }
  })
}

export function requestRightSubTab(tab: 'graph' | 'swarm' | 'worktrees' | null): void {
  sessionModeStore.update((d) => { d.requestedRightSubTab = tab })
}

export async function dispatchGoalFromSession({
  sessionId,
  text,
  cwdOverride,
  openGraphTab,
}: {
  sessionId: string
  text: string
  cwdOverride?: string | null
  openGraphTab?: (sid: string) => void
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const s = sessionModeStore.getSnapshot()
  if (s.submittingBySession[sessionId]) {
    return { ok: false, error: 'Already submitting' }
  }
  sessionModeStore.update((d) => {
    d.submittingBySession = { ...d.submittingBySession, [sessionId]: true }
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
  })

  try {
    const catalog = readModelsCatalogSnapshot()
    const effectiveLeader = s.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null
    const pool = s.workerPool.length > 0 ? s.workerPool : (effectiveLeader ? [effectiveLeader] : [])
    const cwd = cwdOverride ?? s.cwdBySession[sessionId] ?? catalog.project?.path ?? null
    const normPath = (p: string | null | undefined) => (p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    let cwdIsGit: boolean | null = cwd && normPath(cwd) === normPath(catalog.project?.path)
      ? (typeof catalog.project?.isGit === 'boolean' ? catalog.project.isGit : null)
      : null
    if (s.workspaceMode === 'auto' && cwd && cwdIsGit === null) {
      try {
        const probe = await fetch('/axio-bridge/projects/select', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: cwd, workspaceMode: 'auto' }),
        })
        const probeBody = (await probe.json().catch(() => null)) as { ok?: boolean; active?: { isGit?: boolean }; current?: { isGit?: boolean }; project?: { isGit?: boolean } } | null
        const probedIsGit = probeBody?.active?.isGit ?? probeBody?.current?.isGit ?? probeBody?.project?.isGit
        if (probe.ok && probeBody?.ok && typeof probedIsGit === 'boolean') {
          cwdIsGit = probedIsGit
        }
      } catch {
        // Fallback to 'auto' if project probe fails.
      }
    }
    const effectiveWorkspaceMode = s.workspaceMode === 'auto'
      ? (cwdIsGit === false ? 'shared' : (cwdIsGit === true ? 'worktree' : 'auto'))
      : s.workspaceMode

    const existingPlan = s.planBySession[sessionId] ?? null
    const targetApp = s.targetApp && s.targetApp !== 'native' ? s.targetApp : null
    const cleanText = text.trim()
    const payload = existingPlan?.parts?.length
      ? {
          text: cleanText,
          parts: targetApp
            ? existingPlan.parts.map((p) => ({ ...p, preferredAgent: p.preferredAgent ?? targetApp }))
            : existingPlan.parts,
          cwd,
          sessionId,
          plannerModel: effectiveLeader,
          workspaceMode: effectiveWorkspaceMode,
        }
      : targetApp
        ? {
            text: cleanText,
            autoPlan: true,
            cwd,
            sessionId,
            plannerModel: `byoa:${targetApp}`,
            models: [`byoa:${targetApp}`],
            workspaceMode: effectiveWorkspaceMode,
          }
        : {
            text: cleanText,
            autoPlan: true,
            cwd,
            sessionId,
            plannerModel: effectiveLeader,
            models: pool,
            workspaceMode: effectiveWorkspaceMode,
          }

    const res = await fetch('/axio-bridge/goal', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; tasks?: unknown[] } | null
    if (!res.ok || body?.ok !== true) {
      const msg = body?.error ?? `Dispatch failed (HTTP ${res.status})`
      setSessionInlineError(sessionId, msg)
      return { ok: false, error: msg }
    }
    const count = body.tasks?.length ?? 0
    setSessionPlan(sessionId, null)
    showToast('ok', `Swarm started: ${count} worker${count === 1 ? '' : 's'}`)
    void orchestration.refresh()
    openGraphTab?.(sessionId)
    return { ok: true, count }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    setSessionInlineError(sessionId, msg)
    return { ok: false, error: msg }
  } finally {
    sessionModeStore.update((d) => {
      d.submittingBySession = { ...d.submittingBySession, [sessionId]: false }
    })
  }
}
