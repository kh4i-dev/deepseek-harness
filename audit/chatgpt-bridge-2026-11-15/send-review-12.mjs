// REVIEW-12 — P1–P3 closure + G1 universal dispatcher landed; requests Gate
// 3.5R product-slice acceptance plus direction for P4 / remaining seam work.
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
const requestId = priorState.requests['AXIOREN-REVIEW-12']?.status === 'failed'
  ? 'AXIOREN-REVIEW-12'
  : nextRequestId(priorState)

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-12 — post-gate-3.5R product slice: P1–P3 closed, P2 verified, G1 dispatcher lands with live NIM token tracking; requesting product acceptance and direction on remaining seam items',
  gitHead: head,
  gitDirty: 'tracked clean on these paths; untracked evidence/diag only',
  goalStatus: `Frozen HEAD ${head}, tree ${tree.slice(0, 12)}. All verification against audit/review12/live-events.jsonl replay — 1 goal, 1 task, 1 member, 3 executors.`,
  changes: [
    'P1 Dispatch Control single-toggle guard — replaced dual Pause+Resume buttons with exactly-one visible button gated on dispatchState throughout BoardView (~line 1235), AppsView (~line 1681), and InspectorOverview (~line 1957). Rule: null when pauseCount==resumeCount==0; "paused" when pause > resume; else "open". Verify: each of the three surfaces renders one valid toggle state at a time.',
    'P2 Contextual Inspector — four routing paths wired from click targets to their own inspector panel: (1) Apps tab executor card → ExecutorDetail with health/runtime/capabilities; (2) Board tab goal heading → GoalSummary; (3) Review tab task row → TaskDetail with timeline transitions; (4) Overview body recent-goal chip → GoalSummary. Null state shows overview when no recent goal. Close button returns to source view. Tested via diag-p2-inspector.mjs: 26/26 assertion PASS dark+light × 4 click-through sequences; 0 console errors, 0 HTTP failures. Evidence: audit/ui-redesign/after-context/results.json head f0b9e6c0, screenshots executor-detail-{dark,light}.png etc.',
    'BUG FIXED concurrently with P2: BoardView crashed every workspace boot via ReferenceError: census is not defined — board.census was destructured but never extracted from board at top of BoardView. Fix: const census = board?.census ?? null inserted at line ~820. Verified after fix via probe-all.mjs that every selector now fires; BoardView tab renders without error. This was a PRE-EXISTING regression (not introduced by these reviews).',
    'P3 CurrentRun Activity Timeline — added collapsible details block inside CurrentRun showing task.detail.transitions as seq→from→to timeline events with reason (truncated to 90 chars); renders "No activity recorded" when empty.',
    'G1 Universal Dispatcher landed — commit a7dbd956 made DispatcherExecutor a third in-process executor (model → tool_calls → schema validator → policy engine → filesystem adapter → tool result → verify/review). Commit f0b9e6c0 folded real NIM usage into the axio.task.budget.used projection so usedTokens reports token counts actually returned by the model, not an estimate. Policy gate lives in ONE source (engine.resolvePolicyConfig); filesystem adapter enforces again defensively. Budget stops TRIGGER calls before they exceed tokenBudget (in-flight call can overshoot — documented). Missing NIM key ⇒ executor unavailable, task blocked with clear verdict — NO faux fallback. Five dispatcher-executor tests covering: spec.dispatcher routes correctly, full pipeline VERIFIED end-to-end, policy deny rejects out-of-scope writes, runtime budget hard-stops below threshold, zero-usage publishing guarded. All pass.',
  ],
  tests: [
    'Bridge unit suite: 205/205 PASS (all suites green; P0-P4 admission, dispatch, contracts, dispatcher-executor, client-wiring).',
    'Dispatcher-executor: 10/10 PASS standalone (E1-E4 + negative controls).',
    'Client-wiring: 5/5 PASS (slot registration, tab list coverage, Agents tab rendering, members reachability, default tab).',
    'Typecheck: node --check passes on both extensions/jev-hub-bridge/lib/client.js and orchestration-views.js.',
    'Host-bundle failure confirmed pre-existing (fails on clean HEAD too, unrelated to these edits).',
    'P2 inspector evidence: 26/26 PASS — diag-p2-inspector.mjs against replay profile audit/gate35-closeout/boot-profile.mjs feeding 1 goal + 3 executors through /orchestration?seq=N.',
  ],
  findings: [
    'P2-08 single-agent-loop requirement NOT MET: DispatcherExecutor still invokes ToolDispatcher.runLoop (ds h-side loop) alongside its own DSH loop — per independent reviewer comment, should reuse existing DSH provider/model/session/tool execution instead of adding another loop.',
    'NIM provider/provider selection still lives under AXIO_NIM_KEY env passthrough rather than being unified with existing DSH LLM-provider mechanism; UI reads axio.dispatcher.run snapshot fields directly rather than from canonical Session events.',
    'Apps Center visual cleanup (P4) pending: raw journal counters (event-head, pause-count, resume-count, budget count) shown in AppCard; health statuses OFFLINE/UNKNOWN/UNSUPPORTED/HEALTHY not yet distinguished; executor display names are terse but details lack adapter/runtime context.',
  ],
  questions: [
    'Gate 3.5R product-slice acceptance: with P1–P3 closed, P2 verified, and G1 dispatcher running with real NIM token accounting, do you close the product slice at this HEAD?',
    'Single-agent-loop requirement (findings #1 above): should we reuse the existing DSH provider/model/session/tool extension point to replace ToolDispatcher.runLoop rather than keeping the duplicate production loop?',
    'Next priority direction: P4 Apps Center visual cleanup (journal counters, health statuses, short names) OR begin the NIM-providing seam unification with DSH?',
  ],
  nextActions: [
    'If accepted: ship P4 cleanup (move raw journal counters into Diagnostics section, add health status badge per executor, shorten display names leaving adapter/runtime in hover), then address the single-agent-loop unification per your guidance.',
    'If rejected: implement fixes requested, re-run the full bridge + dispatcher + client-wiring suites, and present a revised product-slice screenshot set for the next gate.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
