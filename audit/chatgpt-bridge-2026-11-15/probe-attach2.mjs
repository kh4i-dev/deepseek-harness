// Probe: set a file on each composer file input, then dump document-wide
// attachment evidence (img count anywhere, attachment-ish nodes, input values).
import path from 'node:path'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { CONVERSATION_ID } from './bridge.mjs'
const IMG = path.resolve(import.meta.dirname, '../g4-preflight/g1-3-p3-resources.png')
const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no tab'); process.exit(1) }
const pre = await session.evaluate(`(() => ({ imgs: document.querySelectorAll('img').length }))()`)
console.log('pre imgs doc-wide:', JSON.stringify(pre))
const doc = await session.send('DOM.getDocument', { depth: 1, pierce: true })
const all = await session.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: '[data-chatgpt-composer] input[type=file]' })
console.log('file inputs found:', (all.nodeIds ?? []).length)
for (const nodeId of all.nodeIds ?? []) {
  const attrs = await session.send('DOM.getAttributes', { nodeId })
  const a = (attrs.attributes ?? []).join(' ')
  const accept = a.match(/accept="([^"]*)"/)?.[1] ?? ''
  const multiple = /\smultiple(\s|$|=)/.test(a)
  console.log('input accept=', JSON.stringify(accept), 'multiple=', multiple)
  await session.send('DOM.setFileInputFiles', { nodeId, files: [IMG] })
  await delay(5000)
  const post = await session.evaluate(`(() => {
    const c = document.querySelector('[data-chatgpt-composer]')
    return {
      imgsDoc: document.querySelectorAll('img').length,
      imgsComposer: c?.querySelectorAll('img').length ?? 0,
      attachNodes: document.querySelectorAll('[class*="ttach"], [data-testid*="ttach"]').length,
      fileNames: [...document.querySelectorAll('[class*="ile"], [data-testid*="ile"]')].map((e) => e.textContent?.slice(0, 40)).filter(Boolean).slice(0, 5),
    }
  })()`)
  console.log('after set =>', JSON.stringify(post))
}
session.close()
