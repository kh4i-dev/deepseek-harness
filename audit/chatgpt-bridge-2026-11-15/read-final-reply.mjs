// Read the conversation tail after the final handoff send (R82 submitted with
// correlation unknown — the body omitted the literal request id). Attribution
// is by content: the reply to the handoff will reference its substance.
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attach } from './bridge.mjs'
import { readUserBubbles, readResponses } from './guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { session } = await attach()
try {
  const bubbles = await readUserBubbles(session)
  const responses = await readResponses(session)
  console.log(`user bubbles: ${bubbles.length}; responses: ${responses.length}`)
  console.log(`last user bubble head: ${(bubbles.at(-1) ?? '').slice(0, 150).replace(/\n/g, ' | ')}`)
  const last = responses.at(-1) ?? {}
  console.log(`last response head: ${(last.text ?? '').slice(0, 300).replace(/\n/g, ' | ')}`)
  writeFileSync(join(here, 'evidence', 'response-final-handoff.txt'),
    `# Final handoff reply (attributed by content — R82 submitted with the body omitting the literal request id; no retry per sent-once rule)\n\n`
    + `last user bubble head:\n${(bubbles.at(-1) ?? '').slice(0, 400)}\n\n`
    + `last assistant response:\n${last.text ?? ''}\n`)
  console.log(`saved: evidence/response-final-handoff.txt`)
} finally {
  session.close()
}
