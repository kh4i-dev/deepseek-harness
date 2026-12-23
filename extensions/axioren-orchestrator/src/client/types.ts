export interface ModelEntry {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly badge?: string
  readonly providerId?: string
  readonly providerName?: string
  readonly role?: string
  readonly available?: boolean
  readonly isDefault?: boolean
}

export interface ModelGroup {
  readonly id: string
  readonly name: string
  readonly models: readonly ModelEntry[]
}

export interface ProviderFailure {
  readonly id: string
  readonly name: string
  readonly message: string
}

export interface ByoaAgent {
  readonly id: string
  readonly displayName: string
  readonly available: boolean
  readonly state: string
  readonly detail: string | null
  readonly supportsModel?: boolean
  readonly defaultModel?: string | null
}

export interface ModelsCatalog {
  readonly loaded: boolean
  readonly nimConfigured: boolean
  readonly defaultModel: string | null
  readonly groups: readonly ModelGroup[]
  readonly failures: readonly ProviderFailure[]
  readonly models: readonly ModelEntry[]
  readonly byoaAgents: readonly ByoaAgent[]
  readonly runtime: {
    readonly workspaceMode: string
    readonly maxWorkers: number
    readonly reviewerMode: string
    readonly sidecar: boolean
  }
  readonly project: ProjectEntry | null
}

export interface ProjectEntry {
  readonly id?: string | null
  readonly title?: string
  readonly name?: string
  readonly path: string
  readonly exists?: boolean
  readonly isGit?: boolean
  readonly branch?: string | null
  readonly active?: boolean
  readonly workspaceMode?: string
  readonly maxWorkers?: number
}

export interface BridgeTask {
  readonly taskId: string
  readonly goalId?: string | null
  readonly name?: string
  readonly title?: string
  readonly kind?: string | null
  readonly status: string
  readonly statusReason?: string | null
  readonly verdict?: string | null
  readonly dependencies?: readonly string[]
  readonly executor?: { readonly id?: string | null }
  readonly dispatcher?: { readonly model?: string | null; readonly turns?: number | null; readonly usedTokens?: number | null }
  readonly usage?: { readonly usedTokens?: number | null; readonly tokensUnknown?: boolean; readonly tokenBudget?: number | null }
  readonly requestedModel?: string | null
  readonly spec?: { readonly dispatcher?: { readonly model?: string | null } }
  readonly cli?: { readonly model: string | null } | null
  readonly workspace?: { readonly mode?: string | null; readonly status?: string | null; readonly branch?: string | null; readonly baseRef?: string | null }
  readonly merge?: { readonly status?: string | null; readonly sha?: string | null; readonly conflicts?: readonly string[]; readonly targetBranch?: string | null }
  readonly verify?: { readonly passed?: boolean | null; readonly source?: string | null }
  readonly review?: { readonly verdict?: string | null }
  readonly attempts?: { readonly count?: number; readonly max?: number | null }
  readonly checkpoints?: readonly { readonly turn?: number; readonly ref?: string | null; readonly sha?: string | null; readonly message?: string | null }[]
  readonly artifact?: { readonly files?: readonly { readonly path?: string }[] }
}

export interface BridgeGoal {
  readonly goalId: string
  readonly text?: string
  readonly verdict?: string | null
  readonly verdictAt?: string | null
  readonly createdAt?: string | null
  readonly projectDir?: string | null
  readonly sessionId?: string | null
  readonly plannerModel?: string | null
  readonly tasks?: readonly BridgeTask[]
}

export interface SwarmExchange {
  readonly seq?: number
  readonly at?: string
  readonly kind: string
  readonly from?: string
  readonly to?: string
  readonly topic?: string
  readonly taskId?: string | null
  readonly goalId?: string | null
  readonly summary?: string
}

export interface ExecutorInfo {
  readonly id: string
  readonly title?: string
  readonly displayName?: string
  readonly description?: string
  readonly app?: string | null
  readonly available?: boolean
  readonly disabled?: boolean
  readonly ownershipCount?: number
  readonly capabilities?: readonly string[]
  readonly availability?: { readonly state?: string; readonly detail?: string | null }
  readonly probe?: { readonly ok?: boolean; readonly state?: string; readonly detail?: string | null; readonly version?: string | null }
}

/** Models that a CLI turned away for lack of quota; the bridge prefers others until `until`. */
export interface ModelCooldown {
  readonly agent: string
  /** One model id, `provider/*` or `provider/*-free`. */
  readonly models: string
  readonly until: string
  readonly code: string | null
}

export interface OrchestrationSnapshotData {
  readonly modelCooldowns?: readonly ModelCooldown[]
  readonly ok?: boolean
  readonly live?: boolean
  readonly headSeq?: number
  readonly timeline?: readonly { readonly seq: number; readonly at?: string; readonly type?: string; readonly goalId?: string | null; readonly taskId?: string | null }[]
  readonly views?: {
    readonly board?: {
      readonly goals?: readonly BridgeGoal[]
      readonly summary?: { readonly goals?: number; readonly tasks?: number; readonly active?: number; readonly done?: number; readonly blocked?: number; readonly failed?: number }
      readonly system?: { readonly dispatchState?: string | null }
    }
    readonly agents?: { readonly exchanges?: readonly SwarmExchange[] }
    readonly apps?: { readonly executors?: readonly ExecutorInfo[]; readonly system?: { readonly dispatchState?: string | null; readonly eventCount?: number; readonly headSeq?: number; readonly goals?: number; readonly tasks?: number } }
    readonly permissionDock?: { readonly fullAccess?: { readonly enabled?: boolean }; readonly items?: readonly { readonly id: string; readonly title?: string; readonly status?: string; readonly source?: string; readonly kind?: string }[] }
  }
}

export interface PlannedPart {
  readonly name?: string
  readonly title?: string
  /** CLI agent id; null is an explicit native choice, undefined follows the session-wide target CLI. */
  readonly preferredAgent?: string | null
  readonly dependsOn?: readonly string[]
  readonly spec?: {
    readonly preferredAgent?: string
    readonly model?: string | null
    readonly dispatcher?: { readonly model?: string | null; readonly fallbackModels?: readonly string[] }
    readonly writes?: readonly { readonly path: string }[]
  }
}

export interface PlanPreview {
  readonly text: string
  readonly plannerModel?: string | null
  readonly parts: readonly PlannedPart[]
}

export interface ToastMessage {
  readonly id: number
  readonly tone: 'ok' | 'bad' | 'warn' | 'accent'
  readonly text: string
}

export interface GraphInspectorTarget {
  readonly id: string
  readonly kind: 'repo' | 'leader' | 'task' | 'gate'
  readonly title: string
  readonly subtitle: string
  readonly status: string
  readonly tone: 'ok' | 'bad' | 'warn' | 'accent' | 'muted'
  readonly meta?: string | null
  readonly task?: BridgeTask | null
  readonly goal?: BridgeGoal | null
  readonly project?: ProjectEntry | null
}
