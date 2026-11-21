/** Deployment identity shared by the title, sidebar, and blank conversation. */
export interface ProductBrand {
  /** Product name, independent of the selected session. */
  readonly title: string
  /** Short mark used when the deployment supplies no logo URL. */
  readonly monogram: string
  /** Image URL resolved by the browser, when supplied. */
  readonly logoUrl?: string
}
