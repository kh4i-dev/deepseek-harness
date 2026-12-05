import { BrandWordmark, FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the official mark with the presentation requested by its host surface.
 * @param props - Host-supplied mark presentation.
 * @returns the official whale mark.
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <FishLogo size={size} />
}

/**
 * Render the official name artwork without its independently slotted mark.
 * @returns the official name wordmark.
 */
export function OfficialBrandName() {
  return <BrandWordmark includeMark={false} />
}

const AXIOREN_MONOGRAM = 'A'

/**
 * Render the Axioren monogram at the size requested by the shell.
 * @param props - Requested square dimensions.
 * @returns the decorative monogram.
 */
export function AxiorenBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <span
    aria-hidden="true"
    data-axio-brand-mark
    style={{
      display: 'inline-grid', placeItems: 'center', flexShrink: 0, width: size, height: size,
      borderRadius: '25%', fontSize: size * 0.62, lineHeight: 1, fontWeight: 500,
      background: 'var(--dsw-alias-label-primary)', color: 'var(--dsw-alias-bg-base)',
    }}
  >{AXIOREN_MONOGRAM}</span>
}
