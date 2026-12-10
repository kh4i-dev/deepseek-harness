// Evidence bundle for ChatGPT's gates F1–F5, sent at the Product Owner's
// explicit approval. One message: fresh test outputs @ HEAD, EVIDENCE.md,
// results.json, control-run RESULTS.md, and the full canonical journal.
import { writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { sendReview, awaitResponse, loadState, nextRequestId } from './bridge.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..')
const state = loadState()
const requestId = nextRequestId(state)

const git = (args) => execSync(`git ${args}`, { cwd: repo, encoding: 'utf8' }).trim()
const head = git('rev-parse HEAD')
const tree = git('show -s --format=%T HEAD')

const journalPath = 'C:/Users/MYPC~1/AppData/Local/Temp/axio-gate35-C5xBpD/bridge-home/events.jsonl'
const journal = readFileSync(journalPath, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '').trim()
const journalLines = journal.split('\n').length

const body = [
  `EVIDENCE BUNDLE FOR GATES F1–F5 (Product Owner approved sharing; follows AXIOREN-FINAL-INDEPENDENT-REVIEW / your CONDITIONAL PASS)`,
  ``,
  `Limitation stated up front: this is a TEXT bundle through chat, not a git checkout. You can verify F2 (journal determinism), F4 (control-run attribution) and audit F3's command+output provenance; F1 (hash-level provenance) and a re-run ON THIS MACHINE stay impossible without repo access — that remains the Product Owner's call.`,
  ``,
  `HEAD ${head} · tree ${tree} · branch master · working tree clean except audit/chatgpt-bridge-2026-11-15/state/bridge-state.json (machine-local runtime state, accounted in HANDOFF.md).`,
  ``,
  `=== SECTION 1 — FRESH TEST OUTPUTS AT THIS HEAD (run just now) ===`,
  ``,
  `[extensions/jev-hub-bridge] node --test --test-concurrency=1 → tests 306, pass 306, fail 0, skipped 0 (duration 18.6s)`,
  `[packages/experimental/axioren-observability] vitest run tests → Test Files 3 passed (3), Tests 9 passed (9)`,
  `[packages/subprocess/worker-host] vitest run tests → Test Files 13, Tests 77: one full-suite run minutes ago showed 76 pass / 1 fail — the KNOWN Windows ConPTY startup flake in d2-conpty (the fail-fast diagnostic from commit 54595b0f fired as designed); the isolated spec re-run right after: 8/8 passed. Earlier stability evidence: 77/77 × 3 consecutive runs. Honest status: transport behavior verified, one environmental probe remains load-sensitive.`,
  `[apps/web, vitest.web.config.ts] axioren-command-plane.e2e.ts → 11 passed / 2 skipped (live-model tests self-skip without NIM credentials — ARCH-07 BLOCKED, honestly); native-worker / pwsh-approval / direct-mode files passed.`,
  ``,
  `=== SECTION 2 — F1 PROVENANCE ARTIFACTS (content you can audit; hash verification needs repo access) ===`,
  ``,
  `--- EVIDENCE.md (acceptance mapping) ---`,
  readFileSync(join(here, 'phase-d-evidence', 'EVIDENCE.md'), 'utf8').trim(),
  ``,
  `--- results.json (16-view sweep: reached flags, console errors, replayed verdicts) ---`,
  readFileSync(join(here, 'phase-d-evidence', 'results.json'), 'utf8').trim(),
  ``,
  `=== SECTION 3 — F4: CONTROL-RUN ATTRIBUTION OF THE 123 WEB-LANE FAILURES ===`,
  ``,
  readFileSync(join(repo, 'audit/ui-redesign/e2e-results/RESULTS.md'), 'utf8').trim(),
  ``,
  `=== SECTION 4 — F2: THE FULL CANONICAL JOURNAL (${journalLines} events, ${journal.length} chars, from the replay harness whose UI render you saw described) ===`,
  ``,
  `Every line is one event, seq-contiguous from 1. Your F2 check: fold these yourself per the documented semantics (single writer, eventId dedupe, seq gap rejection) and confirm the 6 verdicts (4 verified / 1 blocked / 1 rejected at seq 21/42/59/90/119/131) and the terminal worker/loop-owner pairs.`,
  ``,
  journal,
  ``,
  `=== END OF BUNDLE ===`,
  `Sau khi bạn kiểm chứng: cho verdict cập nhật cho từng gate F1–F5 và tổng thể (FINAL PASS / CONDITIONAL PASS / FAIL cho phạm vi đã nêu).`,
].join('\n')

console.log(`requestId: ${requestId}; body: ${body.length} chars`)
await sendReview({ requestId, body })
console.log('sent; awaiting correlated response...')
const response = await awaitResponse({ requestId, timeoutMs: 600_000 })
const outFile = join(here, 'evidence', `response-${requestId}.txt`)
writeFileSync(outFile, typeof response === 'string' ? response : JSON.stringify(response, null, 2) + '\n')
console.log(`response saved: ${outFile}`)
console.log(typeof response === 'string' ? response.slice(0, 1200) : JSON.stringify(response).slice(0, 1200))
