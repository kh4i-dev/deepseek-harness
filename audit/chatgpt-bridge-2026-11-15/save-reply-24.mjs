import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { CdpPage } from './cdp.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'

const REQUEST_ID = 'AXIOREN-REVIEW-24'
const page = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const deadline = Date.now() + 180_000
let responses = []
while (Date.now() < deadline) {
  responses = await readResponses(page)
  const reply = responses.find((r) => r.includes('REVIEW-24'))
  const stopPresent = await page.evaluate(`[...document.querySelectorAll('button')].some(b => /stop generating|dừng/i.test(b.getAttribute('aria-label') || ''))`)
  if (reply && !stopPresent) break
  await new Promise((r) => setTimeout(r, 3000))
}
const reply = responses.filter((r) => r.includes('REVIEW-24')).pop() ?? responses[responses.length - 1]
const id = createHash('sha256').update(REQUEST_ID).digest('hex').slice(0, 16)
fs.writeFileSync(`evidence/response-${id}.txt`, `request: ${REQUEST_ID}\nresponse-id: response-${id}\nsaved-at: ${new Date().toISOString()}\n\n${reply}\n`)
console.log('saved', `evidence/response-${id}.txt`, 'chars:', reply.length)
const statePath = 'state/bridge-state.json'
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
state.lastSentMessageId = `${REQUEST_ID}@landed`
state.lastReceivedResponseId = `response-${id}`
state.lastReceivedFingerprint = id
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: new Date().toISOString() }
fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')
console.log('state updated')
await page.close()
process.exit(0)
