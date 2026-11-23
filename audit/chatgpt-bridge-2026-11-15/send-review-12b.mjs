// REVIEW-12 retry — the 13:12 send failed (SENT_NOT_ONCE, marker never landed;
// verified the current transcript window does not contain it, so a retry cannot
// duplicate). Payload updated with the two milestones that landed after the
// failed attempt: the measured Quiet Workspace consolidation and the AXIOREN
// Observability plugin compile/bundle milestone. Ends by asking ChatGPT to
// author the NEXT GOAL as a WritingBlock.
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
const dirtyCount = git('status', '--porcelain').split('\n').filter((line) => line.trim()).length
const priorState = loadState()
const requestId = priorState.requests['AXIOREN-REVIEW-12']?.status === 'failed'
  ? 'AXIOREN-REVIEW-12'
  : nextRequestId(priorState)

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-12 (retry of the 13:12 send that never landed) — post-gate-3.5R product slice: P0-P4 closed, P2 verified, G1 dispatcher with live NIM token tracking, measured UI consolidation, and a new Observability plugin; requesting product acceptance AND the next GOAL as a WritingBlock',
  gitHead: head,
  gitDirty: `${dirtyCount} dirty path(s): AXIOREN Observability package (new), tsconfig aggregates, catalog regeneration artifacts, plus other workstream files we did not touch this session`,
  goalStatus: `Working tree at HEAD ${head}, tree ${tree.slice(0, 12)}. Product-slice verification against audit/review12/live-events.jsonl replay — 1 goal, 1 task, 1 member, 3 executors. UI consolidation evidence per audit/ui-redesign/ (measured before/after).`,
  changes: [
    'P1 Dispatch Control single-toggle guard — replaced dual Pause+Resume buttons with exactly-one visible button gated on dispatchState throughout BoardView, AppsView, and InspectorOverview. Rule: null when pauseCount==resumeCount==0; "paused" when pause > resume; else "open".',
    'P2 Contextual Inspector — four routing paths wired from click targets to their own inspector panel: executor card -> ExecutorDetail (health/runtime/capabilities), goal heading -> GoalSummary, Review task row -> TaskDetail with timeline transitions, Overview recent-goal chip -> GoalSummary. Evidence: diag-p2-inspector.mjs 26/26 PASS dark+light x 4 click-through sequences, 0 console errors, 0 HTTP failures.',
    'BUG FIXED concurrently with P2: BoardView crashed every workspace boot via ReferenceError: census is not defined — PRE-EXISTING regression, fixed and verified via probe-all.mjs.',
    'P3 CurrentRun Activity Timeline — collapsible details block showing task.detail.transitions as seq->from->to timeline events with reason; "No activity recorded" empty state.',
    'G1 Universal Dispatcher landed — DispatcherExecutor as a third in-process executor (model -> tool_calls -> schema validator -> policy engine -> filesystem adapter -> tool result -> verify/review). Real NIM usage folded into axio.task.budget.used so usedTokens reports token counts actually returned by the model. Policy gate lives in ONE source (engine.resolvePolicyConfig). Missing NIM key => executor unavailable, task blocked with clear verdict — NO faux fallback.',
    'NEW (2026-11-21 evening) — Quiet Workspace UI consolidation measured, not eyeballed: AA contrast errors Orchestrate 116 -> 0 (worst 2.28:1 -> 5.21:1; root cause was state-green-500 used as TEXT color, fixed with mark/ink token pairs), Direct 39 -> 0 (5.55:1); min font 8px -> 12px; inline-styled 40% -> 5%; 51 captures per run in audit/ui-redesign/. Merged-bundle verification: bridge 174/174, command-plane 30/30, client-wiring 5/5, client package suites 2,226/2,226, build:check 2/2, build:artifacts gates 8/8. AXIOREN Playwright suite 9/9 standalone on the same tree. Full Windows test:web replay lane shows 123 pre-existing failures unrelated to this work — proven by a control run with the redesign CSS stashed (identical 45 test:gui fails) and documented in audit/ui-redesign/e2e-results/RESULTS.md.',
    'NEW (2026-11-21 evening) — AXIOREN Observability plugin compiled + bundled clean: packages/experimental/axioren-observability. Host: a Service class derives telemetry from the canonical session journal via ctx.on(session/event), classifies events into spans, buffers behind a bounded queue, writes node:sqlite (WAL) when storagePath is configured, and serves the browser over rpc /axioren-observability spans.list (zod-validated, cursor-based). Client: function plugin registering locale ns axioren (en+zh), a sidebar entry, and a five-tab dashboard (trace/cost/errors/performance/export) through the slots contract with a defineStore-backed panel. Typecheck: package host+client AND both root aggregates 0 errors; gates green: verify-client-ui-i18n, verify-plugin-entry-exports, verify-package-meta, verify-client-packages, verify-export-jsdoc, cordis catalog regeneration. Known limits recorded in the README: cost/performance tabs await usage/duration producers; the REAL-composition Loader test is still pending; spans are flat (no parent/child nesting yet).',
  ],
  tests: [
    'Bridge unit suite: 205/205 PASS at the product-slice HEAD; consolidated-bundle re-run 174/174 + command-plane 30/30 + client-wiring 5/5 after the UI merge.',
    'Dispatcher-executor: 10/10 PASS standalone (E1-E4 + negative controls).',
    'Client package suites: 2,226/2,226; build:check 2/2; build:artifacts gates 8/8.',
    'Observability package: tsc -p tsconfig.host.json and tsconfig.client.json zero errors (per-package AND both root aggregates); tsdown bundles built (lib/index.js 15.4 kB ESM, lib/client.js 11.9 kB CJS).',
    'AXIOREN Playwright suite 9/9 standalone; Windows replay-lane failures classified pre-existing via the CSS-stash control run.',
    'P2 inspector evidence: 26/26 PASS against the replay profile feeding 1 goal + 3 executors through /orchestration?seq=N.',
  ],
  findings: [
    'P2-08 single-agent-loop requirement NOT MET: DispatcherExecutor still invokes ToolDispatcher.runLoop (DSH-side loop) alongside its own loop — should reuse the existing DSH provider/model/session/tool execution instead of a second loop.',
    'NIM provider selection still lives under AXIO_NIM_KEY env passthrough rather than the unified DSH LLM-provider mechanism; the dispatcher UI reads axio.dispatcher.run snapshot fields directly rather than canonical Session events.',
    'Apps Center visual cleanup (P4) pending: raw journal counters in AppCard, health statuses not yet distinguished, terse executor names.',
    'The Observability dashboard polls over rpc; push/streaming and OTLP export are deferred, and no other package consumes the spans yet.',
  ],
  questions: [
    'Gate 3.5R product-slice acceptance: with P0-P4 closed, P2 verified, G1 dispatcher running with real NIM token accounting, the measured UI consolidation, and the Observability plugin compiling clean — do you close the product slice at this HEAD?',
    'Single-agent-loop requirement: should we reuse the existing DSH provider/model/session/tool extension point to replace ToolDispatcher.runLoop rather than keeping the duplicate production loop?',
    'NEXT GOAL: please author the next GOAL as a WritingBlock (objective, scope in/out, measurable acceptance criteria, risk/mitigation) covering your chosen priorities among: (a) single-agent-loop unification with DSH, (b) P4 Apps Center cleanup, (c) wiring the new Observability dashboard into the product UI (it currently lives as an optional sidebar plugin), (d) S1 JEV adapter handoff if that stays in scope. Keep the no-second-engine/no-second-event-store constraints.',
  ],
  nextActions: [
    'On acceptance: execute the WritingBlock you author as the next goal, starting with the single-agent-loop decision and Apps Center cleanup in the order you set.',
    'If rejected: implement the requested fixes, re-run the full bridge + dispatcher + client-wiring + typecheck suites, and present a revised evidence set.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree: tree.slice(0, 12) }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
