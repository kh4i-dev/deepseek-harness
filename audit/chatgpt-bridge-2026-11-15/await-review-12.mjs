// Await and record the AXIOREN-REVIEW-12 answer (the request was posted by
// send-via-submit.mjs; this only polls and records).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { awaitResponse } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const response = await awaitResponse({ requestId: 'AXIOREN-REVIEW-12', timeoutMs: 900_000 })
fs.writeFileSync(path.join(here, 'evidence', 'response-AXIOREN-REVIEW-12.json'), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest, attribution: response.attribution }, null, 2))
