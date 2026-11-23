// Resend REVIEW-17 text properly: the first pointer-send fired on an unfocused
// composer (typed len 1) and only shipped the attachments. Now: focus via
// evaluate, type the saved body, verify length, send, verify marker lands.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readResponses, readUserBubbles } from './guard.mjs'
import { loadState, saveState, CONVERSATION_ID } from './bridge.mjs'

const here = import.meta.dirname
const repo = path.resolve(here, '../..')
const REQUEST_ID = 'AXIOREN-REVIEW-17'
const IMAGES = [
  path.join(repo, 'audit/g4-preflight/g0-preflight.png'),
  path.join(repo, 'audit/master-goal-2026-11-22/FINAL-live-spans.png'),
]
const body = fs.readFileSync(path.join(here, 'evidence', `sent-${REQUEST_ID}.txt`), 'utf8')
const fingerprint = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 16)

const state = loadState()
const req = state.requests[REQUEST_ID]
if (req?.status === 'sent' || req?.status === 'answered') { console.log(`REFUSED: already ${req.status}`); process.exit(2) }

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('BLOCKER: no reachable tab'); process.exit(3) }

for (let i = 0; i < 8; i += 1) {
  const d = await session.evaluate(`(() => { const g = document.querySelector('[role="dialog"]'); if (!g) return false; const b = [...g.querySelectorAll('button')].find((x) => /continue|tiếp tục/i.test(x.textContent ?? '')); if (b) { b.click(); return true } return false })()`)
  if (!d) break
  await delay(1200)
}

const pre = await observe(session, null)
console.log('pre state:', JSON.stringify({ editorLen: (pre.editorText ?? '').length, stop: !!pre.stopButton }))
if ((pre.editorText ?? '').trim() !== '') { console.log('OWNER_DRAFT_PRESENT'); session.close(); process.exit(4) }

// Re-attach images if the composer no longer holds them.
const hasImgs = await session.evaluate(`(() => { const c = document.querySelector('[data-chatgpt-composer]'); return c?.querySelectorAll('img').length ?? 0 })()`)
if (hasImgs === 0) {
  const doc = await session.send('DOM.getDocument', { depth: 1, pierce: true })
  const input = await session.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-chatgpt-composer] input[type=file][accept*="image"][multiple]' })
  const nodeId = input.nodeId || (await session.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })).nodeId
  await session.send('DOM.setFileInputFiles', { nodeId, files: IMAGES })
  await delay(8000)
  console.log('re-attached imgs:', await session.evaluate(`(() => document.querySelector('[data-chatgpt-composer]')?.querySelectorAll('img').length ?? 0)()`))
}

// Focus the editor via evaluate (clickSelector can hit attachment chips), then type.
await session.evaluate(`(() => { const e = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'); e?.focus(); return document.activeElement === e })()`)
await delay(400)
await session.insertText(body)
await delay(1000)
const typed = await session.evaluate(`(() => { const e = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'); return { len: (e?.innerText ?? '').length, focused: document.activeElement === e } })()`)
console.log('typed:', JSON.stringify(typed), 'expected:', body.length)
if (typed.len < body.length * 0.9) { console.log('TYPING_INCOMPLETE — abort without sending'); session.close(); process.exit(5) }

// Full pointer sequence on the send button.
const seq = await session.evaluate(`(() => {
  const c = document.querySelector('[data-chatgpt-composer]')
  const footer = c?.closest('[class*="ComposerLayoutFooter"]') ?? c
  const btns = [...(footer?.querySelectorAll('button') ?? [])]
  const btn = btns.find((b) => /^(send|gửi)$/i.test(b.getAttribute('aria-label') ?? '') && !b.disabled) ?? btns[btns.length - 1]
  if (!btn) return null
  const r = btn.getBoundingClientRect()
  const opts = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  for (const [Ctor, type] of [[PointerEvent, 'pointerover'], [PointerEvent, 'pointerenter'], [MouseEvent, 'mouseover'], [PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) btn.dispatchEvent(new Ctor(type, opts))
  return btn.getAttribute('aria-label')
})()`)
console.log('pointer sequence on:', seq)

let landed = false
for (let i = 0; i < 15; i += 1) {
  await delay(2000)
  const snap = await observe(session, REQUEST_ID)
  const bubbles = await readUserBubbles(session)
  const withMarker = bubbles.filter((b) => b.includes(REQUEST_ID)).length
  if (withMarker === 1 && (snap.editorText ?? '').trim() === '') { landed = true; console.log(`LANDED at t=${(i + 1) * 2}s`); break }
  if (i % 3 === 0) console.log(`t=${(i + 1) * 2}s bubbles=${bubbles.length} withMarker=${withMarker} editorLen=${(snap.editorText ?? '').length}`)
}
if (!landed) { console.log('NOT LANDED again — leaving state as-is, report blocker'); session.close(); process.exit(6) }

state.requests[REQUEST_ID] = { status: 'sent', attempts: 2, bodyLength: body.length, bodyFingerprint: fingerprint(body), sentAt: new Date().toISOString(), createdAt: req?.createdAt ?? new Date().toISOString(), submitPath: 'pointer-sequence-eval-focus', attachments: IMAGES.map((f) => path.basename(f)) }
state.lastSentMessageId = `${REQUEST_ID}@landed`
state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId: REQUEST_ID, at: new Date().toISOString() }
state.bridgeStatus = 'AWAITING_RESPONSE'
delete state.pendingRequests[REQUEST_ID]
saveState(state)
console.log('SENT ✓ state=sent')

// Await reply.
const baselineResponses = await readResponses(session)
const baselineLast = baselineResponses[baselineResponses.length - 1] ?? ''
const processed = new Set(Object.values(state.requests ?? {}).map((r) => r?.response?.fingerprint).filter(Boolean))
const deadline = Date.now() + 300_000
let previous = ''
let stable = 0
let response = null
while (Date.now() < deadline) {
  const responses = await readResponses(session)
  const last = responses[responses.length - 1] ?? ''
  const strongEcho = last.trimStart().startsWith(REQUEST_ID) || last.includes(`Review ID: ${REQUEST_ID}`)
  const changedAfterSend = last !== '' && last !== baselineLast
  const attributed = (strongEcho || changedAfterSend) && !processed.has(fingerprint(last))
  if (attributed) {
    if (last === previous) stable += 1; else stable = 0
    previous = last
    const stillRunning = (await observe(session, REQUEST_ID)).stopButton !== null
    if (stable >= 2 && !stillRunning && last.trim()) {
      response = { turnIndex: responses.length - 1, responseId: `response-${fingerprint(last)}`, fingerprint: fingerprint(last), text: last, attribution: strongEcho ? 'request-id-echo' : 'new-answer-after-send', echoesRequest: strongEcho, receivedAt: new Date().toISOString() }
      break
    }
  }
  await delay(3000)
}
session.close()
if (!response) { console.log('RESPONSE_TIMEOUT — stays sent/awaiting'); process.exit(7) }
state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'answered', response }
state.lastReceivedResponseId = response.responseId
state.lastReceivedFingerprint = response.fingerprint
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: response.receivedAt }
state.bridgeStatus = 'RESPONSE_RECEIVED'
saveState(state)
fs.writeFileSync(path.join(here, 'evidence', `response-${REQUEST_ID}.txt`), response.text)
console.log('=== RESPONSE', response.responseId, response.attribution, 'len', response.text.length, '===')
console.log(response.text.slice(0, 1200))
process.exit(0)
