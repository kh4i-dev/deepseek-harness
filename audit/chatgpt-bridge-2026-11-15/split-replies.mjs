// Save EVERY assistant response node to its own evidence file — restores the
// first final-review verdict that the single-file save overwrote.
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attach } from './bridge.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { session } = await attach()
const texts = await session.evaluate(`(() => [...document.querySelectorAll('[data-dil-response]')].map((el) => el.innerText))()`)
session.close()

const names = [
  'response-AXIOREN-REVIEW-82-final-handoff-verdict.txt',
  'response-AXIOREN-REVIEW-86-evidence-bundle-verdict.txt',
]
console.log(`response nodes: ${texts.length}`)
// The last node is the newest (evidence-bundle audit); the one before it is
// the final-handoff verdict. Map from the end so older turns stay untouched.
if (texts.length >= 2) {
  writeFileSync(join(here, 'evidence', 'response-AXIOREN-FINAL-INDEPENDENT-REVIEW.txt'),
    `# FINAL REVIEW — ChatGPT reply to AXIOREN-FINAL-INDEPENDENT-REVIEW (received 2026-11-26 ~01:23 +07)\n\n${texts.at(-2)}\n`)
  console.log(`restored final-handoff verdict: ${texts.at(-2).length} chars`)
}
if (texts.length >= 1) {
  writeFileSync(join(here, 'evidence', 'response-AXIOREN-REVIEW-86-evidence-bundle-verdict.txt'),
    `# F1–F5 EVIDENCE AUDIT — ChatGPT reply to the evidence bundle (received 2026-11-26 ~10:4x +07; attributed by content)\n\n${texts.at(-1)}\n`)
  console.log(`saved evidence-bundle verdict: ${texts.at(-1).length} chars`)
}
for (const [i, t] of texts.entries()) console.log(`node ${i}: ${t.length} chars, head: ${t.slice(0, 60).replace(/\n/g, ' | ')}`)
