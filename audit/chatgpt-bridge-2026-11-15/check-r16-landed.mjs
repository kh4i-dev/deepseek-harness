// Did REVIEW-16 actually land? Read user bubbles + marker state on the conversation tab.
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readUserBubbles, readResponses } from './guard.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no reachable tab'); process.exit(1) }
const marker = 'AXIOREN-REVIEW-16'
for (let i = 0; i < 10; i += 1) {
  const snap = await observe(session, marker)
  const bubbles = await readUserBubbles(session)
  const withMarker = bubbles.filter((b) => b.includes(marker))
  console.log(`t=${i * 3}s bubbles=${bubbles.length} withMarker=${withMarker.length} markerInBody=${snap.bodyMarkerCount} editorLen=${(snap.editorText ?? '').length} stop=${!!snap.stopButton}`)
  if (withMarker.length >= 1) {
    console.log('LANDED. last user bubble tail:', withMarker[withMarker.length - 1].slice(-200))
    const responses = await readResponses(session)
    console.log('assistant turns:', responses.length, 'last tail:', (responses[responses.length - 1] ?? '').slice(-300))
    break
  }
  await delay(3000)
}
session.close()
process.exit(0)
