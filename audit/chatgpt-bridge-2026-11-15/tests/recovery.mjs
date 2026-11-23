// E5 — recovery. Reload the tab and drop the CDP connection, then prove that
// reconnecting cannot duplicate a message, lose the pending review, or restart a
// task that already ran.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CdpPage, delay } from '../cdp.mjs'
import { observe } from '../guard.mjs'
import { CONVERSATION_ID, STATE_PATH, loadState, sendReview } from '../bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const CHECKPOINT = path.join(here, '..', 'evidence', 'e5-recovery.json')
const result = { at: new Date().toISOString(), conversationId: CONVERSATION_ID, steps: [] }
const step = (name, data) => { result.steps.push({ name, ...data }); return data }

const answeredId = Object.entries(loadState().requests).find(([, r]) => r.status === 'answered')?.[0] ?? null
result.answeredRequestId = answeredId
const stateBefore = loadState()

// 1) baseline observation on a fresh connection
let session = await CdpPage.attach(CONVERSATION_ID)
const base = await observe(session, answeredId)
step('before_reload', {
  markerOccurrences: base.bodyMarkerCount,
  bubblesWithMarker: base.bubblesWithMarker,
  userBubbles: base.userBubbleCount,
})

// 2) real page reload, then a hard disconnect without closing cleanly
await session.send('Page.enable', {})
await session.send('Page.reload', { ignoreCache: false })
step('reload_dispatched', { markerAtDispatch: base.bodyMarkerCount })
session.close()
await delay(500)

// 3) a stale session must fail rather than silently succeed
let staleFailed = false
try { await session.evaluate('1 + 1') } catch { staleFailed = true }
step('stale_session_rejected', { failed: staleFailed })

// 4) reconnect and reconcile
await delay(6000)
session = await CdpPage.attach(CONVERSATION_ID)
const afterReload = await observe(session, answeredId)
step('after_reconnect', {
  url: afterReload.href,
  stillExactConversation: String(afterReload.href).includes(`/c/${CONVERSATION_ID}`),
  markerOccurrences: afterReload.bodyMarkerCount,
  bubblesWithMarker: afterReload.bubblesWithMarker,
  composerEmpty: (afterReload.editorText ?? '').trim() === '',
  userBubbles: afterReload.userBubbleCount,
})

// 5) replaying the answered request must be refused from durable state, without touching the browser
let duplicateRefusal = null
try {
  await sendReview({ requestId: answeredId, body: 'replay after reconnect must never send again' })
  duplicateRefusal = { refused: false, note: 'replay was allowed' }
} catch (error) {
  duplicateRefusal = { refused: true, code: error.code ?? error.name }
}
step('replay_after_reconnect', duplicateRefusal)

const afterReplay = await observe(session, answeredId)
step('after_replay_attempt', {
  markerOccurrences: afterReplay.bodyMarkerCount,
  bubblesWithMarker: afterReplay.bubblesWithMarker,
  userBubbles: afterReplay.userBubbleCount,
})

const stateAfter = loadState()
// The assistant answer quotes the request id back, so a raw body-text count is
// not the invariant. "Sent exactly once" means the id appears in exactly one
// user turn, which survives both reload and virtualization.
result.verdict = {
  noDuplicateMessage: afterReplay.bubblesWithMarker === 1 && afterReload.bubblesWithMarker === 1,
  markerStillOneUserTurn: afterReplay.bubblesWithMarker,
  bodyMarkerOccurrencesIncludesReplyEchoes: afterReplay.bodyMarkerCount,
  pendingReviewPreserved: answeredId !== null && stateAfter.requests[answeredId]?.status === 'answered',
  responseFingerprintStable: stateAfter.requests[answeredId]?.response?.fingerprint === stateBefore.requests[answeredId]?.response?.fingerprint,
  noDuplicateTask: Object.keys(stateAfter.requests).length === Object.keys(stateBefore.requests).length,
  bridgeStillUsable: String(afterReload.href).includes(`/c/${CONVERSATION_ID}`),
  composerClean: (afterReload.editorText ?? '').trim() === '',
}
fs.writeFileSync(CHECKPOINT, JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
session.close()
