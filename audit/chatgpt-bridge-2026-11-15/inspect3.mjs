import { CdpPage } from './cdp.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'
const page = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const bubbles = await readUserBubbles(page)
const responses = await readResponses(page)
console.log('user bubbles:', bubbles.length, '| responses:', responses.length)
for (const b of bubbles.slice(-3)) console.log('USER>>>', b.slice(0, 100).replace(/\n/g, ' '))
for (const r of responses.slice(-2)) console.log('ASST>>>', r.slice(0, 100).replace(/\n/g, ' '))
const comp = await page.evaluate(`(() => { const c = document.querySelector('[data-chatgpt-composer]'); const e = c?.querySelector('[contenteditable="true"]'); return { editorLen: e ? (e.textContent||'').length : -1, chips: c ? c.querySelectorAll('img').length : -1 } })()`)
console.log('composer:', JSON.stringify(comp))
await page.close()
process.exit(0)
