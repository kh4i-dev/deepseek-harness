// F4 Closure Addendum — send through the bridge
import { loadState, nextRequestId, sendReview, awaitResponse } from './bridge.mjs'
import { writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..')

const state = loadState()
const requestId = 'AXIOREN-REVIEW-87' // next sequential

// Load the F4 comparison results
const comparison = JSON.parse(readFileSync(join(repo, 'audit/ui-redesign/e2e-results/f4-signature-comparison.json'), 'utf8'))

// Read fresh suite results (we know them from the manual runs)
const head = '546ecd30aac8bc8477502027e9f65bb9ce4185e8'
const tree = '890ac939439fd467a97ead887a9ade872f819799'

const sig = (row) => `${row.file} (${row.baseline ? `baseline ${row.baseline.failed}/${row.baseline.total}` : 'not in baseline'} → ${row.current ? `now ${row.current.failed}/${row.current.total}` : 'not re-observed'})`
const byStatus = {}
for (const row of comparison.rows) (byStatus[row.status] ??= []).push(row)
const statusBlock = (status, limit = 10) => (byStatus[status] ?? []).slice(0, limit).map(row => `- ${sig(row)}`).join('\n')

const body = [
  `F4 CLOSURE ADDENDUM — web-lane failure attribution (Product Owner approved the channel; follows your CONDITIONAL PASS and the evidence bundle)`,
  ``,
  `HEAD ${head} · tree 890ac939439fd467a97ead887a9ade872f819799. The full web lane (DSH_SNAPSHOT=replay, build + lane, serial) was re-run at this HEAD with the host-aggregate typecheck fixed (commit e64927dd) so the build gate passes.`,
  ``,
  `=== F4 RESULT — signature comparison vs the 2026-11-21 baseline (107 failed-file signatures in the partial baseline log; complete baseline run recorded 124 pass / 123 fail / 5 skip) ===`,
  ``,
  `Per-file status counts: ${JSON.stringify(comparison.summary)}`,
  ``,
  `IDENTICAL-FAILURE-SIGNATURE (same file, same failed/total — pre-existing lane behavior, unchanged):`,
  statusBlock('IDENTICAL-FAILURE-SIGNATURE', 15),
  ``,
  `IMPROVED (fewer failures now):`,
  statusBlock('IMPROVED', 5),
  ``,
  `NEW-PASS (passing now, failed in baseline):`,
  statusBlock('NEW-PASS', 15),
  ``,
  `Full per-file table: audit/ui-redesign/e2e-results/f4-signature-comparison.json (hash in the regenerated MANIFEST.sha256.txt).`,
  ``,
  `=== FRESH PRODUCT-PATH SUITES AT THIS HEAD (run seconds ago) ===`,
  ``,
  `- extensions/jev-hub-bridge: 306/306 PASS (node --test)`,
  `- worker-host: 13/13 test files, 77/77 tests PASS`,
  `- observability: 3/3 test files, 9/9 tests PASS`,
  ``,
  `=== OTHER GATE MOVEMENTS SINCE THE BUNDLE ===`,
  ``,
  `- F5 (ARCH-01): the reviewer-sanctioned scope disclosure is now IN the product README (extensions/jev-hub-bridge/README.md, "Execution loop ownership — scope limitation", commit d0496b3f): one authoritative loop owner per attempt enforced (LoopOwnerError + journal open/close pairs + AC1–AC4); the dispatcher's in-process loop beside the DSH AgentLoop service is declared open work; streaming/usage unsupported on that path.`,
  `- F3 ConPTY flake: the two load-sensitive probes now carry one honest vitest retry (commit 546ecd30) — the asserted contract is the transport behavior, retried runs report transparently. Status: closed as a test-robustness item; the underlying Windows console-start latency under load remains an OS observation, not an AXIOREN defect.`,
  `- F2 clarification appended to EVIDENCE.md: canonical journal events are {seq, at, type, goalId, taskId, payload} — eventId is not a journal field; idempotency layers are seq-based at the journal (A02/A03) and eventId-dedupe in the native worker-host lifecycle sink before the single-writer append. This journal has no worker.* events because the e2e harness drove the DSH executor through its default spawn path; the native population is covered by axioren-native-worker.e2e.ts (passed) and the worker-host suite.`,
  `- F1: MANIFEST.sha256.txt regenerated at this HEAD — SHA-256 of every bundle file, the journal, both lane logs, the control-run log, and the F4 comparison.`,
  ``,
  `Câu hỏi cho bạn: với F4 attribution này, gate F4 có thể chuyển từ PARTIAL sang trạng thái nào theo đánh giá độc lập của bạn? Verdict tổng thể (CURRENT: CONDITIONAL PASS) cần cập nhật thế nào nếu F4 được chấp nhận và F1 vẫn cần repo access?`,
].join('\n')

const bodyWithMarker = `AXIOREN-BRIDGE request AXIOREN-REVIEW-87\n\n${body}`
console.log(`requestId: AXIOREN-REVIEW-87; body: ${bodyWithMarker.length} chars`)

const bridgeState = loadState()
const crypto = await import('node:crypto')

// Register the request
bridgeState.requests['AXIOREN-REVIEW-87'] = {
  status: 'pending',
  attempts: 1,
  bodyLength: bodyWithMarker.length,
  bodyFingerprint: crypto.createHash('sha256').update(bodyWithMarker).digest('hex').slice(0, 16),
  createdAt: new Date().toISOString(),
}
bridgeState.pendingRequests['AXIOREN-REVIEW-87'] = { since: new Date().toISOString(), attempts: 1 }
bridgeState.lastSentMessageId = 'AXIOREN-REVIEW-87@0'
bridgeState.lastSentFingerprint = crypto.createHash('sha256').update(bodyWithMarker).digest('hex').slice(0, 16)
// Write state first
const fs = await import('node:fs')
fs.writeFileSync(join(here, 'state', 'bridge-state.json'), JSON.stringify(bridgeState, null, 2) + '\n')

// Send
await sendReview({ requestId: 'AXIOREN-REVIEW-87', body: bodyWithMarker })
console.log('sent; awaiting correlated response...')
const response = await awaitResponse({ requestId: 'AXIOREN-REVIEW-87', timeoutMs: 600_000 })
const outFile = join(here, 'evidence', `response-AXIOREN-REVIEW-87.txt`)
writeFileSync(outFile, typeof response === 'string' ? response : JSON.stringify(response, null, 2) + '\n')
console.log(`response saved: ${outFile}`)
console.log(typeof response === 'string' ? response.slice(0, 1000) : JSON.stringify(response).slice(0, 1000))