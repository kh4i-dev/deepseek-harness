// Dump composer buttons + file inputs to find the real attach affordance.
import { CdpPage, listPages } from './cdp.mjs'
import { CONVERSATION_ID } from './bridge.mjs'
const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no tab'); process.exit(1) }
const dump = await session.evaluate(`(() => {
  const c = document.querySelector('[data-chatgpt-composer]')
  if (!c) return { composer: false }
  const btns = [...c.querySelectorAll('button')].map((b) => ({ label: b.getAttribute('aria-label'), testid: b.getAttribute('data-testid'), cls: (b.className ?? '').toString().slice(0, 60) }))
  const inputs = [...document.querySelectorAll('input[type=file]')].map((i) => ({ accept: i.accept, multiple: i.multiple, inComposer: !!i.closest('[data-chatgpt-composer]'), parentCls: (i.parentElement?.className ?? '').toString().slice(0, 60) }))
  const allBtns = [...document.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label')).filter((l) => /attach|file|image|đính/i.test(l ?? ''))
  return { composer: true, btns, inputs, attachish: allBtns }
})()`)
console.log(JSON.stringify(dump, null, 1).slice(0, 3000))
session.close()
