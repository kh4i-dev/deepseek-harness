/** Tool Activity: the Session's real Tool lifecycle without the conversation prose. */
import { useCallback, useMemo } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConversationLocationDataStore, ConversationTurnDataMap } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ChatNode, ChatNodeKind } from '../contract/chat-nodes.ts'
import type { ChatNodeHookContext, ChatNodeOwnerProps, ToolActivityViewSlotProps } from '../contract/slots.ts'
import type { FlowMotionRows } from './flow-motion.ts'
import { useFlowHidden } from './flow-motion.ts'
import { useChatViewport } from './use-chat-viewport.ts'
import css from './ToolActivityView.module.css'

interface ToolNodeProps extends Pick<ChatNodeOwnerProps, 'cwd' | 'openFile' | 'inspectCall' | 'inspectRequest' | 'forkAt' | 'loadImage'> {
  readonly node: ChatNode<'tool-call'>
  readonly motion: FlowMotionRows
  readonly renderSlot: ToolActivityViewSlotProps['renderSlot']
}

/** One Tool node with the same disclosure context as the Chat seat. */
function ToolNode({ node, motion, renderSlot, ...owner }: ToolNodeProps) {
  const disclosureReset = useMemo(() => createSnapshotStore(0), [])
  const turnData: ConversationLocationDataStore<ConversationTurnDataMap> | undefined =
    node.location.kind === 'turn' || node.location.kind === 'step' ? node.location.turn.data : undefined
  const useGroupAction = useCallback((hidden: boolean, reveal: () => void) => useFlowHidden(hidden, reveal, motion), [motion])
  const hookContext = useMemo<ChatNodeHookContext>(
    () => ({ turnData, disclosureReset, useGroupAction }), [turnData, disclosureReset, useGroupAction],
  )
  const ownerWithNode = useMemo(() => ({ ...owner, node }), [owner, node])
  return (
    <div role="listitem" data-tool-activity-call={node.data.root.callId}>
      {renderSlot('conversation.tool.activity.node', ownerWithNode, { entryKey: 'tool-call', hookContext })}
    </div>
  )
}

/**
 * Render Tool call rows through the Tool package's keyed Node seat.
 * The builder owns the data; this component only renders its ordered Nodes.
 */
export function ToolActivityView({
  useToolActivity, useSessions, renderSlot, sessionId, openFile, inspectCall, inspectRequest, forkAt, loadImage, t,
}: ToolActivityViewSlotProps) {
  const order = useToolActivity(snapshot => snapshot.order)
  const nodeStore = useToolActivity(snapshot => snapshot.nodes)
  const { viewport, listRef, columnRef } = useChatViewport()
  const cwd = useSessions(s => s.byId[sessionId]?.cwd)
  return (
    <section className={css.root} aria-label={t('toolActivity.ariaLabel')}>
      <header className={css.header}>
        <h2 className={css.title}>{t('toolActivity.title')}</h2>
        <span className={css.count}>{t('toolActivity.count', { count: order.length })}</span>
      </header>
      {order.length === 0 ? (
        <div className={css.empty} role="status">
          <h3>{t('toolActivity.empty.title')}</h3>
          <p>{t('toolActivity.empty.hint')}</p>
        </div>
      ) : (
        <div ref={listRef} className={css.scroll} data-tool-activity-scroll>
          <div ref={columnRef} className={css.column} role="list" aria-label={t('toolActivity.listLabel')}>
            {order.map((key) => {
              const node = nodeStore.get(key) as ChatNode<ChatNodeKind> | undefined
              if (node === undefined || node.kind !== 'tool-call') return null
              return (
                <ToolNode
                  key={key}
                  node={node}
                  motion={viewport.motion}
                  renderSlot={renderSlot}
                  cwd={cwd}
                  openFile={openFile}
                  inspectCall={inspectCall}
                  inspectRequest={inspectRequest}
                  forkAt={forkAt}
                  loadImage={loadImage}
                />
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
