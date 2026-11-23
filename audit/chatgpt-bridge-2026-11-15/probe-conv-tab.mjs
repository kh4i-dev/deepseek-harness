// Probe the conversation tabs on :9223 — pick the VISIBLE one, dump guard state
// and the file-input situation for attachments.
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe } from './guard.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
console.log('conversation tabs:', pages.map((p) => p.id))

async function visibilityOf(p) {
  let s = null
  try {
    s = await CdpPage.attachPage(p)
    return await s.evaluate('document.visibilityState')
  } catch (e) {
    return `unreachable: ${e.message}`
  } finally {
    s?.close()
  }
}

// CDP works on hidden tabs too — pick the FIRST REACHABLE conversation tab.
let chosen = null
for (const p of pages) {
  const vis = await visibilityOf(p)
  console.log('tab', p.id, 'visibility:', vis)
  if (!vis.startsWith('unreachable')) { chosen = p; break }
}
if (!chosen) { console.log('NO USABLE TAB — blocker'); process.exit(1) }
const session = await CdpPage.attachPage(chosen)
console.log('chosen tab:', chosen.id)

// Dismiss any blocking dialog (Preview Notice) first.
for (let i = 0; i < 8; i += 1) {
  const dismissed = await session.evaluate(`(() => {
    const dlg = document.querySelector('[role="dialog"]')
    if (!dlg) return false
    const btn = [...dlg.querySelectorAll('button')].find((b) => /continue|tiếp tục/i.test(b.textContent ?? ''))
    if (btn) { btn.click(); return true }
    return false
  })()`)
  if (!dismissed) break
  await delay(1200)
}

const snap = await observe(session, null)
console.log('observe:', JSON.stringify({
  href: snap.href, title: snap.title, composerPresent: snap.composerPresent,
  editorText: (snap.editorText ?? '').slice(0, 80), editorTextLen: (snap.editorText ?? '').length,
  userBubbleCount: snap.userBubbleCount, sendButton: snap.sendButton, stopButton: snap.stopButton,
  writingSurfaceCount: snap.writingSurfaceCount,
}, null, 1))

const inputs = await session.evaluate(`[...document.querySelectorAll('input[type=file]')].map((i) => ({
  accept: i.accept, multiple: i.multiple, inComposer: !!i.closest('[data-chatgpt-composer]'),
  parentTag: i.parentElement?.tagName, cls: (i.parentElement?.className ?? '').toString().slice(0, 60),
}))`)
console.log('file inputs:', JSON.stringify(inputs, null, 1))

// Attach buttons visible in the composer footer.
const attachBtns = await session.evaluate(`(() => {
  const c = document.querySelector('[data-chatgpt-composer]')
  const footer = c?.closest('[class*="ComposerLayoutFooter"]') ?? c
  return [...(footer?.querySelectorAll('button') ?? [])].map((b) => ({ aria: b.getAttribute('aria-label'), testid: b.getAttribute('data-testid') }))
})()`)
console.log('footer buttons:', JSON.stringify(attachBtns))
session.close()
process.exit(0)
