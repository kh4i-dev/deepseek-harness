/** Presenters for deployment-owned identity, registered through shell slots. */
import { useEffect } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { ProductBrand } from './product-brand.ts'

/** Serializable identity supplied by the product plugin. */
export interface ProductBrandInjected {
  /** Identity owned by the deployment profile. */
  readonly brand: ProductBrand
}

/**
 * Render the configured product name.
 * @param props - Deployment identity.
 * @returns Product name.
 */
export function ProductBrandName({ brand }: ProductBrandInjected) {
  return <span>{brand.title}</span>
}

/**
 * Render the configured logo or monogram at the requested size.
 * @param props - Deployment identity and host dimensions.
 * @returns Decorative product mark.
 */
export function ProductBrandMark({ brand, size }: ProductBrandInjected & SidebarBrandMarkOwnerProps) {
  if (brand.logoUrl !== undefined) return <img src={brand.logoUrl} alt="" width={size} height={size} />
  return <span aria-hidden="true" style={{
    display: 'inline-grid', placeItems: 'center', flexShrink: 0, width: size, height: size,
    borderRadius: '25%', fontSize: size * 0.62, lineHeight: 1, fontWeight: 500,
    background: 'var(--dsw-alias-label-primary)', color: 'var(--dsw-alias-bg-base)',
  }}>{brand.monogram}</span>
}

/**
 * Render the deployment mark beside the active response status.
 * @param props - Deployment identity.
 * @returns Decorative product mark.
 */
export function ProductRunningMark({ brand }: ProductBrandInjected) {
  return <ProductBrandMark brand={brand} size={14} />
}

/** Browser title presenter using the same identity as the shell. */
type ProductDocumentTitleProps = ProductBrandInjected
  & Pick<PropsRuntime<'shell.document.title'>, 'useSessions' | 'usePanelInfo'>

/**
 * Project the active session title and restore the product title on unmount.
 * @param props - Deployment identity and standard session sources.
 * @returns No rendered content.
 */
export function ProductDocumentTitle({ brand, useSessions, usePanelInfo }: ProductDocumentTitleProps): null {
  const conversation = usePanelInfo(info => info.activePanelId === null)
  const title = useSessions(state => conversation
    ? Object.values(state.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)?.title
    : undefined)
  useEffect(() => {
    document.title = title === undefined ? brand.title : `${title} — ${brand.title}`
    return () => { document.title = brand.title }
  }, [brand.title, title])
  return null
}
