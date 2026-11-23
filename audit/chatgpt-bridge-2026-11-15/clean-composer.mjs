// Remove all attachment chips from the composer (probe left duplicates).
import { CdpPage, listPages } from './cdp.mjs'
import { CONVERSATION_ID } from './bridge.mjs'
const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no tab'); process.exit(1) }
for (let i = 0; i < 10; i += 1) {
  const n = await session.evaluate(`(() => {
    const c = document.querySelector('[data-chatgpt-composer]')
    if (!c) return -1
    const before = c.querySelectorAll('img').length
    const btns = [...c.querySelectorAll('button')].filter((b) => /remove|xoá|xóa|delete/i.test(b.getAttribute('aria-label') ?? ''))
    btns.forEach((b) => b.click())
    return before
  })()`)
  console.log('pass', i, 'imgs before:', n)
  await new Promise((r) => setTimeout(r, 800))
  const now = await session.evaluate(`(() => document.querySelector('[data-chatgpt-composer]')?.querySelectorAll('img').length ?? 0)()`)
  if (now === 0) { console.log('composer clean'); break }
}
session.close()
