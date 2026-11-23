// Reconcile state (REVIEW-16 landed via pointer sequence) and await the reply.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readResponses, readUserBubbles } from './guard.mjs'
import { loadState, saveState, CONVERSATION_ID } from './bridge.mjs'

const here = import.meta.dirname
const REQUEST_ID = 'AXIOREN-REVIEW-16'
const fingerprint = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 16)

const state = loadState()
const req = state.requests[REQUEST_ID]
if (!req) { console.log('no such request in state'); process.exit(1) }
if (req.status === 'answered') {
  console.log('already answered:', req.response.responseId)
  fs.writeFileSync(path.join(here, 'evidence', `response-${REQUEST_ID}.txt`), req.response.text)
  process.exit(0)
}
if (req.status !== 'sent') {
  // The guarded click no-oped but the pointer sequence landed (verified in DOM).
  state.requests[REQUEST_ID] = { ...req, status: 'sent', sentAt: new Date().toISOString(), submitPath: 'pointer-sequence-eval' }
  state.lastSentMessageId = `${REQUEST_ID}@landed`
  state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId: REQUEST_ID, at: new Date().toISOString() }
  state.bridgeStatus = 'AWAITING_RESPONSE'
  delete state.pendingRequests[REQUEST_ID]
  saveState(state)
  console.log('state reconciled to sent')
}

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('no reachable tab — will retry next round'); process.exit(3) }

const before = await observe(session, REQUEST_ID)
if ((before.bubblesWithMarker ?? 0) !== 1) {
  console.log(`MARKER_NOT_PRESENT: saw ${before.bubblesWithMarker}`)
  session.close(); process.exit(4)
}
const baselineResponses = await readResponses(session)
const baselineLast = baselineResponses[baselineResponses.length - 1] ?? ''
const processed = new Set(Object.values(state.requests ?? {}).map((r) => r?.response?.fingerprint).filter(Boolean))
const deadline = Date.now() + 300_000
let previous = ''
let stable = 0
let response = null
while (Date.now() < deadline) {
  const responses = await readResponses(session)
  const last = responses[responses.length - 1] ?? ''
  const strongEcho = last.trimStart().startsWith(REQUEST_ID) || last.includes(`Review ID: ${REQUEST_ID}`)
  const changedAfterSend = last !== '' && last !== baselineLast
  const attributed = (strongEcho || changedAfterSend) && !processed.has(fingerprint(last))
  if (attributed) {
    if (last === previous) stable += 1; else stable = 0
    previous = last
    const stillRunning = (await observe(session, REQUEST_ID)).stopButton !== null
    console.log(`candidate len=${last.length} stable=${stable} running=${stillRunning}`)
    if (stable >= 2 && !stillRunning && last.trim()) {
      response = {
        turnIndex: responses.length - 1,
        responseId: `response-${fingerprint(last)}`,
        fingerprint: fingerprint(last),
        text: last,
        attribution: strongEcho ? 'request-id-echo' : 'new-answer-after-send',
        echoesRequest: strongEcho,
        userBubbles: (await readUserBubbles(session)).length,
        receivedAt: new Date().toISOString(),
      }
      break
    }
  }
  await delay(3000)
}
session.close()
if (!response) { console.log('RESPONSE_TIMEOUT — stays sent/awaiting; do not resend'); process.exit(5) }
state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'answered', response }
state.lastReceivedResponseId = response.responseId
state.lastReceivedFingerprint = response.fingerprint
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: response.receivedAt }
state.bridgeStatus = 'RESPONSE_RECEIVED'
saveState(state)
fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
fs.writeFileSync(path.join(here, 'evidence', `response-${REQUEST_ID}.txt`), response.text)
console.log('=== RESPONSE', response.responseId, response.attribution, 'len', response.text.length, '===')
console.log(response.text.slice(0, 1500))
process.exit(0)
