// Diagnose why insertText landed nothing: observe the composer, click it,
// check document.activeElement, insert a probe string, read back, clear.
import { CdpPage, delay } from './cdp.mjs'
import { observe, clearComposer, normalize } from './guard.mjs'

const CONVERSATION = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const session = await CdpPage.attach(CONVERSATION)
console.log('attached:', JSON.stringify(session.info))

const before = await observe(session, null)
console.log('BEFORE', JSON.stringify({ href: before.href, composerPresent: before.composerPresent, editorPresent: before.editorPresent, ariaLabel: before.editorAriaLabel, rect: before.editorRect, text: (before.editorText ?? '').slice(0, 60), buttons: before.buttons.map(b => b.ariaLabel) }))

await session.clickSelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
await delay(300)
const focus = await session.evaluate(`(() => ({
  active: document.activeElement ? (document.activeElement.tagName + '/' + (document.activeElement.getAttribute('aria-label') ?? '') + '/' + (document.activeElement.getAttribute('contenteditable') ?? '')) : null,
  inside: Boolean(document.activeElement?.closest?.('[data-chatgpt-composer]')),
  isComposing: document.activeElement?.isContentEditable ?? null,
}))()`)
console.log('AFTER CLICK', JSON.stringify(focus))

await session.insertText('bridge-probe-1')
await delay(500)
const after = await observe(session, null)
console.log('AFTER INSERT', JSON.stringify({ len: (after.editorText ?? '').length, head: (after.editorText ?? '').slice(0, 60), sendButton: after.sendButton?.ariaLabel ?? null, sendDisabled: after.sendButton ? (after.sendButton.disabled || after.sendButton.ariaDisabled === 'true') : null }))
const cleared = await clearComposer(session)
console.log('CLEARED:', cleared, '| remaining:', (await observe(session, null)).editorText)
session.close()
process.exit(0)
