// Phase 7 — send one reviewed report into the exact conversation and read the reply.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { sendReview, awaitResponse, loadState, nextRequestId, composeReview, CONVERSATION_ID } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

const head = git('rev-parse', '--short', 'HEAD')
const dirty = git('status', '--porcelain').split('\n').filter(Boolean)
const state = loadState()
const requestId = nextRequestId(state)

const body = composeReview({
  requestId,
  phase: 'Gate 3.5R hardening — independent re-verification of the five P1 findings',
  gitHead: head,
  gitDirty: dirty.length ? `${dirty.length} untracked entries (${dirty.map((d) => d.slice(3)).join(', ')}), no tracked file modified` : 'clean',
  goalStatus: 'active — bridge E1/E6 proven, E2/E3 running now',
  changes: [
    'No production source changed by this session; the tree was consolidated by a parallel worker during it (263016de -> c4f26b25 -> a118b0a1).',
    'Added an untracked verification harness and this bridge under audit/, outside the shipped source tree.',
  ],
  tests: [
    'Bridge unit suite: 148/148 (node --test --test-concurrency=1 in extensions/jev-hub-bridge); P2-06 broken test command no longer reproduces.',
    'Mission Control command plane 25/25, baseline 3/3, acceptance suite 140 pass / 0 fail / 5 blocked.',
    'Five P1 probes re-run independently on the merged tree: 8/8 PASS.',
    'P1-01 dependency: was 3 spawns with all tasks running -> now 1 spawn, dependent blocked "prerequisite did not verify"; missing dependency and cycle both 422 with zero spawn.',
    'P1-02 stale snapshot: seqs were [1,2,2] duplicated -> now [1,2,3] contiguous.',
    'P1-03 CLI scope: was exit 0 with a file written outside the workspace -> now UNSUPPORTED_CONTAINMENT, no file created.',
    'P1-04 reviewer: was approved while an undeclared file existed -> now rejected diff-out-of-scope; the declared-only control still approves.',
    'P1-05 duplicate name: was 2 spawns with 1 stored task -> now 422, zero spawn, no partial admission.',
    'Bridge E1 connect: exact conversation tab reused, no duplicate tab opened.',
    'Bridge E6 negative probes all refused: wrong conversation, canvas focused, owner draft present, stale observation, duplicate requestId.',
  ],
  findings: [
    'BLOCKER resolved: the ChatGPT Web bridge previously had no CDP endpoint because Brave was not started with --remote-debugging-port. Relaunching Brave 157 with an explicit --user-data-dir restores the endpoint on 127.0.0.1:9222 only.',
    'The composer id #prompt-textarea no longer exists in this ChatGPT build; the composer is now [data-chatgpt-composer] > [contenteditable=true][role=textbox][aria-label="Hỏi ChatGPT"], and the send control is a button labelled "Gửi" that replaces the voice button only after text exists.',
    'The conversation contains two Canvas writing blocks ([data-oai-writing-block-surface], aria-label "Bắt đầu viết"); the guard refuses to type whenever a writing block holds focus.',
    'Still blocked: 5 Mission Control acceptance cases need the command plane mounted in the host, which requires the journal-write ownership decision (API.md section 9).',
    'Unverified here: no build/typecheck/coverage/snapshot run; risk R1 boot-while-verifying not re-probed; P2-07/08/09/10 and R2-R5 untouched.',
  ],
  questions: [
    'Does the P1-03 remedy satisfy the finding? Restricted CLI execution is now blocked outright rather than contained, because no OS containment provider exists in the bridge. Is fail-closed refusal acceptable as the interim contract, or is a real sandbox provider required before the gate can pass?',
    'P1-04 now bounds wrong approval but still reports outsideEffects UNKNOWN. Is bounding approval sufficient for Gate 3.5R, or must the reviewer observe and attribute external effects before the gate passes?',
    'The command plane needs to write the journal, which API.md section 9 currently forbids for Mission Control. Should the bridge host own the single writer and expose a narrow command port, or should Mission Control become the writer with a signed-off contract change?',
    'Given the tree is being modified by parallel workers, what is the correct merge and ownership protocol so a verification result names the exact commit it accepted?',
  ],
  nextActions: [
    'Prove E2 safe send, E3 real receive and E4 goal resume with this message.',
    'Prove E5 recovery: drop the CDP connection mid-request, reconnect, reconcile and confirm no duplicate send.',
    'Then take P2-08 token budget enforcement and risk R1 boot-while-verifying, in the audit order.',
  ],
})

fs.writeFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), body)

const sent = await sendReview({ requestId, body, goalId: 'axioren-chatgpt-bridge' })
console.log('SENT', JSON.stringify({ requestId, head, evidence: sent.evidence }, null, 2))

const response = await awaitResponse({ requestId, timeoutMs: 240_000 })
fs.writeFileSync(path.join(here, 'evidence', `response-${requestId}.json`), JSON.stringify(response, null, 2))
console.log('RESPONSE', JSON.stringify({ requestId, responseId: response.responseId, chars: response.text.length }, null, 2))
console.log(response.text.slice(0, 3000))
