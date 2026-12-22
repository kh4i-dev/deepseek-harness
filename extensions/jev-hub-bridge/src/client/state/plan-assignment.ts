import type { ByoaAgent, PlannedPart } from '../types.ts'

/** Who runs one planned part: `agent` null means the native bridge worker; `model` null means that worker's default. */
export interface PartAssignment {
  readonly agent: string | null
  readonly model: string | null
}

/** Worker for tasks the user has not assigned: OpenCode, or the native worker where OpenCode cannot run. */
export function defaultTargetApp(agents: readonly ByoaAgent[]): string {
  const entry = agents.find((a) => a.id === 'opencode')
  return entry && (entry.available || entry.state === 'UNKNOWN') ? 'opencode' : 'native'
}

/** Mirrors `isValidCliModel` in src/executors/cli-model.js, which enforces it at goal admission. */
const CLI_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@#+~[\]-]{0,199}$/

export function isValidModelId(model: string): boolean {
  return CLI_MODEL_PATTERN.test(model)
}

/**
 * Read a part's effective assignment. An undefined `preferredAgent` follows the session-wide
 * target CLI; null records an explicit choice of the native worker.
 */
export function readAssignment(part: PlannedPart, targetApp: string | null): PartAssignment {
  const own = part.preferredAgent === undefined ? part.spec?.preferredAgent : part.preferredAgent
  const agent = own === undefined ? targetApp : own
  if (agent !== null) return { agent, model: own === undefined ? null : (part.spec?.model ?? null) }
  return { agent: null, model: part.spec?.dispatcher?.model ?? null }
}

/** Return a copy of `part` assigned to the given worker, with no model left over from the other worker kind. */
export function assignPart(part: PlannedPart, { agent, model }: PartAssignment): PlannedPart {
  const { preferredAgent: _agent, model: _model, dispatcher, ...spec } = part.spec ?? {}
  const { model: _nativeModel, fallbackModels, ...dispatcherRest } = dispatcher ?? {}
  if (agent !== null) {
    return { ...part, preferredAgent: agent, spec: { ...spec, preferredAgent: agent, ...(model ? { model } : {}), dispatcher: dispatcherRest } }
  }
  const fallbacks = (fallbackModels ?? []).filter((m) => m !== model)
  return {
    ...part,
    preferredAgent: null,
    spec: {
      ...spec,
      dispatcher: {
        ...dispatcherRest,
        ...(model ? { model } : {}),
        ...(fallbacks.length > 0 ? { fallbackModels: fallbacks } : {}),
      },
    },
  }
}

/** Resolve every part for `POST /goal`: apply the session-wide target CLI and drop the explicit-native marker. */
export function partsForDispatch(parts: readonly PlannedPart[], targetApp: string | null): PlannedPart[] {
  return parts.map((part) => {
    const { preferredAgent, ...rest } = assignPart(part, readAssignment(part, targetApp))
    return preferredAgent === null ? rest : { ...rest, preferredAgent }
  })
}
