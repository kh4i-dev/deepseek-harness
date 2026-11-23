// Safety utility: clear the conversation composer and prove it is empty.
// Tries several editor-native strategies because a long ProseMirror document
// does not always respond to a plain Ctrl+A / Delete key pair.
import { CdpPage, delay } from './cdp.mjs'
import { observe } from './guard.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const COMPOSER = '[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'
const session = await CdpPage.attach(CONVERSATION_ID)
const before = await observe(session, null)
const attempts = []

const remaining = async () => ((await observe(session, null)).editorText ?? '').trim().length
attempts.push({ step: 'initial', remaining: await remaining() })

if (await remaining() > 0) {
  await session.clickSelector(COMPOSER)
  await delay(150)

  // 1) editing commands through the input domain
  await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2, commands: ['selectAll'] })
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 })
  await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46, commands: ['deleteBackward'] })
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
  await delay(400)
  attempts.push({ step: 'input-commands', remaining: await remaining() })
}

if (await remaining() > 0) {
  // 2) document.execCommand inside the editor
  await session.evaluate(`(() => {
    const editor = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    editor?.focus()
    document.execCommand('selectAll', false, null)
    document.execCommand('delete', false, null)
    return true
  })()`)
  await delay(400)
  attempts.push({ step: 'execCommand', remaining: await remaining() })
}

if (await remaining() > 0) {
  // 3) select the editor contents through the DOM range API, then insert nothing
  await session.evaluate(`(() => {
    const editor = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    if (!editor) return false
    editor.focus()
    const range = document.createRange()
    range.selectNodeContents(editor)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    return String(selection).length
  })()`)
  await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
  await delay(500)
  attempts.push({ step: 'range-selection', remaining: await remaining() })
}

const after = await observe(session, null)
console.log(JSON.stringify({
  clearedLength: (before.editorText ?? '').trim().length,
  attempts,
  emptyNow: (after.editorText ?? '').trim() === '',
  leftoverHead: (after.editorText ?? '').trim().slice(0, 80),
  userBubbleCount: after.userBubbleCount,
  nothingSent: after.userBubbleCount === before.userBubbleCount,
}, null, 2))
session.close()
