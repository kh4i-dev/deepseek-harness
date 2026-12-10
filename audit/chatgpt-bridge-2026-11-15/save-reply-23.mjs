import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { CdpPage } from './cdp.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'

const REQUEST_ID = 'AXIOREN-REVIEW-23'
const page = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
// wait for a response that echoes the request id marker
const deadline = Date.now() + 120_000
let responses = []
let bubbles = []
while (Date.now() < deadline) {
  bubbles = await readUserBubbles(page)
  responses = await readResponses(page)
  const markerInUser = bubbles.some((b) => b.replace(/[#*\s-]/g, '').includes(REQUEST_ID.replace(/-/g, '')))
  const reply = responses.find((r) => r.includes(REQUEST_ID) || r.toUpperCase().includes('REVIEW-23'))
  if (markerInUser && reply && !/stop/i.test('')) {
    const stopPresent = await page.evaluate(`[...document.querySelectorAll('button')].some(b => /stop generating|dừng/i.test(b.getAttribute('aria-label') || ''))`)
    if (!stopPresent) break
  }
  await new Promise((r) => setTimeout(r, 3000))
}
const reply = responses.filter((r) => r.includes('REVIEW-23')).pop() ?? responses[responses.length - 1]
const id = createHash('sha256').update(REQUEST_ID).digest('hex').slice(0, 16)
const out = `evidence/response-${id}.txt`
fs.writeFileSync(out, `request: ${REQUEST_ID}\nresponse-id: response-${id}\nsaved-at: ${new Date().toISOString()}\nuser-bubbles: ${bubbles.length}\n\n${reply}\n`)
console.log('saved', out, 'reply chars:', reply.length)
console.log(reply.slice(0, 400))
// update bridge state
const statePath = 'state/bridge-state.json'
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
state.lastSentMessageId = `${REQUEST_ID}@landed`
state.lastReceivedResponseId = `response-${id}`
state.lastReceivedFingerprint = id
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: new Date().toISOString() }
delete state.pendingRequests?.[REQUEST_ID]
fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')
console.log('state updated')
await page.close()
process.exit(0)
