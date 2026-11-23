// Print the newest assistant answer and the newest owner message in full.
import { CdpPage } from './cdp.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const session = await CdpPage.attach(CONVERSATION_ID)
try {
  const bubbles = await readUserBubbles(session)
  const responses = await readResponses(session)
  console.log('===== NEWEST OWNER MESSAGE =====')
  console.log(bubbles[bubbles.length - 1] ?? '(none)')
  console.log('\n===== NEWEST ASSISTANT ANSWER =====')
  console.log(responses[responses.length - 1] ?? '(none)')
} finally {
  session.close()
}
