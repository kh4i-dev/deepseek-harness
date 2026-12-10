// Save the completed final-review reply as durable evidence. The reply node
// holds 6622 chars; attribution is by content (the R82 body omitted the
// literal request id — correlation-unknown per the sent-once rule).
import { writeFileSync, appendFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attach } from './bridge.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { session } = await attach()
const text = await session.evaluate(`(() => {
  const last = [...document.querySelectorAll('[data-dil-response]')].at(-1)
  return last ? last.innerText : ''
})()`)
session.close()
if (!text || text.length < 100) throw new Error(`reply text too short: ${text.length}`)

const header = `# FINAL REVIEW — ChatGPT reply to AXIOREN-FINAL-INDEPENDENT-REVIEW\n# Sent: 2026-11-26 ~01:07 (+07) as AXIOREN-REVIEW-82 (body omitted the literal request id → submitted: 'unknown' per sent-once rule; attributed by content; NO retry)\n# Received: ${new Date().toISOString()}\n\n`
writeFileSync(join(here, 'evidence', 'response-AXIOREN-FINAL-INDEPENDENT-REVIEW.txt'), header + text + '\n')
console.log(`saved ${text.length} chars to evidence/response-AXIOREN-FINAL-INDEPENDENT-REVIEW.txt`)
console.log('--- head ---')
console.log(text.slice(0, 900))
