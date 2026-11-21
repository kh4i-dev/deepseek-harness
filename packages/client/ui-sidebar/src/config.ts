/** Profile configuration shared by the Host and browser. */
import z from '@deepseek-ai/schemastery'
import type { Volatile } from '@deepseek-ai/cordis'
import type { NavigationContribution } from './client/navigation.ts'

/** Profile-owned presentation overrides for registered navigation entries. */
export interface Config {
  /** Entries retain their existing main-panel and backend actions. */
  navigation?: NavigationContribution[]
}

/** Validate navigation metadata before activating the sidebar. */
const navigation = z.array(z.object({
  panelId: z.string().required(), label: z.string(), order: z.number(), hidden: z.boolean(),
}))

/** Validated browser navigation presentation. */
export const Config: z<Config> = z.object({ navigation })

/** Host references projected by the existing settings service. */
export interface HostConfig {
  /** Profile-owned navigation presentation. */
  navigation: Volatile<NavigationContribution[]>
}

/** Host schema exposing the navigation presentation. */
export const HostConfig = z.object({ navigation: navigation.volatile() })
