// Read (and checkpoint) the answer to an already-sent request. Read-only.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { awaitResponse, loadState } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const requestId = process.argv[2] ?? Object.entries(loadState().requests)
  .filter(([, r]) => r.status === 'sent').map(([id]) => id).pop()

const response = await awaitResponse({ requestId, timeoutMs: 180_000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log(JSON.stringify({ requestId, responseId: response.responseId, attribution: response.attribution, chars: response.text.length }, null, 2))
console.log(response.text)
