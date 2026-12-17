/** Browser-side state and face of the expert surfaces. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { LocalizedText } from '@deepseek-ai/dsh-package-manifest'

/** What this browser shows: the experts, streaming state, and latest notice. */
export interface ExpertListState {
  /** Registered experts by key, as published by the data source. */
  readonly experts: ReadonlyMap<string, ExpertSummary>
  /** Whether the expert list stream is delivering. */
  readonly loading: boolean
  readonly error: string | undefined
}

/** The face every expert surface entry injects. */
export interface ExpertCardFace {
  hooks: { experts: HostObservable<ExpertListState> }
  /** Select an expert by key; the host opens its detail surface. */
  readonly selectExpert: (name: string) => void
  /** Pick the active language's entry of a text value. */
  readonly resolveText: (text: LocalizedText) => string
}

/** What a surface passes to the `expert.card` Factory. */
export interface ExpertCardFactoryInput {
  /** The key of the expert to show. */
  readonly name: string
  /** `card` shows the whole expert card; `badge` only its state dot and skill tags. */
  readonly presentation: 'card' | 'badge'
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotFactoryMap {
    /** One expert card by key, for surfaces outside the expert list page. */
    'expert.card': { scope: 'root'; props: ExpertCardFactoryInput; locale: 'expert'; inject: ExpertCardFace }
    /** Expert list surface; shows all experts on the page. */
    'expert.list': { scope: 'root'; props: {}; locale: 'expert'; inject: ExpertCardFace }
  }
}
