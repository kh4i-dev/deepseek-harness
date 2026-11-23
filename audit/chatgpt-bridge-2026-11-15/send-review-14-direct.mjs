// REVIEW-14 direct send: CDP Input.insertText (bypasses keyEvent issues) +
// DOM click on the send button. The conversation is already open on :9223.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sendReview, awaitResponse, loadState, nextRequestId, composeReview } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const execFileSync = (await import('node:child_process')).execFileSync
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

const head = git('rev-parse', '--short', 'HEAD')
const tree = git('rev-parse', 'HEAD^{tree}')
const priorState = loadState()
const requestId = priorState.requests['AXIOREN-REVIEW-14']?.status === 'failed'
  ? 'AXIOREN-REVIEW-14'
  : nextRequestId(priorState)

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-14 — master goal "STATE-SAFE ORCHESTRATION, LIVE AGENT GRAPH V2 & PREMIUM PRODUCT EXPERIENCE" COMPLETE (6 phases, 15 rounds); requesting UX/accessibility grade per your REVIEW-13 verdict framework',
  gitHead: head,
  gitDirty: 'clean; untracked audit evidence + one stray lockfile only',
  goalStatus: `HEAD ${head}, tree ${tree.slice(0, 12)}. All FINAL EXIT CRITERIA met with named evidence. Bridge suite 246/246, Playwright ladder 13 tests (11 passed + 2 skip for prerequisites). Live NIM acceptance 15/15 (goal VERIFIED, glm-5.3-flash, 1199 tokens).`,
  changes: [
    'P0 State Correctness (EXIT PASS): torn-tail crash recovery (crash between write/fsync no longer bricks the store); canonical-journal invariants pinned by test (A01 deterministic rebuild, A02 duplicate exactly-once, A03 gap refused, A10 corrupt fail-closed); engine-level negative transition rejections (A06: accepted→done rejected, terminal no-resurrect, verdict precedence).',
    'P1 Live Runtime (B01–B10): headSeq-tracked incremental sync — client polls /events?since=<applied head> (cheap journal read) and only refetches the full projection when new events arrive; connection states (connected/reconnecting/disconnected) shown truthfully; last-good data kept during transport failures. /events now returns headSeq for gap detection.',
    'P2 Graph V2 (two-level, canonical-events-only): buildGraphV2 derives Level 1 (Goal → Router → Executor → Verification → Review → Verdict) and per-task Level 2 (model/provider/usage, tool calls with modelRequestId and permission outcome, artifact, verify, review, recovery evidence) from canonical events ONLY — no synthetic nodes. V2 is the default graph view with an accessible state filter. Replay at seq=N is a deterministic subset of live (same builder).',
    'P3 Premium UI/UX (EXIT PASS): measurement audit on the current bundle (2,728 text nodes, 51 captures Dark/Light × 3 viewports + narrow 450) — 0 unnamed controls, 0 small hit targets, 0 contrast AA failures, min font 12px, focus ring 17/17. The measurement audit caught my own Graph V2 filter select at 75×21 and it was fixed in the same round.',
    'P4 Integration: E03 data plane — native DSH sessionId in Graph V2 task details (trace correlation by stable ID). E01/E04/E05/E06 via the Apps Center adapter registry (surface-driven, no fake buttons). E02: the observability service loads in the real host (no crash, no console errors) and the rpc wire (/axioren-observability/spans.list) returns HTTP 200 with the correct envelope — quantified finding: 0 spans for the live session because the G3 service classifier does not yet map this session type; the client UI registration gap is separate (boot wire omits the client row for experimental out-of-tree plugins — documented as a host-side publisher change).',
    'P5 Hardening: performance baseline measured on the real store and view-model builders (foldEvents of 1,080 events p50 1.6ms; buildGraphV2 at 120 tasks p50 3.1ms; eventsSince idle poll p50 1.8ms; replay at mid-seq p50 1.0ms). B05 crash-recovery ladder test: SIGKILL the worker mid-run → journal records worker.exit + recovery events + terminal state; the bounded retry can reach VERIFIED.',
  ],
  tests: [
    'Bridge unit suite: 246/246 PASS (state invariants, graph-v2, E02 rpc, recovery, dispatcher, command-http, projection).',
    'Playwright ladder: 13 tests — 11 passed + 2 skipped (V2 dispatcher E2E skips without NIM key; E02 rpc skips without observability flag). Includes: goal→VERIFIED, pause/resume across reload, duplicate dispatch, live Stop Worker, 10 tabs, Apps adapter click-through (G2-A09), Graph V2 overview, B05 crash-recovery, honest hub-rejected.',
    'Live NIM acceptance (REVIEW-14 harness): 15/15 checks — goal axio-goal-1795303814669-guieoi VERIFIED with 1199 real tokens, loop-owner trace live in the journal.',
    'P3 measurement audit: 51 captures Dark/Light × 1366/1600/1920 + narrow 450 — 0 unnamed, 0 small targets, 0 contrast AA failures, min font 12px on the current bundle including Graph V2.',
    'Performance baseline: foldEvents 1,080 events p50 1.6ms; buildGraphV2 120 tasks p50 3.1ms; eventsSince idle p50 1.8ms; replay mid-seq p50 1.0ms (win32, node 24, 16 cpus).',
  ],
  findings: [
    'E02 remaining gap: the G3 observability service classifier does not yet map canonical events from the bridge dispatcher path into spans (0 spans returned for a live session that ran model+tool). The rpc wire, service mount, and transport are confirmed working — the gap is in the span classifier rules inside the G3 package (not bridge-side).',
    'E02 separate gap: the host client-modules manifest publisher omits client rows for experimental out-of-tree plugins (the boot wire has no row for @deepseek-ai/dsh-axioren-observability even though the profile bundle list includes it) — host-side publisher change needed, documented with probe evidence.',
    'Direct session-list label masks overflow (230/159px) — DSH-shared chrome, intentional truncation, flagged for review.',
    'Scenario C (concurrent workers): the runtime supports maxWorkers=2 with in-process isolation, but a dedicated concurrent-worker E2E has not been run — keeping PARTIAL per your instruction.',
  ],
  questions: [
    'Do you accept the master goal completion at this HEAD, given the evidence for all 6 phases and the 13 FINAL EXIT CRITERIA?',
    'E02 has two quantified gaps (G3 span classifier + host client-bundle publisher) — should these be tracked as G3-owner handoffs or escalated to the host team?',
    'What is the next product milestone after this master goal?',
  ],
  nextActions: [
    'If accepted: the master goal is closed; the remaining P4 E02 items are tracked as G3/host handoffs.',
    'If CONDITIONAL: implement the fixes you rank first, re-run the measurement harness and ladder, and send REVIEW-15.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)
console.log('PAYLOAD SAVED:', requestId, body.length, 'chars')

// --- Direct CDP send on :9223 ---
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

// Focus the composer.
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await new Promise(r => setTimeout(r, 500))

// Insert the text via Input.insertText (bypasses keyEvent composition issues).
const escaped = body.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await send('Input.insertText', { text: body })
await new Promise(r => setTimeout(r, 1000))

// Verify the text landed.
const check = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
const typedLen = check.result.value ?? 0
console.log('TYPED LENGTH:', typedLen, '/ expected:', body.length)
if (typedLen < body.length * 0.5) { ws.close(); throw new Error(`typing failed: only ${typedLen}/${body.length} chars`) }

// Click the send button via DOM.
await send('Runtime.evaluate', { expression: `
  const container = document.querySelector('[data-chatgpt-composer]')
  const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
  const send = [...(footer?.querySelectorAll('button') ?? [])].find(b => /^(gửi|send)$/i.test(b.getAttribute('aria-label') ?? ''))
  if (send && !send.disabled) { send.click(); 'clicked' } else { 'not-found' }
`, returnByValue: true })
await new Promise(r => setTimeout(r, 3000))

// Verify the message landed (composer released).
const verify = await send('Runtime.evaluate', { expression: `JSON.stringify({composerLen: document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0})`, returnByValue: true })
const composerLen = JSON.parse(verify.result.value).composerLen
console.log('COMPOSER AFTER SEND:', composerLen)
ws.close()

if (composerLen > 0) throw new Error(`composer not released (len ${composerLen})`)
console.log('MESSAGE SENT ✓')

// Update bridge state.
const state = loadState()
state.requests[requestId] = { status: 'sent', sentAt: new Date().toISOString(), bodyLength: body.length, bodyFingerprint: 'manual-cdp-send' }
state.lastSentMessageId = `${requestId}@manual`
state.bridgeStatus = 'AWAITING_RESPONSE'
const { saveState } = await import('./bridge.mjs')
saveState(state)

// Wait for response.
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length }, null, 2))
