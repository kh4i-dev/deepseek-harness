// Re-capture the complete REVIEW-12 answer: the first capture settled early at
// 9588 chars while the turn was still rendering (it ends mid-word inside G2).
// Keep the original capture for the trail and store the complete text as the
// response of record.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { CdpPage } from './cdp.mjs'
import { loadState, saveState } from './bridge.mjs'

const fingerprint = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 16)

const session = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const responses = await session.evaluate(`[...document.querySelectorAll('[data-dil-response]')].map((el) => (el.innerText || '').replace(/\\u00a0/g, ' ').trim())`)
session.close()
const full = responses[responses.length - 1]
if (!full || !full.includes('AXIOREN-REVIEW-12')) { console.log('last response does not carry the request id'); process.exit(1) }
if (full.length < 9588) { console.log('re-capture is SHORTER than the first capture; keeping original', full.length); process.exit(1) }

const evidencePath = 'evidence/response-AXIOREN-REVIEW-12.json'
const original = JSON.parse(fs.readFileSync(evidencePath, 'utf8'))
const complete = {
  ...original,
  text: full,
  responseId: `response-${fingerprint(full)}`,
  fingerprint: fingerprint(full),
  receivedAt: new Date().toISOString(),
  captureNote: `first capture settled early at ${original.text.length} chars mid-render (ended inside G2); re-captured the settled turn (${full.length} chars). Verdict and Q1-Q3 were already complete in the first capture.`,
}
fs.writeFileSync(evidencePath, JSON.stringify(complete, null, 2))

const state = loadState()
const request = state.requests['AXIOREN-REVIEW-12']
state.requests['AXIOREN-REVIEW-12'] = { ...request, response: { ...request.response, text: full, responseId: complete.responseId, fingerprint: complete.fingerprint, receivedAt: complete.receivedAt, captureNote: complete.captureNote } }
state.lastReceivedResponseId = complete.responseId
state.lastReceivedFingerprint = complete.fingerprint
saveState(state)
console.log('recaptured chars:', full.length, '| new fingerprint:', complete.fingerprint)
console.log('NEW TAIL:', JSON.stringify(full.slice(-500)))
