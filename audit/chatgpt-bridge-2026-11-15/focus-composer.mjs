// Recovery for CANVAS_FOCUSED: move focus back to the conversation composer
// WITHOUT touching the writing block, then prove the state before a retry.
// This mirrors the E6 probe's composerRestored/writingBlockUntouched outcome.
import { attach } from './bridge.mjs'
import { observe } from './guard.mjs'
import { delay } from './cdp.mjs'

const { session } = await attach()
try {
  const before = await observe(session, null)
  console.log('BEFORE:', JSON.stringify({
    href: before.href,
    composerPresent: before.composerPresent,
    editorInsideWritingBlock: before.editorInsideWritingBlock,
    activeIsInsideWritingBlock: before.activeIsInsideWritingBlock,
    editorText: JSON.stringify(before.editorText),
  }))
  if (!before.composerPresent) throw new Error('composer not present; refusing to act')
  // Focus the composer editor only — no typing, no clearing, no Canvas writes.
  const focused = await session.evaluate(`(() => {
    const editor = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    if (!editor) return false
    editor.focus()
    return document.activeElement === editor
  })()`)
  await delay(300)
  const after = await observe(session, null)
  const state = {
    focused,
    activeIsInsideWritingBlock: after.activeIsInsideWritingBlock,
    editorInsideWritingBlock: after.editorInsideWritingBlock,
    composerEmpty: String(after.editorText ?? '').trim() === '',
    writingSurfaceCount: after.writingSurfaceCount,
  }
  console.log('AFTER:', JSON.stringify(state))
  if (!focused || after.activeIsInsideWritingBlock) throw new Error('focus recovery did not land on the composer; refusing to send')
  console.log('RECOVERY-OK — composer focused, writing block untouched')
} finally {
  session.close()
}
