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

export { Config } from '../config.ts'
import { Config } from '../config.ts'

/** Required services: the UI slot registry, and `theme`, whose owner publishes the `useTheme` prop the whale reads. */
export const inject = ['slots', 'theme']

/**
 * Install the build's brand in the sidebar and blank conversation.
 * @param ctx - Client root context.
 * @param config - Validated deployment identity.
 */
export function apply(ctx: ClientContext, config: Config = Config({})): void {
  let installed = installBrand(ctx, config)
  let current = JSON.stringify(config)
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
