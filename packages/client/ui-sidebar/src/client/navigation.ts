/** Profile-owned presentation of an existing panel; its registration retains action ownership. */
export interface NavigationContribution {
  /** Existing sidebar list id, also used by the main panel. */
  readonly panelId: string
  /** Display name supplied by the deployment. */
  readonly label?: string
  /** Ascending navigation order, overriding the panel's own order. */
  readonly order?: number
  /** Hide the launcher without unloading its panel or backend services. */
  readonly hidden?: boolean
}
