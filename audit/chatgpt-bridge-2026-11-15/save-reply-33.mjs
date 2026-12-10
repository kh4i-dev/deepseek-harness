// Save the REVIEW-29 reply that landed (the sender's marker check mis-fired on
// markdown-stripped hyphens; inspect3 confirmed the user bubble + assistant
// response exist). Idempotent: skips when the evidence file already exists.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { readResponses } from './guard.mjs'
import { loadState, saveState, CONVERSATION_ID } from './bridge.mjs'

const REQUEST_ID = 'AXIOREN-REVIEW-33'
const here = import.meta.dirname
const responseId = `response-${createHash('sha256').update(REQUEST_ID).digest('hex').slice(0, 16)}`
const outFile = path.join(here, 'evidence', `${responseId}.txt`)
if (fs.existsSync(outFile)) { console.log('already saved:', responseId); process.exit(0) }

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('BLOCKER: no conversation tab'); process.exit(3) }

// Wait for the assistant answer to stop growing.
let last = ''
let stable = 0
let text = ''
for (let i = 0; i < 60; i += 1) {
  const responses = await readResponses(session)
  const candidate = responses[responses.length - 1] ?? ''
  if (candidate.includes('REVIEW-33') && candidate !== last) { last = candidate; stable = 0 } else if (candidate === last) stable += 1
  text = candidate
  const stop = (await session.evaluate(`(() => !!document.querySelector('[data-testid="stop-button"]'))()`))
  if (stable >= 3 && !stop) break
  await delay(3000)
}
session.close()
if (!text.includes('REVIEW-33')) { console.log('no REVIEW-33 response found'); process.exit(4) }

fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
fs.writeFileSync(outFile, text)
const fingerprint = createHash('sha256').update(text).digest('hex').slice(0, 16)
const state = loadState()
state.requests[REQUEST_ID] = {
  ...(state.requests[REQUEST_ID] ?? {}),
  status: 'answered',
  response: { responseId, fingerprint, text, attribution: 'new-answer-after-send', receivedAt: new Date().toISOString() },
}
state.lastReceivedResponseId = responseId
state.lastReceivedFingerprint = fingerprint
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: new Date().toISOString() }
state.bridgeStatus = 'RESPONSE_RECEIVED'
saveState(state)
console.log('saved', responseId, 'len', text.length)
console.log(text.slice(0, 1200))
