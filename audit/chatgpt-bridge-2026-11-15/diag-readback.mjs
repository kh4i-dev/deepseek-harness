// Diagnose exactly where the composer readback diverges from the payload.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CdpPage, delay } from './cdp.mjs'
import { observe, clearComposer, normalize } from './guard.mjs'
import { loadState, nextRequestId, composeReview } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const COMPOSER = '[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'

const requestId = nextRequestId(loadState())
const body = composeReview({
  requestId, phase: 'diagnostic', gitHead: 'diag', gitDirty: 'diag', goalStatus: 'diag',
  changes: ['- bullet one', '- bullet two'],
  tests: ['- test one', '1. numbered one', '2. numbered two'],
  findings: ['- finding one'], questions: ['first question?', 'second question?'], nextActions: ['- next one'],
})

const session = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const before = await observe(session, null)
if (normalize(before.editorText) !== '') { await clearComposer(session) }
await session.clickSelector(COMPOSER)
await delay(150)
await session.insertText(body)
await delay(500)
const after = await observe(session, null)

const wanted = normalize(body)
const got = normalize(after.editorText)
let i = 0
while (i < Math.min(wanted.length, got.length) && wanted[i] === got[i]) i += 1
const window = (s, at) => JSON.stringify(s.slice(Math.max(0, at - 60), at + 90))

const report = {
  wantedLength: wanted.length, gotLength: got.length,
  firstDifferenceAt: i,
  wantedContext: window(wanted, i),
  gotContext: window(got, i),
  wantedLines: wanted.split('\n').length, gotLines: got.split('\n').length,
}
fs.writeFileSync(path.join(here, 'evidence', 'readback-diagnostic.json'), JSON.stringify({ report, wanted, got }, null, 2))
await clearComposer(session)
const cleared = await observe(session, null)
report.composerCleared = normalize(cleared.editorText) === ''
console.log(JSON.stringify(report, null, 2))
session.close()
