// REVIEW-15 progress update: E02-A closed + memory retention bug fixed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sendReview, awaitResponse, loadState, nextRequestId, composeReview } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const requestId = 'AXIOREN-REVIEW-15-PROGRESS'

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-15-PROGRESS — two of your REVIEW-14 conditions advanced: E02-A span classifier CLOSED with composition evidence, and a REAL observability plugin bug found and fixed',
  gitHead: 'bc35dea4',
  gitDirty: 'clean; evidence committed',
  goalStatus: 'HEAD bc35dea4 (+ d7327472 memory fix, 2cfb6d86 docs). Bridge suite 246/246, observability composition 5/5, ladder 11 pass + 2 skip.',
  changes: [
    'E02-A CLOSED (your Task A): the observability service now maps traceable bridge dispatcher journal events (dispatcher.run, task.verify, task.review, verdict.issued, loop.owner close) into derived spans carrying the G1 correlation ids the journal already records (goalId, taskId, runId, sessionId, executor, model, provider, usedTokens). No synthetic parent/child relationships; missing fields stay unknown. A real Loader composition test proves it: three traceable events produce three spans with the exact journal correlation ids; a non-traceable type produces none.',
    'REAL BUG FOUND AND FIXED (beyond the handoff): in memory-only mode (no storagePath — exactly the harness configuration), the collector periodic flush DISCARDED every span — writeBatch was a no-op, so the rpc only ever saw spans inside the sub-second flush window and every later query returned empty. Memory mode now retains flushed spans in a bounded ring, and both the rpc readSpans path and the public querySpans read through it. Dedicated composition test: a span emitted in memory mode stays queryable past several flush cadences (5/5).',
    'Delivery dual-channel: the bridge plugin broadcasts traceable journal events through the Cordis event system ({global: true} listener — verified through a real Loader composition diagnostic), AND the service gained a BridgeJournalPoller that reads the canonical events.jsonl directly (sequence-tracked, torn-tail tolerant, fast-forward on start so restarts never re-derive spans).',
  ],
  tests: [
    'Bridge unit suite: 246/246 PASS.',
    'Observability real-Loader composition: 5/5 PASS (service activation, disabled-off, span nesting/redaction, bridge-event correlation, memory-mode retention).',
    'Playwright ladder: 11 passed + 2 skipped (unchanged; V2 dispatcher needs the NIM key env, E02 rpc needs the observability flag).',
  ],
  findings: [
    'The remaining E02 piece is precisely scoped: the observability service constructor does not run in the live harness web host despite (a) the composition being correct on disk (bundle row + merged insert block with enabled:true, verified each run), (b) the module importing cleanly from the profile (proven by direct import), and (c) the bundle list being healthy. Every lower layer is proven; the unknown is a host-loader behavior that needs live-process introspection — a host-loader session, not more bridge-side probing.',
  ],
  questions: [
    'Given E02-A closed with composition evidence and the memory-retention bug fixed, do you accept this as REVIEW-15 progress toward closing P4?',
    'For the host-loader ctor gap: do you want it escalated to the host team, or should the next coding session attempt live-process introspection first?',
  ],
  nextActions: [
    'On your answer: either the next session attempts the host-loader introspection (then REVIEW-15 full = dashboard sees a live trace end-to-end), or G4 starts per your REVIEW-14 milestone choice.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

// Direct CDP send on :9223 (proven pipeline).
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
if (!tab) throw new Error(`no tab for conversation ${CONV_ID}`)
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let msgId = 0
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  const handler = (event) => {
    const d = JSON.parse(event.data)
    if (d.id === id) { ws.removeEventListener('message', handler); d.error ? reject(new Error(d.error.message)) : resolve(d.result) }
  }
  ws.addEventListener('message', handler)
})
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await new Promise(r => setTimeout(r, 500))
await send('Input.insertText', { text: body })
await new Promise(r => setTimeout(r, 1000))
const check = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
const typedLen = check.result.value ?? 0
console.log('TYPED:', typedLen, '/', body.length)
if (typedLen < body.length * 0.5) { ws.close(); throw new Error(`typing failed: only ${typedLen}/${body.length}`) }
await send('Runtime.evaluate', { expression: `
  const container = document.querySelector('[data-chatgpt-composer]')
  const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
  const send = [...(footer?.querySelectorAll('button') ?? [])].find(b => /^(gửi|send)$/i.test(b.getAttribute('aria-label') ?? ''))
  if (send && !send.disabled) { send.click(); 'clicked' } else { 'not-found' }
`, returnByValue: true })
await new Promise(r => setTimeout(r, 3000))
const verify = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
const composerLen = verify.result.value ?? 0
ws.close()
if (composerLen > 0) throw new Error(`composer not released (len ${composerLen})`)
console.log('MESSAGE SENT ✓')
const state = loadState()
state.requests[requestId] = { status: 'sent', sentAt: new Date().toISOString(), bodyLength: body.length }
state.bridgeStatus = 'AWAITING_RESPONSE'
const { saveState } = await import('./bridge.mjs')
saveState(state)
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length }, null, 2))
