// reviewer.test.js — GATE 2.1 P1 (JEV-R-005 Q2 + điều kiện 3): INDEPENDENT
// REVIEWER diff-aware cho Task B. Đo đủ điều kiện PASS của đề bài:
//   diff đúng phạm vi · không thay đổi ngoài task · verification evidence hợp lệ ·
//   verdict parse + fail-closed · KHÔNG lặp lại claim của coder.
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewTaskBDiff, parseReviewerVerdict, REVIEWER_ID, BLOCKERS } from '../src/reviewer.js'

const SPEC = { writes: [{ path: 'axio-task-b.md', content: 'noi dung dung' }] }
const VERIFY_OK = { source: 'bridge-node', passed: true, results: [{ type: 'file-exists', path: 'axio-task-b.md', ok: true }, { type: 'contains', path: 'axio-task-b.md', ok: true }] }
const DIFF_OK = {
  workspace: { complete: true, changes: [], outOfScope: [], outsideEffects: 'UNKNOWN' },
  source: 'git diff --no-index',
  files: [{ path: 'axio-task-b.md', diff: { source: 'git diff --no-index', text: '+noi dung dung', truncated: false } }],
}

test('P1.1 — CONTROL: diff đúng phạm vi + verify evidence hợp lệ ⇒ APPROVED (verdict parser pass)', () => {
  const raw = reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact: DIFF_OK })
  const review = parseReviewerVerdict(raw)
  assert.equal(review.verdict, 'approved')
  assert.deepEqual(review.blockers, [])
  assert.equal(review.checks.parsed, true)
  assert.equal(review.checks.inScope, true)
  assert.equal(review.checks.verifyEvidenceValid, true)
  assert.equal(review.reviewer, REVIEWER_ID)
})

test('P1.2 — Diff NGOÀI phạm vi (file không nằm trong spec.writes) ⇒ REJECTED (diff-out-of-scope)', () => {
  const artifact = {
    source: 'git diff --no-index',
    files: [
      { path: 'axio-task-b.md', diff: { source: 'git diff --no-index', text: '+ok', truncated: false } },
      { path: 'Khong-Thuoc-Task.txt', diff: { source: 'git diff --no-index', text: '+thay đổi ngoài task', truncated: false } },
    ],
  }
  const review = parseReviewerVerdict(reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact }))
  assert.equal(review.verdict, 'rejected')
  assert.ok(review.blockers.some((b) => b.code === BLOCKERS.DIFF_OUT_OF_SCOPE && b.detail.includes('Khong-Thuoc-Task.txt')))
})

test('P1.3 — THIẾU diff (artifact rỗng) ⇒ REJECTED fail-closed (diff-missing) — không có diff thì không PASS', () => {
  const review = parseReviewerVerdict(reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact: { source: 'git diff --no-index', files: [] } }))
  assert.equal(review.verdict, 'rejected')
  assert.ok(review.blockers.some((b) => b.code === BLOCKERS.DIFF_MISSING))
  // artifact null/undefined cũng rejected.
  assert.equal(parseReviewerVerdict(reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact: null })).verdict, 'rejected')
})

test('P1.4 — Diff KHÔNG LẤY ĐƯỢC (git/hub unavailable, text null) ⇒ REJECTED fail-closed (diff-unavailable)', () => {
  const artifact = { source: 'unavailable', files: [{ path: 'axio-task-b.md', diff: { source: 'unavailable', text: null, reason: 'git lỗi' } }] }
  const review = parseReviewerVerdict(reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact }))
  assert.equal(review.verdict, 'rejected')
  assert.ok(review.blockers.some((b) => b.code === BLOCKERS.DIFF_UNAVAILABLE))
})

test('P1.5 — Verification evidence KHÔNG hợp lệ (verify fail / sai nguồn / results rỗng) ⇒ REJECTED', () => {
  const cases = [
    { ...VERIFY_OK, passed: false },
    { ...VERIFY_OK, source: 'worker-claim' },
    { ...VERIFY_OK, results: [] },
    { ...VERIFY_OK, results: [{ type: 'contains', path: 'axio-task-b.md', ok: false, detail: 'sai nội dung' }] },
  ]
  for (const verify of cases) {
    const review = parseReviewerVerdict(reviewTaskBDiff({ task: {}, spec: SPEC, verify, artifact: DIFF_OK }))
    assert.equal(review.verdict, 'rejected', `verify=${JSON.stringify(verify).slice(0, 80)}`)
    assert.ok(review.blockers.some((b) => b.code === BLOCKERS.VERIFY_EVIDENCE_INVALID))
  }
})

test('P1.6 — KHÔNG lặp lại claim của coder: 2 task cùng bằng chứng đĩa, claim khác nhau ⇒ CÙNG verdict', () => {
  const claimPass = reviewTaskBDiff({ task: { dsh: { final: { finalText: 'PASS — tôi đã ghi xong' } } }, spec: SPEC, verify: VERIFY_OK, artifact: DIFF_OK })
  const claimLiar = reviewTaskBDiff({ task: { dsh: { final: { finalText: 'Đã xong 100%, mọi thứ hoàn hảo, PASS tất cả' } } }, spec: SPEC, verify: VERIFY_OK, artifact: DIFF_OK })
  assert.equal(claimPass.verdict, claimLiar.verdict)
  assert.deepEqual(claimPass.blockers, claimLiar.blockers)
  // Verdict KHÔNG chứa văn bản claim của worker (reviewer đọc đĩa, không nghe coder).
  const json = JSON.stringify(claimPass)
  assert.ok(!json.includes('tôi đã ghi xong'))
  assert.equal(claimPass.inputs.workerClaimsRead, false)
  // Claim "PASS" cũng không cứu được verify FAIL.
  const badVerify = parseReviewerVerdict(reviewTaskBDiff({ task: { dsh: { final: { finalText: 'PASS' } } }, spec: SPEC, verify: { ...VERIFY_OK, passed: false }, artifact: DIFF_OK }))
  assert.equal(badVerify.verdict, 'rejected')
})

test('P1.7 — Parse FAIL-CLOSED: verdict null/garbage/thiếu trường ⇒ REJECTED (verdict-unparseable)', () => {
  const cases = [null, undefined, 'approved', 42, {}, { verdict: 'approved' }, { verdict: 'APPROVED', reviewer: 'x', blockers: [] }, { verdict: 'approved', reviewer: '', blockers: [] }]
  for (const raw of cases) {
    const review = parseReviewerVerdict(raw)
    assert.equal(review.verdict, 'rejected', `raw=${JSON.stringify(raw)}`)
    assert.ok(review.blockers.some((b) => b.code === BLOCKERS.VERDICT_UNPARSEABLE))
  }
})
