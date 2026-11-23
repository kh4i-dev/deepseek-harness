// Second loop iteration: report the R1 and P2-08 results from AXIOREN-REVIEW-3's
// approved action list, then read the reply.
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
  phase: 'Gate 3.5R hardening — action items 3 and 4 from AXIOREN-REVIEW-3 (Risk R1, P2-08 token budget)',
  gitHead: head,
  gitDirty: dirty.length ? `${dirty.length} entries: ${dirty.map((d) => d.trim()).join(' | ')}` : 'clean',
  goalStatus: 'active — bridge E1/E2/E3/E5/E6 proven in REVIEW-3, command plane still awaiting the owner decision',
  changes: [
    'src/engine.js: added budgetExhausted() and a token budget gate at the top of dispatchTask. It runs before the task takes an attempt, a lease or an executor call, so no downstream path can spend tokens for a task whose declared budget admits none.',
    'src/store.js: added the axio.task.budget.blocked fold case so a journal replay rebuilds the blocked budget evidence.',
    'test/budget-enforcement.test.js: 4 new tests (new file, no existing test touched).',
  ],
  tests: [
    'Bridge suite 152/152 pass, 0 fail (was 148; the 4 new budget tests added).',
    'P2-08 gate: tokenBudget 0 -> zero spawn, status blocked, reason "token budget 0: no model call admitted", usedTokens 0 and tokensUnknown false, and axio.task.budget.blocked present in the journal.',
    'P2-08 ceiling: a declared budget with recorded usage already at the ceiling also refuses to call the model.',
    'P2-08 UNKNOWN: no declared budget still dispatches, and usedTokens stays null with tokensUnknown true rather than being reported as 0.',
    'P2-08 replay: folding the journal rebuilds tokenBudget 0, usedTokens 0, tokensUnknown false, enforced budget-exhausted and status blocked.',
    'Risk R1: test/lifecycle-remediation.test.js "restart at verifying reuses recorded baseline and never repeats the write" passes — the boot path for a task interrupted while verifying resumes verification and does not repeat the write. R1 was already closed by the earlier remediation; it is now confirmed with its own test rather than by reading code.',
    'R1 adjacent: unknown live PID and a spawn with no recorded handle still block automatic redispatch, and an unmatched retry attempt quarantines the workspace across restart.',
  ],
  findings: [
    'R1 as written in the independent audit no longer reproduces: recoverOnBoot() has an explicit verifying branch that resumes verifyTask for a DSH task, quarantines when worker ownership is unsettled, and blocks a Hub task with a stated reason instead of leaving it stuck.',
    'P2-08 had a real gap: the budget was stored and journaled but never consulted, so a zero budget still dispatched a worker. It is now gated at admission.',
    'Residual and honest: the DSH executor cannot report token usage mid-run, so during-run enforcement and any over-budget stop remain unenforceable for Task B. Missing usage is reported UNKNOWN, never 0.',
    'Working tree now holds three intentional changes (engine.js, store.js, the new test). Nothing is committed or pushed, and no other file was touched.',
    'The owner answered the previous open question: only DSH develops AXIOREN, and the Mission Control direction is not yet settled, so the command-plane item stays parked.',
  ],
  questions: [
    'Is admission-time enforcement plus UNKNOWN-on-missing-usage sufficient to close P2-08, given that Task B has no mid-run usage source? If not, what is the minimum usage signal the executor must expose before the item can close?',
    'Should the bridge pass tokenBudget into the DSH executor now, so a future usage signal can enforce it during the run, or is that speculative until such a signal exists?',
    'R1 was closed by code and test that predate this review. Do you accept a previously-fixed risk as closed when the fix is confirmed on the current commit, or do you require the original failing condition to be injected afresh?',
    'Given the owner decision to keep a single executor, should Mission Control be cancelled outright or retained as a read-only projection over the bridge journal?',
  ],
  nextActions: [
    'Freeze the source and run the regression and build gates, then present the exact-commit acceptance the REVIEW-3 answer asked for.',
    'Await the owner decision on Mission Control before any command-plane work.',
    'Keep the bridge reachable: Brave must be started with the debugging flag each time, which is the current fragility of this setup.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, evidence: sent.evidence }, null, 2))

const response = await awaitResponse({ requestId, timeoutMs: 240_000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, responseId: response.responseId, chars: response.text.length }, null, 2))
console.log(response.text)
