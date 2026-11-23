// Re-capture the complete REVIEW-11 answer: the send-time capture froze at
// 5819 chars while the rendered turn later settled at its full length. Keep
// the original capture for the trail and store the complete text as the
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
if (!full || full.length < 6000) { console.log('unexpected last response length', full?.length); process.exit(1) }
if (!full.includes('AXIOREN-REVIEW-11')) { console.log('last response does not carry the request id'); process.exit(1) }

const evidencePath = 'evidence/response-AXIOREN-REVIEW-11.json'
const original = JSON.parse(fs.readFileSync(evidencePath, 'utf8'))
const complete = {
  ...original,
  text: full,
  responseId: `response-${fingerprint(full)}`,
  fingerprint: fingerprint(full),
  receivedAt: new Date().toISOString(),
  captureNote: `send-time capture froze at ${original.text.length} chars mid-render; re-captured the settled turn (${full.length} chars). Verdict and Q1-Q3 were already complete in the first capture.`,
}
fs.writeFileSync(evidencePath, JSON.stringify(complete, null, 2))

const state = loadState()
const request = state.requests['AXIOREN-REVIEW-11']
state.requests['AXIOREN-REVIEW-11'] = { ...request, response: { ...request.response, text: full, responseId: complete.responseId, fingerprint: complete.fingerprint, receivedAt: complete.receivedAt, captureNote: complete.captureNote } }
state.lastReceivedResponseId = complete.responseId
state.lastReceivedFingerprint = complete.fingerprint
saveState(state)
console.log('recaptured chars:', full.length, '| new fingerprint:', complete.fingerprint)
console.log('NEW TAIL:', JSON.stringify(full.slice(-400)))
