// Send the armed composer via evaluate-dispatched full pointer sequence.
// Works on a hidden tab because everything goes through Runtime.evaluate.
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readUserBubbles } from './guard.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const MARKER = 'AXIOREN-REVIEW-16'
const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no reachable tab'); process.exit(1) }

// 1. Find the composer editor that holds the payload and focus it.
const focused = await session.evaluate(`(() => {
  const editors = [...document.querySelectorAll('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')]
  const target = editors.find((c) => (c.textContent ?? '').length > 500) ?? editors[0]
  if (!target) return null
  target.focus()
  return { len: (target.textContent ?? '').length }
})()`)
console.log('focused composer:', JSON.stringify(focused))
if (!focused) { session.close(); process.exit(1) }
await delay(600)

// 2. Find the enabled send button in the composer footer and dispatch the FULL sequence.
const seq = await session.evaluate(`(() => {
  const c = document.querySelector('[data-chatgpt-composer]')
  const footer = c?.closest('[class*="ComposerLayoutFooter"]') ?? c
  const btns = [...(footer?.querySelectorAll('button') ?? [])]
  const btn = btns.find((b) => /^(send|gửi)$/i.test(b.getAttribute('aria-label') ?? '') && !b.disabled && b.getAttribute('aria-disabled') !== 'true')
    ?? btns[btns.length - 1]
  if (!btn) return null
  const r = btn.getBoundingClientRect()
  const opts = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  btn.dispatchEvent(new PointerEvent('pointerover', opts))
  btn.dispatchEvent(new PointerEvent('pointerenter', opts))
  btn.dispatchEvent(new MouseEvent('mouseover', opts))
  btn.dispatchEvent(new PointerEvent('pointerdown', opts))
  btn.dispatchEvent(new MouseEvent('mousedown', opts))
  btn.dispatchEvent(new PointerEvent('pointerup', opts))
  btn.dispatchEvent(new MouseEvent('mouseup', opts))
  btn.dispatchEvent(new MouseEvent('click', opts))
  return { aria: btn.getAttribute('aria-label'), testid: btn.getAttribute('data-testid') }
})()`)
console.log('pointer sequence on:', JSON.stringify(seq))

// 3. Verify the turn landed exactly once and the composer released.
let landed = false
for (let i = 0; i < 15; i += 1) {
  await delay(2000)
  const snap = await observe(session, MARKER)
  const bubbles = await readUserBubbles(session)
  const withMarker = bubbles.filter((b) => b.includes(MARKER)).length
  console.log(`t=${(i + 1) * 2}s bubbles=${bubbles.length} withMarker=${withMarker} editorLen=${(snap.editorText ?? '').length} stop=${!!snap.stopButton}`)
  if (withMarker === 1 && (snap.editorText ?? '').trim() === '') { landed = true; break }
}
console.log(landed ? 'LANDED ✓' : 'NOT LANDED ✗')
session.close()
process.exit(landed ? 0 : 2)
