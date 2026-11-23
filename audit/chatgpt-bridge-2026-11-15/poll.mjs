// Poll the conversation for turns we have not seen yet: new owner instructions
// and new ChatGPT answers. Read-only apart from advancing the seen markers.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { CdpPage } from './cdp.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'
import { CONVERSATION_ID, loadState, saveState } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const fp = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 16)

const state = loadState()
state.seen = state.seen ?? { ownerMessages: {}, responses: {} }

const session = await CdpPage.attach(CONVERSATION_ID)
try {
  const bubbles = await readUserBubbles(session)
  const responses = await readResponses(session)

  const newOwnerMessages = []
  for (const [index, text] of bubbles.entries()) {
    const id = fp(text)
    if (state.seen.ownerMessages[id]) continue
    state.seen.ownerMessages[id] = { at: new Date().toISOString(), index, length: text.length }
    // Our own requests are marked; anything else is an owner instruction.
    if (!text.includes('AXIOREN-REVIEW request')) newOwnerMessages.push({ index, text })
  }

  const newResponses = []
  for (const [index, text] of responses.entries()) {
    const id = fp(text)
    if (state.seen.responses[id]) continue
    state.seen.responses[id] = { at: new Date().toISOString(), index, length: text.length }
    newResponses.push({ index, id, text })
  }

  saveState(state)

  const out = {
    at: new Date().toISOString(),
    conversationId: CONVERSATION_ID,
    counts: { userBubbles: bubbles.length, responses: responses.length },
    newOwnerMessageCount: newOwnerMessages.length,
    newResponseCount: newResponses.length,
    newOwnerMessages: newOwnerMessages.map((m) => ({ index: m.index, text: m.text })),
    newResponses: newResponses.map((r) => ({ index: r.index, id: r.id, head: r.text.slice(0, 400), length: r.text.length })),
    latestOwnerMessage: bubbles.length ? bubbles[bubbles.length - 1] : null,
  }
  fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
  fs.writeFileSync(path.join(here, 'evidence', 'poll-latest.json'), JSON.stringify(out, null, 2))
  console.log(JSON.stringify(out, null, 2))
} finally {
  session.close()
}
