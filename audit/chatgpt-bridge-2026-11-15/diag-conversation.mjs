// Diagnose: is REVIEW-8 present exactly once, and is there a reply after it?
import { createHash } from 'node:crypto'
import { attach } from './bridge.mjs'
import { observe, readUserBubbles, readResponses } from './guard.mjs'

const fp = (v) => createHash('sha256').update(String(v), 'utf8').digest('hex').slice(0, 16)

const { session } = await attach()
try {
  const snap = await observe(session, 'AXIOREN-REVIEW-8')
  console.log('SNAP:', JSON.stringify({
    href: snap.href,
    markerBubbles: snap.bubblesWithMarker,
    userBubbles: snap.userBubbleCount,
    sendButton: snap.sendButton !== null,
    stopButton: snap.stopButton !== null,
    composerEmpty: String(snap.editorText ?? '').trim() === '',
  }))
  const bubbles = await readUserBubbles(session)
  console.log('LAST USER BUBBLE (tail 300):', JSON.stringify(String(bubbles.at(-1) ?? '').slice(-300)))
  const responses = await readResponses(session)
  console.log('response count:', responses.length)
  const last = String(responses.at(-1) ?? '')
  console.log('LAST RESPONSE (head 300):', JSON.stringify(last.slice(0, 300)))
  console.log('LAST RESPONSE mentions REVIEW-8:', last.includes('AXIOREN-REVIEW-8'))
  console.log('last response fingerprint:', fp(last))
} finally {
  session.close()
}
