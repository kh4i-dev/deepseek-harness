// REVIEW-13 — UI/UX report with measured evidence and fresh screenshots; asks
// ChatGPT to grade five UX axes (1-10), name the top fixes, and give a verdict.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { sendReview, awaitResponse, loadState, nextRequestId, composeReview } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

const head = git('rev-parse', '--short', 'HEAD')
const tree = git('rev-parse', 'HEAD^{tree}')
const priorState = loadState()
const requestId = priorState.requests['AXIOREN-REVIEW-13']?.status === 'failed'
  ? 'AXIOREN-REVIEW-13'
  : nextRequestId(priorState)

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-13 — UI/UX report: measured workspace (51 fresh captures, 2659 measured text nodes) after G1 live acceptance + G2 Apps Center functional + G3 observability runtime; requesting a UI/UX GRADE',
  gitHead: head,
  gitDirty: 'clean; untracked audit evidence + one stray lockfile only',
  goalStatus: `HEAD ${head}, tree ${tree.slice(0, 12)}. DSH goal "native" (G1) COMPLETE: live acceptance 15/15 (goal axio-goal-1795303814669-guieoi VERIFIED, nvidia-nim/glm-5.3-flash, 1199 real tokens, 1 dispatch, loop-owner trace in the live journal). G1-A11 ladder 10/10. Bridge suite 233/233.`,
  changes: [
    'Measured UX (51 screenshots = 7 surfaces x Dark/Light x 1366/1600/1920 + inspector + narrow 450; numbers from audit/ui-redesign/uiux-report-2026-11-22/measurements.json):',
    '- Contrast: 0 AA failures across 2,659 measured text nodes; worst ratio 5.21:1 (light) / 6.37:1 (dark) — all >= AA 4.5:1. Previous worst was 2.28:1 before the tokenized design system.',
    '- Focus ring: 17/17 workspace controls show a visible focus ring. Narrow 450px stacks the inspector under the main column (PASS).',
    '- Smallest font: 11px — exactly 6 nodes, all the "Diagnostics" label on Apps (target >= 12px).',
    '- Overflow boxes: 60, ALL inside Direct (session-list label mask 230/159px + scroll region 6px) — intentional truncation in the DSH-shared chrome, flagged for review.',
    '- Small hit targets (<24px): 21 (Direct "New session" 24px; Work one 13x13 input). Unnamed controls: 12 — Work composer textarea has no accessible name + one 13x13 input.',
    'Surface inventory (each has Dark+Light screenshots at 1366/1600/1920):',
    '- Work: composer -> command plane -> journal -> projection (E2E ladder). Board: goal cards + exactly-one dispatch toggle gated on dispatchState. Board+Inspector: 4 click-through routes (GoalSummary / TaskDetail with transition timeline / ExecutorDetail), 26/26 assertions.',
    '- Direct: composer + session picker (DSH-shared chrome); model identity visible after reload. Graph: labelled executor nodes (no mislabelled dsh tags). Replay: journal transport, text+aria controls.',
    '- Apps/Extensions (G2): REAL adapter registry UI — per-adapter ENABLED/DISABLED badge (journal state, distinct from runtime health), disabledReason, Test connection / Enable / Disable buttons posting through the real command plane with durable requestId receipts; NO fake configure/add/reconnect buttons (surface-driven); Diagnostics separated from metadata. G2-A09 click-through PASS in the ladder.',
    '- Agents: executor catalog with capability metadata (8 declared capabilities, supported/unsupported + reason per executor). Observability (G3): sidebar-right panel with trace/cost/errors/performance/export tabs, real parent/child span hierarchy from SQLite, bounded polling.',
    'G1 single-loop reflected in UI: loop-owner trace (axio.task.loop.owner open/close) present in the live journal (G1-A01 live PASS); task.cancel reaches the running loop owner and settles the task blocked "cancelled by operator" — UI shows the terminal state honestly; capability metadata makes UNKNOWN != OFFLINE != UNSUPPORTED != HEALTHY visible.',
  ],
  tests: [
    'Measurement run: audit/ui-redesign/audit-current.mjs against a REAL booted profile replaying the live journal (goal VERIFIED included); 51 PNGs in audit/ui-ux-report-2026-11-22/; checks 7/7 (host boots, workspace opens, narrow stacking, focus rings, Direct composer, 0 console errors, 0 failed HTTP).',
    'Bridge unit suite 233/233; Playwright ladder 10/10 (goal VERIFIED, pause/resume across reload, duplicate dispatch, live Stop Worker, 10 tabs, Apps adapter click-through G2-A09, graph labels, honest hub-rejected).',
    'Live G1 acceptance: 15/15 checks (AXIOREN-REVIEW-12 harness re-run) — includes the new "Loop-owner trace recorded for the attempt (G1-A01)" check PASS on a live journal.',
  ],
  findings: [
    'Apps "Diagnostics" label renders at 11px (6 nodes) — below our own 12px floor.',
    'Work composer textarea has no accessible name (plus one 13x13 unnamed input) — a11y debt, 12 unnamed controls total.',
    '21 small hit targets across Direct/Work/Board/narrow.',
    'Direct session-list label masks overflow (230/159px) — DSH-shared chrome, intentional truncation but worth a review.',
    'Replay/Graph density and mixed EN/VI copy persist from REVIEW-12 (not addressed this round).',
  ],
  questions: [
    'GRADE the UI/UX on five axes, 1-10 each with one-line justification: (1) contrast & legibility, (2) information architecture & navigation (tabs + inspector routing), (3) functional UX depth (real adapter ops, observability, single-loop controls), (4) honest states (UNKNOWN vs OFFLINE vs DISABLED vs HEALTHY, no fake buttons), (5) responsiveness (450px -> 1920px).',
    'Which TWO UX items from the findings list should we fix first, and why?',
    'Given the measured evidence, is the UI/UX at PASS, CONDITIONAL PASS, or FAIL — and what single change would most raise the grade?',
  ],
  nextActions: [
    'Fix the two items you rank first, re-run the measurement harness (51 captures) and the ladder, and send REVIEW-14 with the before/after deltas.',
    'Keep Apps/observability UI surface-driven: no button without a real command behind it.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
