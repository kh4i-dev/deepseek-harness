import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import { Panel } from './panel/Panel.tsx'
import type { PanelInjected } from './panel/Panel.tsx'
import { createDashboardStore } from './span-store.ts'
import { AxiorenIcon } from './AxiorenIcon.tsx'
import { dictionaries } from './locales.ts'
import { AXIOREN_CHANNEL, AXIOREN_SPANS, spansResponseSchema } from '../protocol.ts'
import type { SpansRequest, SpansResponse } from '../protocol.ts'

/** Client services required to mount the observability dashboard. */
export const inject = [
  'slots',
  'locale',
  'sidebarRightTabs',
  'connection',
]

/**
 * Register the observability locale, sidebar entry, and dashboard panel.
 * @param ctx Client context.
 */
export function apply(ctx: Context): void {
  const id = '@deepseek-ai/dsh-axioren-observability'
  ctx.effect(() => ctx.locale.register('axioren', dictionaries), 'axioren: labels')
  const t = ctx.locale.bind('axioren')
  const connection = ctx.get('connection') as ConnectionHandle
  const fetchSpans = async (sessionId: string, sinceSeq: number, signal: AbortSignal): Promise<SpansResponse> => {
    const request: SpansRequest = { sessionId, sinceSeq }
    const result = await connection.rpc.call(AXIOREN_CHANNEL, AXIOREN_SPANS, request, signal)
    if (!result.ok) throw new Error(result.error.message)
    // Span payloads are produced by this package's own host face; only the
    // response envelope is re-validated on the wire.
    return spansResponseSchema.parse(result.value)
  }
  // The sidebar-right service may apply after this plugin's module: inject
  // waits for it instead of reading a possibly-unready service property.
  ctx.inject(['sidebarRightTabs'], (scope) => {
    scope.effect(
      () =>
        scope.sidebarRightTabs.register({
          id,
          kind: 'axioren',
          priority: 'extension',
          title: () => t('title'),
          guide: [
            {
              id: 'axioren',
              order: 60,
              title: () => t('title'),
              description: () => t('guide'),
              icon: AxiorenIcon,
            },
          ],
        }),
      'axioren: sidebar page',
    )
  })
  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register(
      {
        name: 'sidebar.right.pane.tab',
        key: id,
        locale: 'axioren',
        store: createDashboardStore(),
        inject: (sessionId): PanelInjected => ({
          fetchSpans: (sinceSeq, signal) => fetchSpans(sessionId, sinceSeq, signal),
        }),
      },
      Panel,
    ),
  )
}
