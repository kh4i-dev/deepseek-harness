// Seventh loop iteration: AXIOREN-REVIEW-11 — the Gate 3.5R closure verdict
// REVIEW-10 made possible. Composed while the bridge was unavailable (Brave was
// running without the debug port); sent the moment CDP is back.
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
// Retry semantics: a FAILED attempt keeps its id (retryCounters tracks it);
// only a fresh request takes the next number. Never skip an id because an
// earlier attempt failed inside the guard — nothing was sent.
const requestId = priorState.requests['AXIOREN-REVIEW-11']?.status === 'failed'
  ? 'AXIOREN-REVIEW-11'
  : nextRequestId(priorState)

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-11 — Gate 3.5R closure verdict: all four conditions you set in REVIEW-10 are implemented and green on the repo ladder; requesting the PASS/FAIL verdict for infrastructure + UI command integration',
  gitHead: head,
  gitDirty: 'tracked clean after this round; untracked evidence only (audit/, .claude/goal/)',
  goalStatus: `Frozen HEAD ${head}, tree ${tree.slice(0, 12)}.`,
  changes: [
    'The four REVIEW-10 closure conditions, each with its proof: (1) Live Worker Stop — Playwright clicks the real Stop button while the faux worker is alive; the journal shows exactly 1 dispatch, 0 recovering, an axio.task.interrupted "stopped by supervisor", a blocked terminal state and no second worker (the supervised-stop fix 32293979 plus the surface-refresh fix d64e9fb2 that made the button appear at all); (2) Direct Mode smoke (962d89be) — session, composer, model picker and queue affordance through real UI, keyless, and the sign-in wall stays gone; (3) duplicate dispatch + process cleanup (18a853a1) — a verified task has exactly 1 axio.task.dispatched + 1 axio.task.spawn.intent, 0 recovering, and leaves the surface stoppable list when done; (4) the Playwright spec now runs on the DEFAULT ladder (b1c6a964), skipping only when the built CLI or harness is genuinely missing, and any app failure FAILS.',
    'R1 runtime crash injection is now RUNTIME-proven (3d117ae6): a real goal was driven to verifying, the whole host process tree was taskkill/F mid-verify, and a second host booted over the SAME journal — 15/15 checks: one dispatch, one spawn intent, zero recovering detours, the artifact sha and mtime UNCHANGED (the write was never repeated), contiguous journal seq, verified verdict. Setting it up also caught a real harness defect: the boot script derived the loopback port as web+1 while the OS handed that sequential port to the hub daemon, so every free-port boot silently lost the bridge loopback server (EADDRINUSE; the ladder never noticed because it drives same-origin only) — all four ports are now probed independently.',
    'The ladder spec itself was migrated to the workspace UI after the retired sidebar panel left six tests driving dead selectors (badge=0/tabs=0, honest 172s failures): every orchestration test now enters through the workspace sidebar entry (194ba430), and a UI-milestone law was recorded — every UI change re-runs the ladder spec before commit, because unit tests do not cover the DOM and this drift survived ten commits.',
    'Product UI per your section B, all verified in the running app: the AXIOREN workspace owns the full-width main column with six tabs Work/Board/Graph/Review/Agents/Replay (66bb9af1, a824fa57); a Direct|Orchestrate selector where Direct hands off to the one-session assistant (28c21b74); one type scale, nothing under 12px (e2c82238); measured contrast LIGHT 5.8:1 / DARK 6.67:1 with 0 failing samples — after fixing a REAL white-on-white bug where the selected mode pill used a dark-scheme token that resolved near-white (8fc50aa2); AXIOREN branding through the brand slots the shell declares, so "DSH Local Build" is gone from the chrome (002c62b0); an inspector that carries runtime metrics, dispatch gates and the five most recent goals when idle (ea8b1ddb); header status pills (3af3f93c); the graph layout now comes from the server sized for the wide column, and a ladder test draws labelled nodes from a goal created in the UI (8e64fc77).',
    'This round the spec itself was migrated to the workspace UI: the retired sidebar panel no longer mounts, so the six older tests still drove dead selectors (badge=0, tabs=0) and failed honestly on the ladder. All orchestration tests now enter through the workspace sidebar entry; two new tests pin the six working tabs and the data-bearing graph.',
  ],
  tests: [
    'Closure suite on the repo ladder: 8/8 PASS sequentially (goal create -> VERIFIED with a real DSH worker; pause/resume across reload through inspector buttons; live-worker Stop through the real board button; duplicate-dispatch + cleanup; Light/Dark with zero page errors; hub-routed goal rejected honestly; workspace tabs; graph with data).',
    'Bridge suite 197/197, including five client-wiring tests whose negative control was demonstrated by re-introducing the bug and watching them FAIL. MC acceptance 150 pass / 0 fail / 3 blocked (the engine-less standalone cases, closed at bridge level). P1 negative probes 8/8. Build 10/10 gates refreshed on the current tree this round.',
    'Evidence: audit/gate35-closeout/ (screenshots per tab and scheme, live-stop-check 9/9, diag scripts that assert state before capturing), audit/bridge-verification-2026-11-15/ (P1 probes), extension test suite for the bridge.',
  ],
  findings: [
    'DSH-side seam 1 — product title: DSH_CLIENT_TITLE is substituted in the HTML transform only, not in the module graph, so the client falls back to the locale string and overwrites the correct <title> at runtime; a plugin cannot fix it because the locale registry rejects re-registering common/en. Served HTML is correct after a DSH_CLIENT_TITLE=AXIOREN build; document.title is not. Needs a DSH-side define or a locale-override seam.',
    'DSH-side seam 2 — shell navigation: the sidebar renders exactly eight slots and none accepts arbitrary nav rows, so the section-B nav model (Sessions/Goals/Agents/Settings replacing DSH chrome) is impossible from a plugin. AXIOREN owns its main panel, brand slots and status strip only. Decision needed: keep the DSH nav (services stay) or add a nav seam upstream.',
    'Bridge availability: Brave was running this round but WITHOUT --remote-debugging-port (16 processes, no flag, all debug ports closed), so attaching was impossible without restarting the owner browser, which the directive forbids. This review was composed at the frozen checkpoint and sent when CDP returned; nothing was sent twice.',
  ],
  questions: [
    'With the four conditions green on the default ladder, do you close Gate 3.5R (infrastructure + UI command integration)?',
    'The two DSH-side seams (title, nav): should AXIOREN keep requesting them upstream, or accept the current shell and invest the effort in the product surface instead?',
    'Next milestone priority: the AXIOREN Apps Center/Settings panel, or the dispatcher wiring with the selective Lealia-HUB LLM-provider port (same vertical slice)?',
  ],
  nextActions: [
    'Every UI milestone from here ships full-window Dark+Light screenshots, Direct and Board/Graph views, before/after for the touched area and the DSH residue removed, per your section D.',
    'Then: Apps Center/Settings as an AXIOREN-owned panel; dispatcher wiring into the application path; the selective LLM provider port along one vertical slice; REVIEW-12 with the real app screenshots.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
