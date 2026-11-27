// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ConversationViewDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { ConversationNodeAssembler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { ToolActivityView } from '../src/client/chat/ToolActivityView.tsx'
import { TOOL_ACTIVITY_VIEW_ID, toolActivityDefinition, toolActivityViewDefinition } from '../src/client/conversation-nodes/tool-activity.ts'
import { toolDefinition } from '../src/client/conversation-nodes/tool.ts'
import { ChatSnapshotBuilder } from '../src/client/conversation-nodes/chat-snapshot-builder.ts'
import type { ToolActivityViewSlotProps } from '../src/client/contract/slots.ts'
import type { ChatSnapshot } from '../src/client/contract/snapshot.ts'
import { en } from '../src/client/locale.ts'
import { installTurnNavigatorObserver } from './turn-navigator-fixture.ts'

const t = makeTranslate(en)

function toolSnapshot(): ChatSnapshot {
  const definitions = { entries: () => [toolDefinition, toolActivityDefinition], fallbackEntry: () => undefined }
  const views = { entries: () => [toolActivityViewDefinition] satisfies readonly ConversationViewDefinition[] }
  const assembler = new ConversationNodeAssembler(definitions, views)
  assembler.replaceWindow([
    { type: 'event', event: { seq: 1, time: 1, type: 'turn/start', data: { turn: 1 } } as never },
    { type: 'event', event: {
      seq: 2, time: 2, type: 'tool/call',
      data: { turn: 1, step: 1, callId: 'read-1', name: 'read', arguments: '{"file_path":"README.md"}' },
    } as never },
    { type: 'event', event: {
      seq: 3, time: 3, type: 'tool/result',
      data: {
        turn: 1, step: 1,
        message: {
          id: 'result-read-1', role: 'tool', source: { kind: 'tool', callId: 'read-1' },
          content: [{ type: 'text', text: 'contents' }], isError: false,
        },
      },
    } as never },
  ], false)
  assembler.activateTarget(TOOL_ACTIVITY_VIEW_ID)
  return assembler.snapshot(TOOL_ACTIVITY_VIEW_ID) as ChatSnapshot
}

function viewProps(snapshot: ChatSnapshot, onFlow = vi.fn((_slot: string, _owner: { node?: { kind: string; key: string } }) => null)) {
  return {
    useToolActivity: (selector: (snapshot: ChatSnapshot) => unknown) => selector(snapshot),
    useSessions: (selector: (snapshot: { byId: Record<string, { cwd: string }> }) => unknown) => selector({ byId: { s1: { cwd: 'E:/repo' } } }),
    renderSlot: onFlow,
    sessionId: 's1',
    openFile: vi.fn(),
    inspectCall: vi.fn(),
    forkAt: vi.fn(),
    loadImage: vi.fn(),
    t,
  } as ToolActivityViewSlotProps
}

describe('ToolActivityView', () => {
  beforeEach(() => { installTurnNavigatorObserver() })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('passes the real Tool nodes to the shared Chat flow', () => {
    const onFlow = vi.fn((_slot: string, _owner: { node?: { kind: string; key: string } }) => null)
    render(<ToolActivityView {...viewProps(toolSnapshot(), onFlow)} />)

    expect(screen.getByRole('heading', { name: 'Tool activity' })).toBeTruthy()
    expect(screen.getByText('1 calls')).toBeTruthy()
    expect(onFlow).toHaveBeenCalledOnce()
    const [slot, owner] = onFlow.mock.calls[0]!
    expect(slot).toBe('conversation.tool.activity.node')
    expect(owner.node).toMatchObject({ kind: 'tool-call', key: '13:tool-activityread-1' })
  })

  it('renders an actionable empty state instead of a blank canvas', () => {
    const onFlow = vi.fn((_slot: string, _owner: { node?: { kind: string; key: string } }) => null)
    render(<ToolActivityView {...viewProps(new ChatSnapshotBuilder().empty, onFlow)} />)

    expect(screen.getByRole('heading', { name: 'No tool activity yet' })).toBeTruthy()
    expect(screen.getByText(/Run a goal or send a prompt that uses tools/)).toBeTruthy()
    expect(onFlow).not.toHaveBeenCalled()
  })
})
