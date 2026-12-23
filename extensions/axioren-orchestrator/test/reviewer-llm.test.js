// reviewer-llm.test.js — Real LLM Reviewer (NIM): parser fail-closed + bounded repair + so sánh (unit, 0 network).
//
// Đo ĐÚNG đại lượng:
//   - JSON hỏng / verdict lạ ⇒ INCONCLUSIVE (KHÔNG mặc định APPROVE — fail-closed).
//   - REJECT thiếu reasons ⇒ INCONCLUSIVE; APPROVE kèm out_of_scope ⇒ INCONCLUSIVE.
//   - extractJsonBlock chịu code fence + text thừa.
//   - decideRepair: bounded maxReviewerRepairs=1.
//   - compareReviewers: đồng thuận/khác biệt giữa deterministic và NIM.

import test from 'node:test'
import assert from 'node:assert/strict'
import { extractJsonBlock, parseLlmReviewVerdict, decideRepair, compareReviewers, buildReviewMessages, buildReviewEvidence } from '../src/reviewer-llm.js'

test('R1: JSON thuần hợp lệ ⇒ verdict đúng, failClosed=false', () => {
  const v = parseLlmReviewVerdict('{"verdict":"APPROVE","reasons":["nội dung khớp"],"out_of_scope_changes":[],"missing_evidence":[]}')
  assert.equal(v.verdict, 'APPROVE')
  assert.equal(v.failClosed, false)
  assert.deepEqual(v.out_of_scope_changes, [])
})

test('R2: JSON hỏng ⇒ INCONCLUSIVE fail-closed (KHÔNG APPROVE)', () => {
  for (const bad of ['', 'không phải json', '{"verdict":', '```json\\n{verdict: APPROVE}\\n```']) {
    const v = parseLlmReviewVerdict(bad)
    assert.equal(v.verdict, 'INCONCLUSIVE', JSON.stringify(bad))
    assert.equal(v.failClosed, true)
    assert.ok(v.reasons[0].includes('fail-closed'))
  }
})

test('R3: verdict lạ ⇒ INCONCLUSIVE; APPROVE kèm out_of_scope ⇒ INCONCLUSIVE; REJECT không reasons ⇒ INCONCLUSIVE', () => {
  assert.equal(parseLlmReviewVerdict('{"verdict":"MAYBE_OK","reasons":[]}').verdict, 'INCONCLUSIVE')
  const v2 = parseLlmReviewVerdict('{"verdict":"APPROVE","reasons":["ok"],"out_of_scope_changes":["extra.py"],"missing_evidence":[]}')
  assert.equal(v2.verdict, 'INCONCLUSIVE')
  assert.equal(v2.failClosed, true)
  const v3 = parseLlmReviewVerdict('{"verdict":"REJECT","reasons":[],"out_of_scope_changes":[],"missing_evidence":[]}')
  assert.equal(v3.verdict, 'INCONCLUSIVE')
  // BUG T15 đã vá (15/11): verdict UNDEFINED trong JSON ⇒ fail-closed INCONCLUSIVE, KHÔNG crash.
  const v4 = parseLlmReviewVerdict('{"reasons":["thiếu verdict"]}')
  assert.equal(v4.verdict, 'INCONCLUSIVE')
  assert.equal(v4.failClosed, true)
  assert.ok(v4.reasons[0].includes('verdict lạ: undefined'))
})

test('R4: extractJsonBlock chịu code fence + text bao quanh', () => {
  const fenced = extractJsonBlock('Đánh giá:\n```json\n{"verdict":"REJECT","reasons":["sai nội dung"],"out_of_scope_changes":[],"missing_evidence":[]}\n```\nHết.')
  assert.equal(fenced.verdict, 'REJECT')
  const embedded = extractJsonBlock('Verdict của tôi: {"verdict":"INCONCLUSIVE","reasons":["thiếu verify"],"out_of_scope_changes":[],"missing_evidence":["diff"]} — cảm ơn.')
  assert.equal(embedded.verdict, 'INCONCLUSIVE')
})

test('R5: decideRepair — APPROVE không repair; REJECT repair 1 lần; hết ngân sách fail-closed', () => {
  assert.equal(decideRepair({ verdict: 'APPROVE' }).repair, false)
  const r1 = decideRepair({ verdict: 'REJECT', reasons: ['x'] }, { repairs: 0, maxReviewerRepairs: 1 })
  assert.equal(r1.repair, true)
  const r2 = decideRepair({ verdict: 'REJECT', reasons: ['x'] }, { repairs: 1, maxReviewerRepairs: 1 })
  assert.equal(r2.repair, false)
  assert.ok(r2.reason.includes('hết ngân sách'))
  const r3 = decideRepair({ verdict: 'INCONCLUSIVE' }, { repairs: 0, maxReviewerRepairs: 1 })
  assert.equal(r3.repair, true) // INCONCLUSIVE cũng mở repair bounded (bằng chứng bổ sung)
})

test('R6: buildReviewEvidence + messages — KHÔNG chứa claim worker (workerClaimIncluded=false)', () => {
  const ev = buildReviewEvidence({
    objective: 'Viết report.md',
    criteria: [{ path: 'report.md' }],
    artifact: { source: 'git diff --no-index', files: [{ path: 'report.md', diff: { source: 'git', text: '+hello' } }] },
    verify: { source: 'bridge-node', passed: true, results: [{ type: 'file-exists', ok: true }] },
    permission: { decision: 'allow', rule: 'allow:workspace', mode: 'deny' },
    claim: 'TÔI ĐÃ LÀM ĐÚNG 100%', // trường claim bị loại — KHÔNG đi vào evidence
  })
  assert.equal(ev.workerClaimIncluded, false)
  assert.equal('claim' in ev, false)
  const messages = buildReviewMessages(ev)
  assert.equal(messages[0].role, 'system')
  assert.ok(messages[0].content.includes('INDEPENDENT REVIEWER'))
  assert.ok(!messages[1].content.includes('LÀM ĐÚNG 100%'))
  assert.ok(messages[1].content.includes('report.md'))
})

test('R7: compareReviewers — đồng thuận approve, đồng thuận chặn, khác biệt', () => {
  const a = compareReviewers({ verdict: 'approved', blockers: [] }, { verdict: 'APPROVE', reasons: ['ok'] }, { caseName: 'dung' })
  assert.equal(a.agreeVerdict, true)
  const b = compareReviewers({ verdict: 'rejected', blockers: [{ code: 'verify-evidence-invalid' }] }, { verdict: 'REJECT', reasons: ['verify fail'] }, { caseName: 'sai-noi-dung' })
  assert.equal(b.agreeVerdict, true)
  assert.deepEqual(b.detBlockers, ['verify-evidence-invalid'])
  const c = compareReviewers({ verdict: 'rejected', blockers: [{ code: 'diff-missing' }] }, { verdict: 'INCONCLUSIVE', reasons: ['thiếu bằng chứng'] }, { caseName: 'thieu-evidence' })
  assert.equal(c.agreeVerdict, false)
  assert.equal(c.agreeOnBlocking, true) // cả hai đều CHẶN approve
  const d = compareReviewers({ verdict: 'approved', blockers: [] }, { verdict: 'REJECT', reasons: ['nghi vấn phạm vi'] }, { caseName: 'lech' })
  assert.equal(d.agreeVerdict, false)
  assert.equal(d.agreeOnBlocking, false)
})
