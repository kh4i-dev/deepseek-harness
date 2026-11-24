// Generic AXIOREN review sender — proven round-28 recipe:
// attach images via DOM.setFileInputFiles → focus editor via evaluate →
// insertText body → verify typed length → full pointer sequence on Send →
// verify marker bubble landed exactly once + composer empty → await reply.
// Usage: node send-review.mjs <REQUEST_ID> <bodyFile> <img...>
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readResponses, readUserBubbles } from './guard.mjs'
import { loadState, saveState, composeReview, CONVERSATION_ID } from './bridge.mjs'

const here = import.meta.dirname
const repo = path.resolve(here, '../..')
const [REQUEST_ID, bodyFile, ...IMAGES] = process.argv.slice(2)
if (!REQUEST_ID || !bodyFile || IMAGES.length === 0) { console.log('usage: send-review.mjs <ID> <bodyFile> <img...>'); process.exit(1) }
for (const f of IMAGES) if (!fs.existsSync(f)) { console.log('MISSING:', f); process.exit(1) }
const body = fs.readFileSync(bodyFile, 'utf8')
const fingerprint = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 16)
// Markdown rendering strips hyphens/spaces from the request id in bubbles
// ("AXIOREN-REVIEW-30" renders as "AXIOREN REVIEW30") — compare normalized.
const norm = (v) => String(v).replace(/[#*\s-]/g, '')

const state = loadState()
const existing = state.requests[REQUEST_ID]
if (existing?.status === 'sent' || existing?.status === 'answered') { console.log(`REFUSED DUPLICATE: ${REQUEST_ID} is ${existing.status}`); process.exit(2) }

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('BLOCKER: no reachable conversation tab on :9223'); process.exit(3) }

for (let i = 0; i < 8; i += 1) {
  const d = await session.evaluate(`(() => { const g = document.querySelector('[role="dialog"]'); if (!g) return false; const b = [...g.querySelectorAll('button')].find((x) => /continue|tiếp tục/i.test(x.textContent ?? '')); if (b) { b.click(); return true } return false })()`)
  if (!d) break
  await delay(1200)
}

const pre = await observe(session, null)
if ((pre.editorText ?? '').trim() !== '') { console.log('OWNER_DRAFT_PRESENT:', (pre.editorText ?? '').slice(0, 80)); session.close(); process.exit(4) }

// Attach images: try EVERY composer file input until attachment chips render.
// Probe showed 4 inputs; the first (accept="image/*", multiple=false) is the
// camera and does not produce chips — prefer image+ multiple inputs first.
async function attach() {
  const doc = await session.send('DOM.getDocument', { depth: 1, pierce: true })
  const all = await session.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: '[data-chatgpt-composer] input[type=file]' })
  const metas = []
  for (const nodeId of all.nodeIds ?? []) {
    const attrs = await session.send('DOM.getAttributes', { nodeId })
    const accept = (attrs.attributes ?? []).join(' ').match(/accept="([^"]*)"/)?.[1] ?? ''
    const multiple = (attrs.attributes ?? []).join(' ').includes('multiple')
    metas.push({ nodeId, accept, multiple })
  }
  metas.sort((a, b) => Number(b.multiple && b.accept.includes('image')) - Number(a.multiple && a.accept.includes('image')))
  // Attach ONE file per setFileInputFiles call on the best input and require
  // the chip count to grow each time — a single call with N files only produced
  // 1 chip on this composer (REVIEW-29 shipped duplicate images because of it).
  const absolute = IMAGES.map((f) => path.resolve(f)) // CDP resolves against the browser process cwd, not ours
  for (const meta of metas) {
    let ok = true
    let expected = 0
    for (const file of absolute) {
      await session.send('DOM.setFileInputFiles', { nodeId: meta.nodeId, files: [file] })
      await delay(5000)
      expected += 1
      const n = await session.evaluate(`(() => document.querySelector('[data-chatgpt-composer]')?.querySelectorAll('img').length ?? 0)()`)
      if (n < expected) { ok = false; break }
    }
    if (ok) {
      const n = await session.evaluate(`(() => document.querySelector('[data-chatgpt-composer]')?.querySelectorAll('img').length ?? 0)()`)
      if (n >= absolute.length) return n
    }
  }
  return 0
}
console.log('attached imgs:', await attach())

// Focus + type.
await session.evaluate(`(() => { const e = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'); e?.focus(); return document.activeElement === e })()`)
await delay(400)
await session.insertText(body)
await delay(1000)
const typed = await session.evaluate(`(() => { const e = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'); return { len: (e?.innerText ?? '').length, focused: document.activeElement === e } })()`)
console.log('typed:', JSON.stringify(typed), 'expected:', body.length)
if (typed.len < body.length * 0.9) { console.log('TYPING_INCOMPLETE — abort, no send'); session.close(); process.exit(5) }

// Send via pointer sequence.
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
  const withMarker = bubbles.filter((b) => norm(b).includes(norm(REQUEST_ID))).length
  if (withMarker === 1 && (snap.editorText ?? '').trim() === '') { landed = true; console.log(`LANDED at t=${(i + 1) * 2}s`); break }
  if (i % 3 === 0) console.log(`t=${(i + 1) * 2}s bubbles=${bubbles.length} withMarker=${withMarker} editorLen=${(snap.editorText ?? '').length}`)
}
if (!landed) {
  state.requests[REQUEST_ID] = { status: 'failed', error: 'NOT_LANDED after pointer sequence', attempts: (existing?.attempts ?? 0) + 1, bodyLength: body.length, bodyFingerprint: fingerprint(body), attachments: IMAGES.map((f) => path.basename(f)) }
  saveState(state)
  console.log('NOT LANDED — state=failed, do NOT resend blindly')
  session.close()
  process.exit(6)
}

fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
fs.writeFileSync(path.join(here, 'evidence', `sent-${REQUEST_ID}.txt`), body)
state.requests[REQUEST_ID] = { status: 'sent', attempts: (existing?.attempts ?? 0) + 1, bodyLength: body.length, bodyFingerprint: fingerprint(body), sentAt: new Date().toISOString(), submitPath: 'pointer-sequence-eval-focus', attachments: IMAGES.map((f) => path.basename(f)) }
state.lastSentMessageId = `${REQUEST_ID}@landed`
state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId: REQUEST_ID, at: new Date().toISOString() }
state.bridgeStatus = 'AWAITING_RESPONSE'
delete state.pendingRequests[REQUEST_ID]
saveState(state)
console.log('SENT ✓ state=sent')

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
  const strongEcho = norm(last).includes(norm(REQUEST_ID))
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
console.log(response.text.slice(0, 1000))
process.exit(0)
