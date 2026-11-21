/** Host configuration projected through the shared settings service. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
export { HostConfig as Config } from './config.ts'

/**
 * Expose the profile-owned presentation without adding an automatic settings section.
 * @param ctx - Host plugin context.
 */
export function apply(ctx: Context): void {
  ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
}
