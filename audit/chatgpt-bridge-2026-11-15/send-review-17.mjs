// AXIOREN-REVIEW-17 — G4 kickoff report with preflight screenshot.
// Send path proven in round 26: attach via DOM.setFileInputFiles, type via
// clickSelector+insertText, send via evaluate-dispatched full pointer sequence.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { CdpPage, listPages, delay } from './cdp.mjs'
import { observe, readResponses, readUserBubbles } from './guard.mjs'
import { loadState, saveState, composeReview, CONVERSATION_ID } from './bridge.mjs'

const here = import.meta.dirname
const repo = path.resolve(here, '../..')
const REQUEST_ID = 'AXIOREN-REVIEW-17'
const IMAGES = [
  path.join(repo, 'audit/g4-preflight/g0-preflight.png'),
  path.join(repo, 'audit/master-goal-2026-11-22/FINAL-live-spans.png'),
]
for (const f of IMAGES) if (!fs.existsSync(f)) { console.log('MISSING:', f); process.exit(1) }
const fingerprint = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 16)
const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: repo, encoding: 'utf8' }).trim()

const state = loadState()
if (state.requests[REQUEST_ID]?.status === 'sent' || state.requests[REQUEST_ID]?.status === 'answered') {
  console.log(`REFUSED DUPLICATE: ${REQUEST_ID} already ${state.requests[REQUEST_ID].status}`)
  process.exit(2)
}

const pages = (await listPages()).filter((p) => p.url.includes(`/c/${CONVERSATION_ID}`))
let session = null
for (const p of pages) {
  try { const s = await CdpPage.attachPage(p); await s.evaluate('1+1'); session = s; break } catch { /* next */ }
}
if (!session) { console.log('BLOCKER: no reachable tab'); process.exit(3) }

// Dismiss dialogs.
for (let i = 0; i < 8; i += 1) {
  const d = await session.evaluate(`(() => { const g = document.querySelector('[role="dialog"]'); if (!g) return false; const b = [...g.querySelectorAll('button')].find((x) => /continue|tiếp tục/i.test(x.textContent ?? '')); if (b) { b.click(); return true } return false })()`)
  if (!d) break
  await delay(1200)
}

// Composer must be empty (never overwrite an owner draft).
const pre = await observe(session, null)
if ((pre.editorText ?? '').trim() !== '') { console.log('OWNER_DRAFT_PRESENT:', (pre.editorText ?? '').slice(0, 80)); session.close(); process.exit(4) }

// Attach images via the composer's file input.
const doc = await session.send('DOM.getDocument', { depth: 1, pierce: true })
const input = await session.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-chatgpt-composer] input[type=file][accept*="image"][multiple]' })
const nodeId = input.nodeId || (await session.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })).nodeId
await session.send('DOM.setFileInputFiles', { nodeId, files: IMAGES })
console.log('attached:', IMAGES.map((f) => path.basename(f)))
await delay(8000)
const chips = await session.evaluate(`(() => { const c = document.querySelector('[data-chatgpt-composer]'); return { imgs: c?.querySelectorAll('img').length ?? 0 } })()`)
console.log('composer imgs:', chips.imgs)

// Compose + type the body.
const body = composeReview({
  requestId: REQUEST_ID,
  phase: 'G4 G0 PREFLIGHT DONE — kickoff report (REVIEW-16 verdict acknowledged: E02 PASS, Master Goal COMPLETE)',
  gitHead: `${head} / tree ${tree.slice(0, 12)}`,
  gitDirty: '0 modified tracked; 113 untracked (classified: build residue + audit artifacts)',
  goalStatus: 'G4 Windows Event-Driven Worker Runtime — G0 preflight complete, G1 next',
  changes: [
    'G0 preflight committed (audit/g4-preflight/G0-PREFLIGHT.md, ảnh đính kèm): baseline HEAD 32fa46e8 tree 5aa7ca20 (REVIEW-16 asked to verify 31f59249 — bridge evidence commit moved HEAD, recorded), 0 modified tracked files, 113 untracked classified (build residue in packages/*/src + audit scripts).',
    'Ownership matrix built: Task/Attempt → control plane (bridge store+journal); Executor Adapter = AgentExecutionAdapter single loop (LoopOwnerError on double start); Executor = DispatcherExecutor IN-PROCESS (no child process owner today); OS process layer = packages/subprocess/win32-process with tested Job Object FFI (CreateJobObjectW/AssignProcessToJobObject) + spawn/terminate/wait helpers.',
    'Finding: NO native WorkerHost exists — G1 single-loop contract currently holds trivially; G4 must add a real OS-process WorkerHost on top of win32-process WITHOUT creating a second loop.',
    'Termination policy: TERMINATE_ON_HOST_EXIT is the honest default (Job Object kill-on-last-handle-close); PERSIST_AND_RECONCILE marked UNSUPPORTED until an independent supervisor exists — no fake persist.',
    'Worker identity = PID + processCreationTime + workerHostInstanceId + leaseGeneration (PID reuse guard).',
  ],
  tests: [
    'Preflight evidence only this round (no code change yet): grep/codegraph inventory + git forensics; win32-process already has failure-path specs asserting Job Object error paths (tests/process-failure-paths.spec.ts).',
  ],
  findings: [
    'Reusable, tested Win32 base found — G1 needs no new FFI for the core path.',
    'Build residue in packages/*/src is untracked junk; will clean via pnpm run clean in the G1 slice.',
  ],
  questions: [
    'G0 acceptance met (baseline verified, ownership matrix complete, single owner confirmed, reusable Windows API identified)? Nếu PASS: bắt đầu G1 Windows Process Supervisor (WorkerHost service bọc win32-process: spawnWorker/observeWorker/sendInput/cancelWorker/stopWorker/getStatus/reconcileWorker/dispose + typed protocol + journal events).',
  ],
  nextActions: [
    'G1: WorkerHost service + typed protocol + Job Object per worker + worker.* events vào canonical journal (map vào schema hiện có).',
    'G1 acceptance: spawn thật, observe PID+creationTime+exit code, stop đúng process tree, không orphan sau host shutdown, không PID-reuse nhầm.',
  ],
})
fs.mkdirSync(path.join(here, 'evidence'), { recursive: true })
fs.writeFileSync(path.join(here, 'evidence', `sent-${REQUEST_ID}.txt`), body)

state.requests[REQUEST_ID] = { status: 'pending', attempts: 1, bodyLength: body.length, bodyFingerprint: fingerprint(body), sentAt: null, createdAt: new Date().toISOString(), attachments: IMAGES.map((f) => path.basename(f)) }
saveState(state)

// Type the body into the composer.
await session.clickSelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
await delay(400)
await session.insertText(body)
await delay(800)
const typed = await session.evaluate(`(() => { const e = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'); return (e?.innerText ?? '').length })()`)
console.log('typed length:', typed, 'expected:', body.length)

// Send via full pointer sequence on the footer send button (proven path).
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

// Verify landed exactly once + composer released.
let landed = false
for (let i = 0; i < 15; i += 1) {
  await delay(2000)
  const snap = await observe(session, REQUEST_ID)
  const bubbles = await readUserBubbles(session)
  const withMarker = bubbles.filter((b) => b.includes(REQUEST_ID)).length
  if (i % 3 === 0 || withMarker === 1) console.log(`t=${(i + 1) * 2}s bubbles=${bubbles.length} withMarker=${withMarker} editorLen=${(snap.editorText ?? '').length} stop=${!!snap.stopButton}`)
  if (withMarker === 1 && (snap.editorText ?? '').trim() === '') { landed = true; break }
}
if (!landed) {
  state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'failed', error: 'NOT_LANDED after pointer sequence' }
  saveState(state)
  console.log('NOT LANDED — do NOT resend blindly; inspect composer state')
  session.close()
  process.exit(5)
}
state.requests[REQUEST_ID] = { ...state.requests[REQUEST_ID], status: 'sent', sentAt: new Date().toISOString(), submitPath: 'pointer-sequence-eval' }
state.lastSentMessageId = `${REQUEST_ID}@landed`
state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId: REQUEST_ID, at: new Date().toISOString() }
state.bridgeStatus = 'AWAITING_RESPONSE'
delete state.pendingRequests[REQUEST_ID]
saveState(state)
console.log('SENT ✓')

// Await the correlated reply.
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
    if (i => i) console.log(`candidate len=${last.length} stable=${stable} running=${stillRunning}`)
    if (stable >= 2 && !stillRunning && last.trim()) {
      response = { turnIndex: responses.length - 1, responseId: `response-${fingerprint(last)}`, fingerprint: fingerprint(last), text: last, attribution: strongEcho ? 'request-id-echo' : 'new-answer-after-send', echoesRequest: strongEcho, receivedAt: new Date().toISOString() }
      break
    }
  }
  await delay(3000)
}
session.close()
if (!response) { console.log('RESPONSE_TIMEOUT — stays sent/awaiting'); process.exit(6) }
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
