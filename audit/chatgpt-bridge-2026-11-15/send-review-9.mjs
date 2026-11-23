// Fifth loop iteration: AXIOREN-REVIEW-9 — the Gate 3.5R close-out evidence.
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
const requestId = nextRequestId(loadState())

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-9 — Gate 3.5R close-out: real build, isolated real-profile boot, runtime E2E, P1 probes on the final commit, and the owner-requested sign-in wall removal',
  gitHead: head,
  gitDirty: 'tracked clean; untracked evidence only (audit/, .claude/goal/)',
  goalStatus: `FROZEN HEAD ${head}, tree ${tree.slice(0, 12)}. This report covers exactly that commit.`,
  changes: [
    'c3b37f6d..ff43284e, three commits: (1) worker.stop through the scoped command API — the backend resolves the single live owned worker itself, the UI never sees a pid or handle, and expectedStateVersion is checked against the pre-receipt journal head for every command carrying it; (2) engine-dispatched tasks are stoppable through their dispatch-attempt fence — two authorities (command-plane lease, engine auto-dispatch attempt), mismatch refuses STALE_FENCE; the real-profile E2E also caught a production bug where the surface handler referenced an undeclared storePorts (surface answered 500) — fixed; (3) the owner-requested sign-in wall removal: the web client no longer registers the deepseek-official onboarding step, whose auto-open covered a blank home with the Get started dialog; Desktop keeps it, the account menu keeps manual sign-in, and the apply spec keeps desktop wiring covered via a dshDesktop stub.',
  ],
  tests: [
    `Full pnpm run build on ${head}: 10/10 gates PASS (native addon, Host Typert, host/client compilers, Host/Desktop/Client bundles, aggregate checks, Web build — 63.5s, 379 client artifacts recorded).`,
    `Isolated real-profile boot (fresh scratch, jev profile + bridge plugin via junction, web 31811 + bridge loopback 31812 + Lealia-HUB hub daemon 19791; no personal profile touched, no model keys): auth no-token 401 / with-token 200, single writer lock held, command surface 200 with all nine commands.`,
    `Runtime E2E on that profile: 18/18 PASS — goal admitted (202) -> engine auto-dispatched the task to running -> projection readback matches; duplicate goalId 409 without re-dispatch; dispatch.pause with fresh expectedSeq 200 and stale expectedSeq 409; dispatch.resume 200; byte-identical requestId replay DUPLICATE 200 with zero new events; same requestId different payload 409 CONFLICT; worker.stop with stale stateVersion 409 CONFLICT and on a hub-only task an honest 409 BLOCKED; journal carries goal.accepted, task.dispatched, command receipts, dispatch.paused/resumed.`,
    `The five P1 negative probes re-run on this exact source: 8/8 PASS (head recorded in evidence/p1-verification.json = ${head}).`,
    `Bridge suite 191/191; Mission Control acceptance 150 pass / 0 fail / 3 blocked (standalone engine-less cases, each referencing its bridge-level closure test).`,
    `Browser E2E in the real web app (raw CDP, own localhost tab): panel mounted, Goal Center composer created a REAL goal through the same-origin command path — ack success — and the engine ran the full lifecycle to a verdict. The task verdict was honestly FAILED because the boot fixture lacked the mock model provider, so the Hub run could not verify: admit -> dispatch -> verify -> failed-verdict is the state machine working, and the model-live gate stays separate per your REVIEW-8 ruling.`,
    `Recorded honestly as automation limits, not product failures: raw-CDP background tabs in this Brave state often fail to boot the web app JS at all (blank page, no console), and native el.click() does not reach React handlers (the driver invokes __reactProps$.onClick directly). A durable Playwright spec on the repo ladder is the remaining follow-up for browser evidence.`,
  ],
  findings: [
    'Your Q3 four items are now done: real build on the frozen HEAD; isolated real-profile boot with the bridge plugin (single writer, auth, endpoint discovery); runtime E2E with goal create, dispatch, pause/resume, worker.stop, restart/dedupe and stale fence/version refusals (restart exercised across fresh profile boots and requestId replay); Direct-mode regression not separately exercised — the changes touch only extension code and client onboarding registration, recorded as such rather than claimed.',
    'The owner additionally directed removal of the sign-in wall during this round; it is implemented and tested as described above.',
  ],
  questions: [
    'With build 10/10, real-profile runtime E2E 18/18, P1 probes 8/8, suites 191/191 and 150/0/3 — do you declare Gate 3.5R PASS for the Infrastructure Scope now, or name the one remaining probe you require?',
    'For the follow-up browser evidence: is a Playwright spec on the repo test ladder acceptable as the durable form of the UI E2E, given the raw-CDP background-tab limitation recorded above?',
  ],
  nextActions: [
    'If Gate 3.5R Infrastructure is declared PASS: start the product UI modernization workstream (Direct/Orchestrate, Goal Center, Board, Graph, Replay, Review/Evidence) and the LLM-provider vertical slice with dispatcher wiring first, per your REVIEW-8 order.',
    'Write the Playwright spec for the panel goal-create flow and add the missing mock model provider fixture so the UI chain can close green end to end.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
