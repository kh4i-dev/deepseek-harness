// Run one read-only expression file against the conversation tab.
// usage: node eval.mjs <conversationId> <path/to/expression.js>
import fs from 'node:fs'
import { CdpPage } from './cdp.mjs'

const conversationId = process.argv[2]
const expression = fs.readFileSync(process.argv[3], 'utf8')
const session = await CdpPage.attach(conversationId)
try {
  console.log(JSON.stringify(await session.evaluate(expression), null, 2))
} finally {
  session.close()
}
