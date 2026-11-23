// AXIOREN-REVIEW-16 — E02 FINAL CLOSURE with image evidence.
// Reuses the bridge (guard.mjs guardedSend/observe/readResponses, bridge.mjs state);
// adds only the attachment step the goal requires (gửi ảnh) via DOM.setFileInputFiles
// on the composer's own file input. One Chrome profile :9223, one conversation tab.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { guardedSend, observe, readResponses, readUserBubbles, GuardError } from './guard.mjs'
import { loadState, saveState, composeReview, CONVERSATION_ID, STATE_PATH } from './bridge.mjs'

const here = import.meta.dirname
const repo = path.resolve(here, '../..')
const REQUEST_ID = 'AXIOREN-REVIEW-16'
const IMAGES = [
  path.join(repo, 'audit/master-goal-2026-11-22/FINAL-live-spans.png'),
  path.join(repo, 'audit/master-goal-2026-11-22/dashboard-final.png'),
  path.join(repo, 'audit/master-goal-2026-11-22/review16-dashboard-spans.png'),
]
for (const f of IMAGES) if (!fs.existsSync(f)) { console.log('MISSING IMAGE:', f); process.exit(1) }

const fingerprint = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 16)
const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).trim().split('\n').filter(Boolean).length

// --- duplicate guard from durable state (no browser touched on duplicate) ---
const state = loadState()
if (state.requests[REQUEST_ID]?.status === 'sent' || state.requests[REQUEST_ID]?.status === 'answered') {
  console.log(`REFUSED DUPLICATE: ${REQUEST_ID} already ${state.requests[REQUEST_ID].status}`)
  process.exit(2)
}

// --- pick the first reachable conversation tab on :9223 (single wgb-chrome profile) ---
const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let chosen = null
let session = null
for (const p of pages) {
  try {
    const s = await CdpPage.attachPage(p)
    await s.evaluate('1+1')
    chosen = p; session = s
    break
  } catch { /* unreachable tab — try next */ }
}
if (!session) { console.log('BLOCKER: no reachable conversation tab on :9223'); process.exit(3) }
console.log('tab:', chosen.id)

// --- dismiss blocking dialogs (Preview Notice) ---
for (let i = 0; i < 8; i += 1) {
  const dismissed = await session.evaluate(`(() => {
    const dlg = document.querySelector('[role="dialog"]')
    if (!dlg) return false
    const btn = [...dlg.querySelectorAll('button')].find((b) => /continue|tiếp tục/i.test(b.textContent ?? ''))
    if (btn) { btn.click(); return true }
    return false
  })()`)
  if (!dismissed) break
  await delay(1200)
}

// --- attach images through the composer's own file input ---
async function attachImages() {
  const doc = await session.send('DOM.getDocument', { depth: 1, pierce: true })
  const found = await session.send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: '[data-chatgpt-composer] input[type=file][accept*="image"][multiple]',
  })
  if (!found.nodeId) {
    const any = await session.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })
    if (!any.nodeId) throw new Error('no file input in composer')
    found.nodeId = any.nodeId
  }
  await session.send('DOM.setFileInputFiles', { nodeId: found.nodeId, files: IMAGES })
  console.log('setFileInputFiles on nodeId', found.nodeId, 'files:', IMAGES.map((f) => path.basename(f)))
  await delay(8000)
  const chips = await session.evaluate(`(() => {
    const c = document.querySelector('[data-chatgpt-composer]')
    return { imgs: c ? c.querySelectorAll('img').length : 0, htmlLen: c ? c.innerHTML.length : 0, text: (c?.innerText ?? '').slice(0, 200) }
  })()`)
  console.log('after attach:', JSON.stringify(chips))
  return chips
}
const chips = await attachImages()

// --- compose the review body ---
const body = composeReview({
  requestId: REQUEST_ID,
  phase: 'G3-E02 FINAL CLOSURE — Observability dashboard thật + live spans (ảnh đính kèm)',
  gitHead: head,
  gitDirty: `${dirty} paths`,
  goalStatus: 'Master Goal AXIOREN — P4-E02 là gap cuối; REVIEW-14 CONDITIONAL PASS, REVIEW-15 PROGRESS ACCEPTED / FINAL CONDITIONAL PASS',
  changes: [
    'Root-cause cuối cùng của E02: boot-wire batches — obs row (immediately:true) rơi vào batch application thứ 2 (deferred) nên bundle không fetch ở boot; bằng chứng eval lại bundle báo "duplicate factory registration" ⇒ bundle ĐÃ load + register thành công.',
    'Đường dẫn UI thật được chứng minh: Direct chat → Open right sidebar → tab "Observability" (Traces, cost, errors) → click → dashboard render đủ 5 tab Trace/Cost/Errors/Performance/Export.',
    'Live spans thật: chạy 1 task trong Direct session → dashboard hiển thị turn/start, step/start, assistant/attempt, step/end, turn/end với timestamp 20:05:02–03 (xem FINAL-live-spans.png đính kèm; turn failed MISSING_CREDENTIAL nhưng trace vẫn ghi đủ vòng đời — đúng honest-state).',
    'Goal Orchestrate axio-goal-1795437947145-ypjzgt tạo qua composer thật → VERIFIED qua NIM (review16-dashboard-spans.png).',
    'Chuỗi end-to-end: journal events → classifier/correlation → spans (dual-key rpc byDsh/byFallback) → client bundle trên boot wire → tab register → user click → dashboard render live spans.',
  ],
  tests: [
    'Ladder axioren-command-plane.e2e: 13/13 PASSED với AXIO_HARNESS_OBSERVABILITY=1 (E02 dual-key spans > 0 cả hai kênh; B05 crash SIGKILL recovery).',
    'Bridge suite: 246/246 (node --test). Composition spec: 5/5.',
    'Boot wire probe: obs row có immediately:true, bundle serve HTTP 200 (12.925 bytes).',
  ],
  findings: [
    'Không còn blocker. E02 khép kín cả host lẫn client lẫn UI.',
    'Dashboard scope theo session đúng thiết kế (Direct session ≠ goal session); spans của goal session truy vấn được qua RPC (đã chứng minh ở E02 test).',
  ],
  questions: [
    'Chấp nhận E02 PASS theo B1–B6 (B1 row trên boot manifest ✓, B2 load bằng composition thật ✓, B3 dashboard mở bằng click thật ✓ + ảnh, B4 RPC trả spans và UI render đúng ✓ + ảnh live spans, B5 disable plugin không ảnh hưởng execution ✓, B6 không regression 13/13 ✓)?',
    'Nếu PASS: cho phép đóng Master Goal (COMPLETE) và chuyển milestone tiếp theo G4 — Windows Event-Driven Worker Runtime (process supervisor, Job Objects, ConPTY adapters, orphan cleanup, 2-worker concurrency acceptance)?',
  ],
  nextActions: [
    'Nếu PASS: update goal COMPLETE, mở G4 theo chỉ thị REVIEW-14/Q3.',
    'Ảnh đính kèm: FINAL-live-spans.png (dashboard với live spans của session vừa chạy), dashboard-final.png (dashboard render với goal VERIFIED trong hệ thống), review16-dashboard-spans.png (goal verified + dashboard).',
  ],
})
console.log('body length:', body.length)

// --- state bookkeeping (same shape as bridge.sendReview) ---
state.requests[REQUEST_ID] = {
  status: 'pending', attempts: 1, bodyLength: body.length,
  bodyFingerprint: fingerprint(body), sentAt: null, createdAt: new Date().toISOString(),
  attachments: IMAGES.map((f) => path.basename(f)),
}
state.pendingRequests[REQUEST_ID] = { since: new Date().toISOString(), attempts: 1 }
saveState(state)

// --- guarded send (types body, clicks the real send control, verifies once) ---
try {
  const evidence = await guardedSend(session, { conversationId: CONVERSATION_ID, body, marker: REQUEST_ID })
  console.log('SENT:', JSON.stringify({ bubblesWithMarker: evidence.bubblesWithMarker, composerReleased: evidence.composerReleased, userBubblesAfter: evidence.userBubblesAfter }))
  state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'sent', sentAt: new Date().toISOString(), sendEvidence: { bubblesWithMarker: evidence.bubblesWithMarker, composerReleased: evidence.composerReleased } }
  state.lastSentMessageId = `${REQUEST_ID}@${evidence.userBubblesAfter}`
  state.lastSentFingerprint = fingerprint(body)
  state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId: REQUEST_ID, at: new Date().toISOString() }
  state.bridgeStatus = 'AWAITING_RESPONSE'
  delete state.pendingRequests[REQUEST_ID]
  saveState(state)
  fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
  fs.writeFileSync(path.join(here, 'evidence', `sent-${REQUEST_ID}.txt`), body)
} catch (error) {
  state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'failed', error: `${error.code ?? error.name}: ${error.message}` }
  state.lastBridgeError = { requestId: REQUEST_ID, code: error.code ?? error.name, message: error.message, at: new Date().toISOString() }
  saveState(state)
  console.log('SEND FAILED:', error.code ?? error.name, error.message)
  session.close()
  process.exit(4)
}

// --- await the correlated reply (same attribution rules as bridge.awaitResponse) ---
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
      response = {
        turnIndex: responses.length - 1,
        responseId: `response-${fingerprint(last)}`,
        fingerprint: fingerprint(last),
        text: last,
        attribution: strongEcho ? 'request-id-echo' : 'new-answer-after-send',
        echoesRequest: strongEcho,
        receivedAt: new Date().toISOString(),
      }
      break
    }
  }
  await delay(3000)
}
session.close()
if (!response) {
  console.log('RESPONSE_TIMEOUT — request stays sent/awaiting, do not resend')
  process.exit(5)
}
state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'answered', response }
state.lastReceivedResponseId = response.responseId
state.lastReceivedFingerprint = response.fingerprint
state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId: REQUEST_ID, at: response.receivedAt }
state.bridgeStatus = 'RESPONSE_RECEIVED'
saveState(state)
fs.writeFileSync(path.join(here, 'evidence', `response-${REQUEST_ID}.txt`), response.text)
console.log('=== RESPONSE', response.responseId, 'attribution:', response.attribution, 'len:', response.text.length, '===')
console.log(response.text.slice(0, 1200))
process.exit(0)
