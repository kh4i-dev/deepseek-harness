/** Brand occupants for Axioren builds and official DeepSeek Harness builds. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { PixelWhale } from './home-whale/PixelWhale.tsx'
import { AxiorenBrandMark, OfficialBrandMark, OfficialBrandName } from './Brand.tsx'
import { ProductBrandMark, ProductBrandName, ProductDocumentTitle, ProductRunningMark } from './ProductBrand.tsx'

export type { ProductBrand } from './product-brand.ts'
import type { ProductBrand } from './product-brand.ts'

// NOTE: the client face intentionally does NOT re-export Config. A client face
// that exports a Config schema must not also receive synced configuration
// (packages/client/modules contract); this entry's deployment identity comes
// from the synced profile row, and live edits read through configForms.
import { Config } from '../config.ts'

/** Required services: the UI slot registry, and `theme`, whose owner publishes the `useTheme` prop the whale reads. */
export const inject = ['slots', 'theme']

/**
 * Install the build's brand in the sidebar and blank conversation.
 * @param ctx - Client root context.
 * @param config - Validated deployment identity.
 */
export function apply(ctx: ClientContext, config: Config = Config({})): void {
  // Synced activation delivers each field as a Volatile ref (getSnapshot), not the
  // raw value; direct activations and configForms snapshots pass plain values.
  const resolved: Config = { productBrand: readFieldValue<ProductBrand | undefined>(config.productBrand) }
  let installed = installBrand(ctx, resolved)
  let current = JSON.stringify(resolved)
  ctx.effect(() => () => { for (const dispose of installed.toReversed()) dispose() })
  ctx.inject(['configForms'], (child) => {
    const form = child.configForms.get<Config>('ui-brand-official')
    const sync = (): void => {
      const snapshot = form.getSnapshot()
      if (snapshot.status !== 'ready' || snapshot.value === undefined) return
      const next = JSON.stringify(snapshot.value)
      if (next === current) return
      for (const dispose of installed.toReversed()) dispose()
      installed = installBrand(ctx, snapshot.value)
      current = next
    }
    child.effect(() => form.subscribe(sync))
    sync()
  })
}

/** Read one synced field: a plain value, or a Volatile ref (getSnapshot) under synced activation. */
function readFieldValue<T>(field: unknown): T | undefined {
  if (field === undefined || field === null) return undefined
  if (typeof field === 'object' && 'getSnapshot' in field && typeof (field as { getSnapshot: unknown }).getSnapshot === 'function') {
    return (field as { getSnapshot(): T | undefined }).getSnapshot()
  }
  return field as T
}

/** Install declaration-scoped occupants and return their complete disposal set. */
function installBrand(ctx: ClientContext, config: Config): (() => void)[] {
  if (config.productBrand !== undefined) {
    const brand = config.productBrand
    const inject = () => ({ brand })
    return [
      ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({ name: 'sidebar.brand.mark', inject }, ProductBrandMark)),
      ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({ name: 'sidebar.brand.name', inject }, ProductBrandName)),
      ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark', inject }, ProductBrandMark)),
      ctx.slots.inject('conversation.hero.brand.name', () => ctx.slots.register({ name: 'conversation.hero.brand.name', inject }, ProductBrandName)),
      ctx.slots.inject('conversation.chat.running.mark', () => ctx.slots.register({ name: 'conversation.chat.running.mark', inject }, ProductRunningMark)),
      ctx.slots.inject('shell.document.title', () => ctx.slots.register({ name: 'shell.document.title', inject }, ProductDocumentTitle)),
    ]
  }
  const official = process.env.DSH_CLIENT_BUILD_PROFILE === 'official'
  if (official) {
    const frame = ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
      name: 'conversation.hero.frame',
      id: 'pixel-whale',
    }, PixelWhale))
    const sidebar = ctx.slots.inject('sidebar.brand.mark', () =>
      ctx.slots.inject('sidebar.brand.name', function* () {
        yield ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark)
        yield ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName)
      }))
    return [frame, sidebar]
  } else {
    return [ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({
      name: 'sidebar.brand.mark',
    }, AxiorenBrandMark)),
    ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
      name: 'conversation.hero.brand.mark',
    }, AxiorenBrandMark))]
  }
}
