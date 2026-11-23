// Due diligence: is the captured REVIEW-11 response complete, or did
// virtualization clip the tail of the last assistant turn?
import { CdpPage } from './cdp.mjs'

const session = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const lengths = await session.evaluate(`[...document.querySelectorAll('[data-dil-response]')].map((el) => (el.innerText || '').length)`)
console.log('response lengths:', JSON.stringify(lengths))
const tail = await session.evaluate(`([...document.querySelectorAll('[data-dil-response]')].pop()?.innerText || '').slice(-600)`)
console.log('LAST TAIL:', JSON.stringify(tail))
const stored = (await import('node:fs')).readFileSync('evidence/response-AXIOREN-REVIEW-11.json', 'utf8')
const parsed = JSON.parse(stored)
console.log('stored chars:', parsed.text.length)
console.log('stored tail:', JSON.stringify(parsed.text.slice(-200)))
session.close()
process.exit(0)
