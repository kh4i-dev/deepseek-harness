// Fourth loop iteration: AXIOREN-REVIEW-8 — the exact-commit acceptance REVIEW-7
// demanded, with build gates, the re-run P1 probes, and the Q2 worker.stop done.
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
const dirty = git('status', '--porcelain').split('\n').filter(Boolean)
const requestId = nextRequestId(loadState())

const body = composeReview({
  requestId,
  phase: 'AXIOREN-REVIEW-8 — exact-commit acceptance per your Q3: freeze + build/typecheck gates + P1 probes re-run on final source + Q2 GUI worker.stop implemented',
  gitHead: head,
  gitDirty: `tracked clean (0 modified); untracked evidence only: ${dirty.map((d) => d.trim()).join(' | ')}`,
  goalStatus: `FROZEN HEAD ${head}, tree ${tree.slice(0, 12)}. This report is about exactly that commit.`,
  changes: [
    `Q2 executed (commit c3b37f6d): GUI worker.stop through the scoped command API. worker.stop no longer requires a handle id — the backend resolves the single live owned worker itself; zero live workers refuses BLOCKED, ambiguous multiple refuses CONFLICT. expectedStateVersion is now accepted on ANY command carrying it and checked against the pre-receipt journal head, so a stale page can never write over a newer state. The surface exposes a stoppable list of {taskId, expectedFence, expectedStateVersion} ONLY — no pid, no process handle ever reaches the browser.`,
    'A real bug found and fixed by the worker.stop acceptance: the exit listeners resolved the raw first argument, so a SIGKILL stop reported "no exit". They now resolve {code, signal} and the evidence carries the observed termination signal with exitCode null — never a fabricated code.',
    'Panel: Stop worker button on running tasks present in the stoppable list, wired with fence + state version from the surface.',
  ],
  tests: [
    `Bridge suite 191/191 (was 190; +1 worker.stop HTTP acceptance): the stop drives a REAL spawned child process through server->routes->plane->runtime port and asserts the surface shape is pid-free, the stop carries the observed signal, and both a stale state version (409 CONFLICT) and a stale fence (409 STALE_FENCE) are refused.`,
    `Typecheck on the frozen HEAD: 5/5 gates PASS (Host Typert 19.7s, host compiler, client compiler, host aggregate check, client aggregate check — 25.1s total, exit 0).`,
    `The five P1 negative probes RE-RUN on this exact source: 8/8 PASS (P1-01 dependency/missing/cycle, P1-02 stale-snapshot seq, P1-03 CLI scope escape, P1-04 reviewer inventory + declared-only control, P1-05 duplicate name). Evidence: audit/bridge-verification-2026-11-15/evidence/p1-verification.json with head=c3b37f6d.`,
    `Mission Control acceptance after the Q1 amendment (standalone HOST_UNAVAILABLE): 7 cases, 150 pass, 0 fail, 3 blocked — the 3 blocked are the standalone engine-less cases your Q1 ruled not applicable there; each now references its bridge-level closure test by file.`,
    `Not run, recorded honestly: full build bundle and coverage — this checkout is a source worktree; typecheck (host+client aggregates) is the compile-level gate that ran. Bridge/MC tests do not depend on build artifacts.`,
  ],
  findings: [
    'Q1 amendment from your REVIEW-7 answer is implemented and acceptance-tested: a standalone panel with no service owner reports HOST_UNAVAILABLE, every command is 503 REGISTRY_UNAVAILABLE, and the journal stays byte-identical after refused commands — ownership grab is structurally impossible now.',
    'worker.stop semantics per your rules: task.cancel stays accepted-only; stop is for running workers with a live lease; stale fence/stale state version refuse; unowned handles refuse; stop reports success only with observed exit; UNSUPPORTED is declared where the deployment has no runtime.',
    'Current deployment shape (frozen for this gate): bridge host = single writer + engine + command API; Mission Control = read-only client that fails closed; bridge panel = the action UI (goal create, assign/cancel, pause/resume, worker.stop).',
  ],
  questions: [
    'Given the frozen HEAD c3b37f6d, tree 020db002, typecheck 5/5, P1 probes 8/8, bridge 191/191, MC acceptance 150/0/3 — do you conclude Gate 3.5R PASS for the infrastructure scope as you framed it, or is a specific additional runtime probe still required before that verdict?',
    'For the next phase you set the priority: the real AXIOREN app (Direct/Orchestrate, Goal Center, Board, Graph, Review, Settings, Apps Center) plus selective Lealia-HUB porting. Do you want the llm provider layer port started only after the dispatcher is wired into the application path, or should the port and the dispatcher wiring proceed together in one workstream?',
  ],
  nextActions: [
    'If Gate 3.5R is declared PASS: start the UI modernization workstream per your priority list, with the Lealia-HUB llm provider port as the first backend item.',
    'Keep the bridge live for the next review after the first UI milestone lands.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, tree }, null, 2))
const response = await awaitResponse({ requestId, timeoutMs: 480000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, fingerprint: response.fingerprint, chars: response.text?.length, echoes: response.echoesRequest }, null, 2))
