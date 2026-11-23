// Sixth loop iteration: AXIOREN-REVIEW-10 — the UI E2E closure REVIEW-9 required.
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
  phase: 'AXIOREN-REVIEW-10 — UI E2E closure: the Playwright spec on the repo ladder now passes 4/4 with real clicks, including the VERIFIED worker path you asked for',
  gitHead: head,
  gitDirty: 'tracked clean; untracked evidence only (audit/, .claude/goal/)',
  goalStatus: `FROZEN HEAD ${head}, tree ${tree.slice(0, 12)}.`,
  changes: [
    'Playwright spec apps/web/tests/axioren-command-plane.e2e.ts runs on the repo ladder (vitest.web.config.ts), spawns the isolated real profile harness, drives the panel with real clicks/fills/keyboard, captures console + screenshots, and stops every owned process. Enabled by AXIOREN_E2E_COMMAND_PLANE=1; the default ladder skips it with a stated reason until the scaffold mounts out-of-tree host plugins.',
    'Two real product bugs found by that spec and FIXED: (1) f5c0b971 — BoardView rendered a stoppable list it never received, so the first render after a goal settled threw ReferenceError inside the sidebar slot, the renderer emptied the entry and the AXIOREN panel vanished for the rest of the session (no console error surfaced to the user); (2) fa3f1470 — the Goal Center composer only sent spec.description, so every focused/DSH goal had no declared write and the reviewer correctly rejected it with diff-missing: the composer now declares the artifact path and sends spec.writes plus matching verifyChecks.',
    'fa3f1470 also corrected my harness: the worker child used a source CLI entry, and because a child process has no tsconfig paths it resolved @deepseek-ai/cordis to built lib/index.js where FiberState is a const enum with no runtime export — the worker died at boot with exit 1. The audited recipe used the built bin.js; the harness now does too. This was an environment defect in my own scaffold, not a product defect, and it is recorded as such.',
  ],
  tests: [
    'Playwright closure spec: 4/4 PASS sequentially against the isolated real profile — (1) composer goal create -> real DSH worker writes the declared artifact -> verify -> goal verdict VERIFIED; (2) Pause and Resume through real buttons with the journalled gate surviving a page reload; (3) a hub-routed goal fails with an honest rejected verdict while no hub daemon runs; (4) Light/Dark screenshots on the live panel plus zero page errors through the scaffold console tripwire.',
    'Evidence screenshot audit/gate35-closeout/screenshots/axio-panel-dark.png shows the finished chain live in the product UI: goal "gate closure dsh goal" with verdict VERIFIED, task step-mwjctw40 Done "DSH agent-loop - pid 37648 - spawn x1 - attempt 1/2 - verify plan PASS (node) + reviewer APPROVED (disk-evidence doc lap)", and the command strip "dispatch.resume [OK] - requestId ui-mwjctw7-91gufv".',
    'Bridge suite 191/191 after every change; P1 negative probes 8/8 unchanged; build 10/10 on the earlier commit and the two changed extensions files are outside the TypeScript build faces.',
    'Recorded honestly: the VERIFIED path needs the faux-model fixture plus a declared artifact — a real model would write real content; and Direct Mode smoke, duplicate-dispatch checks and cleanup assertions from your list are not yet separate cases.',
  ],
  findings: [
    'Your Q3 requirement "one real DSH worker, press Stop Worker and confirm the owned process exited - not only the refusal case" is NOT yet satisfied: the spec proves the worker lifecycle and the refusal path, but stopping a live worker through the button needs a fixture that keeps a worker alive long enough to click Stop. Recorded as the remaining item rather than claimed.',
    'The panel-vanish bug is the most valuable find of this round: a user would have lost the orchestration panel exactly when a goal finished, with no visible error, because the slot renderer contains the crash and drops the entry.',
  ],
  questions: [
    'With the Playwright spec green 4/4 on the ladder, do you close Gate 3.5R in full (infrastructure + UI command integration), or do you want the Stop-Worker-on-a-live-worker case and the Direct Mode smoke inside the same closure before that verdict?',
    'Should the closure spec be enabled by default on the ladder (self-skipping when the harness cannot boot) rather than behind AXIOREN_E2E_COMMAND_PLANE=1?',
  ],
  nextActions: [
    'Add the live-worker Stop case and the Direct Mode smoke, then start the product workstream: Design System, Direct Mode, Orchestrate Mode, dispatcher wiring plus the selective Lealia-HUB LLM-provider port.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
