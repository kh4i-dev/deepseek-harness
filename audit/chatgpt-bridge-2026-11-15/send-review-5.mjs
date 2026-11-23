// Third loop iteration: report the executed Q3/Q4 architecture (command plane in
// the single-writer host, UI command path), the three formerly blocked acceptance
// cases now closed at bridge level, and the Lealia-HUB audit — then read the reply.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { sendReview, awaitResponse, loadState, nextRequestId, composeReview } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

const head = git('rev-parse', '--short', 'HEAD')
const dirty = git('status', '--porcelain').split('\n').filter(Boolean)
const requestId = nextRequestId(loadState())

const body = composeReview({
  requestId,
  phase: 'Gate 3.5R — Q3/Q4 executed: command plane mounted in the single-writer bridge host, UI command path opened, the three blocked acceptance cases closed at bridge level',
  gitHead: head,
  gitDirty: dirty.length ? `${dirty.length} entries (untracked audit/evidence only): ${dirty.map((d) => d.trim()).slice(0, 6).join(' | ')}` : 'clean',
  goalStatus: 'active — REVIEW-3 Q1–Q4 and REVIEW-4 Q1–Q4 executed; bridge E1–E6 previously proven; this iteration proves the command plane end-to-end over a real engine',
  changes: [
    'Architecture (Q3 executed): the command plane moved INTO jev-hub-bridge — the journal single writer and engine owner host it. Mission Control stays read-only (Q4) and keeps its own host-mount only for a standalone supervisor deployment; when the bridge holds the writer lock, MC commands fail closed with REGISTRY_UNAVAILABLE instead of pretending.',
    'src/engine.js: real dispatch admission gate — pauseDispatch/resumeDispatch journalled as axio.dispatch.paused/resumed, restored from the journal on boot (survives restart), enforced in scheduleReady AND dispatchTask (defence in depth). Running workers are never signalled by a pause.',
    'src/store.js (two real bugs found by the new acceptance): appended events now fold into live state, so a running host sees the registry a restart would rebuild; spawnCount and review-history folds made idempotent so append+load never double-counts.',
    'src/command-plane/host-ports.js: runtime port over REAL DSH child processes (handles derived from the executor\'s live children, worker.stop reports exit only after the child actually exits, drain/releaseOwned terminate owned children), session/checkpoint ports for handoff proof read from the journal.',
    'src/command-plane/bridge-engine.js: assign/reassign/resume acknowledged ONLY from a real axio.task.dispatched event; reassign walks the legal running→interrupted→recovering transitions; task.cancel closes accepted tasks through the engine and refuses running ones honestly.',
    'src/command-plane/contract.js: expectedSeq (state version) accepted on dispatch.pause/resume and compared against the PRE-receipt journal head — a stale supervisor view cannot clobber a newer operator decision; command receipts never trip the check.',
    'src/routes.js: ONE route factory for the loopback token server and the same-origin Peer-auth webServer route; POST /goal and POST /command accepted same-origin with a bounded body, every other write stays 405.',
    'lib/client.js (panel): Goal Center composer creates real goals via POST /goal with the routing contract\'s part shape (R1→hub, R2→dsh shown honestly); dispatch pause/resume gate buttons; task cards expose Assign/Cancel only for accepted tasks; feedback strip shows code, reason and the UI-generated requestId; buttons enable from GET /command/surface — no fake buttons, no fabricated success.',
    'MC acceptance re-run on the current commit: 7 cases, 160 pass, 0 fail, 3 blocked — the 3 blocked are MC\'s standalone host owning no engine; those exact three are now closed at bridge level (below). Light/Dark screenshots captured with a real browser.',
    'Lealia-HUB legacy audit (read-only, 221 files inventoried): port candidates are the llm provider layer (condition: dispatcher wired into the app path) and the llm-planner pattern (condition: G4); NO second scheduler/event store/permission owner — store, automations, policy, tools, reviewer, app-serve all stay unported.',
  ],
  tests: [
    'Bridge suite 190/190 pass (was 185): includes 30 command-plane tests and 5 new HTTP acceptance cases over the REAL server+routes+plane+engine: UI goal→engine auto-dispatch→worker runs; explicit assign with lease fence 1 and dispatched-event evidence; pause gate refuses assign with structured 409; stale expectedSeq refused before any effect; cancel accepted/running honestly; unauthenticated/forged-origin/cross-site never reach the plane; restart over the same journal replays the requestId as DUPLICATE with zero new events and no duplicate dispatch.',
    'host-runtime acceptance (the three formerly blocked cases, real engine + real loopback hub fixture, no mock ACK): AC1 two owners contend — second writer LEASE_HELD with fence 1 and exactly one dispatch event; AC2 superseded fence — STALE_FENCE on stop/resume, zero engine events, zero state change; AC3 lost-heartbeat worker — handoff HANDOFF_UNSAFE while alive, stop refused while unkillable, handoff only after observed exit evidence with fence+1.',
    'Mission Control suite 3/3 (server+observe); its acceptance GUI case re-ran today on this commit with Light/Dark/anonymous-loss screenshots.',
    'Not yet run on this worktree: full build/typecheck/coverage — recorded as the remaining exact-commit gate, same as previous reviews.',
  ],
  findings: [
    'Resume semantics discovered and kept honest: dispatch.resume reopens admission and the engine immediately schedules ready tasks itself, so an explicit task.assign on an already-running task refuses with BLOCKED instead of double-dispatching. The UI and tests treat this as the contract.',
    'The store append never folded events into live state before — a live host would see an empty registry until restart. Fixed and made idempotent; two suite tests caught the first non-idempotent attempt (spawnCount 4≠2, review history 4≠2), which is exactly the double-count class the audit warned about.',
    'Deployment shape now matches your Q3/Q4: one journal, one writer (bridge host), one command port; UI reads projection and sends commands with idempotency keys; nothing remote or public.',
    'Deferred honestly: worker.stop from the UI (needs live handle + fence surfaced to the page), ACP/app-serve adapters (stubs, planned), DSH dispatch from the panel (refused by design — would spawn a model-backed CLI).',
  ],
  questions: [
    'Do you accept this deployment shape as the Q3/Q4 answer of record: bridge host = single writer hosting the narrow command API; Mission Control read-only with its own plane failing closed when the writer is held elsewhere? Anything you would change before this becomes the frozen architecture?',
    'For UI worker.stop: should the surface expose live handles and current fences to the page (enabling stop with expectedFence), or should process stops stay driver-only on the token path?',
    'With the three blocked acceptance cases closed at bridge level and five HTTP acceptance cases green, what exactly remains before Gate 3.5R can be declared PASS on an exact commit — is build+typecheck+coverage on the frozen HEAD sufficient, or do you require a fresh runtime probe too?',
  ],
  nextActions: [
    'Run build/typecheck/coverage on the frozen HEAD, record tree+build hashes, and present the exact-commit acceptance.',
    'Wire the bridge host (and thus the command plane) into the DSH profile boot path for a real-profile run — env contract already documented in src/index.js.',
    'Send the next review after the build gates with the exact-commit evidence, then continue UI modernization per the owner roadmap.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
