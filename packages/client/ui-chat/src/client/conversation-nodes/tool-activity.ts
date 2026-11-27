/** Dedicated Tool Activity target backed by the same Tool lifecycle as Chat. */
import type { Context } from '@deepseek-ai/cordis'
import type { ConversationNodeDefinition, ConversationViewDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { ChatSnapshotBuilder } from './chat-snapshot-builder.ts'
import type { ChatSnapshot } from '../contract/snapshot.ts'
import { toolDefinition } from './tool.ts'

/** The Conversation View target and tab id for Tool Activity. */
export const TOOL_ACTIVITY_VIEW_ID = 'tool-activity'

/** The same Tool lifecycle, projected into its own target instead of Chat. */
export const toolActivityDefinition: ConversationNodeDefinition = {
  ...toolDefinition,
  // The engine keys Contexts by kind, not target: a separate kind keeps the
  // two projections independent instead of appending each event to one Context twice.
  kind: 'tool-activity',
  target: TOOL_ACTIVITY_VIEW_ID,
  buildViewNode: (context: Parameters<NonNullable<typeof toolDefinition.buildViewNode>>[0]) => {
    const node = toolDefinition.buildViewNode?.(context)
    return node === null || node === undefined ? null : { ...node, target: TOOL_ACTIVITY_VIEW_ID }
  },
}

/** Tool Activity uses the Chat snapshot machinery over only Tool nodes. */
export const toolActivityViewDefinition: ConversationViewDefinition = {
  target: TOOL_ACTIVITY_VIEW_ID,
  create: () => new ChatSnapshotBuilder(),
  isActive: (snapshot): boolean => (snapshot as ChatSnapshot).order.length > 0,
}

/**
 * Register the Tool Activity lifecycle and its incremental snapshot builder.
 * @param ctx - owning UI Conversation context.
 */
export function registerToolActivityConversationNodes(ctx: Context): void {
  const match = toolActivityDefinition.match.bind(toolActivityDefinition)
  ctx.uiConversation.events.register({
    ...toolActivityDefinition,
    match: {
      'assistant/live-chunk': match,
      'tool/call': match,
      'tool/result': match,
      'tool/ptc-dispatch-start': match,
      'tool/ptc-dispatch': match,
    },
  })
  ctx.uiConversation.views.register(toolActivityViewDefinition)
}
