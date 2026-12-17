/** Expert list state management: a snapshot store for the expert cards shown on screen. */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ExpertListState, ExpertSummary } from './types.ts'

/** Build the initial expert store state. */
export function createExpertState(): SnapshotStore<ExpertListState> {
  return createSnapshotStore<ExpertListState>({
    experts: new Map(),
    loading: false,
    error: undefined,
  })
}

/** A minimal expert summary; registrants override this with real data from their own sources. */
export interface ExpertRegistration {
  readonly key: string
  readonly summary: ExpertSummary
}

/** Register expert summaries directly into the store. */
export function registerExperts(store: SnapshotStore<ExpertListState>, registrations: readonly ExpertRegistration[]): void {
  const state = store.getSnapshot()
  const experts = new Map(state.experts)
  for (const reg of registrations) {
    experts.set(reg.key, reg.summary)
  }
  store.set({ ...state, experts })
}
