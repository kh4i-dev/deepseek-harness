/**
 * R4b — Side-Effect Replanned Contract (fail-closed 3 chốt):
 * replanned chỉ gỡ blocker planned-sha-mismatch khi ĐỒNG THỜI:
 * (i) gateId trỏ gate resolved + khớp supersedesPlannedSha cũ;
 * (ii) dispatchId khớp dispatch hiện hành;
 * (iii) đĩa khớp newPlannedSha (artifact.files[].diskSha256).
 * 3 negative: unauthorized replan / post-replan disk tamper / stale replan.
 */

import { describe, expect, it } from 'vitest'
import { parseReviewerVerdict, reviewTaskBDiff } from '../src/reviewer.js'

const SPEC = { writes: [{ path: 'config.ts', content: 'merged' }] }
const VERIFY_OK = { source: 'bridge-node', passed: true, results: [{ ok: true, path: 'config.ts', type: 'file-exists', detail: null }] }
const ARTIFACT = (diskSha) => ({
  workspace: { complete: true, outOfScope: [] },
  files: [{ path: 'config.ts', diskSha256: diskSha, diff: { source: 'git diff --no-index', text: '--- a/x +++ b/x\n@@\n', truncated: false } }],
})

const OLD_SHA = '559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd'
const NEW_SHA = '0d2f2e23abd430239b6fd5db2b6363bd1ec9949e65430e4376540724adfe673e'
const GATE_ID = 'gate-t-b'
const DISPATCH_ID = 'disp-t1-4'

function baseTask(overrides = {}) {
  return {
    gate: { gateId: GATE_ID, type: 'answer_conflict', status: 'resolved', resolution: 'merge both' },
    dispatchRecord: { dispatchId: DISPATCH_ID, status: 'open' },
    replannedEvents: [],
    sideEffects: [{ writeId: 'w1', path: 'config.ts', expectedSha256: NEW_SHA, acknowledgedAt: null, reconciledFrom: null, reconcileState: 'ambiguous', replannedFrom: GATE_ID, replannedDispatchId: DISPATCH_ID, replannedSupersedesSha: OLD_SHA, replannedNewSha: NEW_SHA }],
    ...overrides,
  }
}

describe('R4b replanned contract (reviewer fail-closed 3 chốt)', () => {
  it('gỡ blocker planned-sha-mismatch khi replanned hợp lệ + đĩa khớp newPlannedSha', () => {
    const task = baseTask({
      replannedEvents: [{ taskId: 't-b', dispatchId: DISPATCH_ID, gateId: GATE_ID, path: 'config.ts', supersedesPlannedSha: OLD_SHA, newPlannedSha: NEW_SHA, baseRev: 'head' }],
    })
    const verdict = parseReviewerVerdict(reviewTaskBDiff({ task, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT(NEW_SHA) }))
    expect(verdict.verdict).toBe('approved')
    expect(verdict.blockers.filter(b => b.code === 'planned-sha-mismatch')).toEqual([])
  })

  it('negative (a) unauthorized replan: gate chưa resolved → vẫn REJECTED', () => {
    const task = baseTask({
      gate: { gateId: GATE_ID, type: 'answer_conflict', status: 'open' },
      replannedEvents: [{ taskId: 't-b', dispatchId: DISPATCH_ID, gateId: GATE_ID, path: 'config.ts', supersedesPlannedSha: OLD_SHA, newPlannedSha: NEW_SHA, baseRev: 'head' }],
    })
    const verdict = parseReviewerVerdict(reviewTaskBDiff({ task, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT(NEW_SHA) }))
    expect(verdict.verdict).toBe('rejected')
    expect(verdict.blockers.some(b => b.code === 'planned-sha-mismatch')).toBe(true)
  })

  it('negative (b) post-replan disk tamper: đĩa lệch newPlannedSha → REJECTED', () => {
    const task = baseTask({
      replannedEvents: [{ taskId: 't-b', dispatchId: DISPATCH_ID, gateId: GATE_ID, path: 'config.ts', supersedesPlannedSha: OLD_SHA, newPlannedSha: NEW_SHA, baseRev: 'head' }],
    })
    const verdict = parseReviewerVerdict(reviewTaskBDiff({ task, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT('tampered-sha-000') }))
    expect(verdict.verdict).toBe('rejected')
    expect(verdict.blockers.some(b => b.code === 'planned-sha-mismatch')).toBe(true)
  })

  it('negative (c) stale replan: dispatchId đã supersede → REJECTED', () => {
    const task = baseTask({
      replannedEvents: [{ taskId: 't-b', dispatchId: 'disp-t1-1-stale', gateId: GATE_ID, path: 'config.ts', supersedesPlannedSha: OLD_SHA, newPlannedSha: NEW_SHA, baseRev: 'head' }],
    })
    const verdict = parseReviewerVerdict(reviewTaskBDiff({ task, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT(NEW_SHA) }))
    expect(verdict.verdict).toBe('rejected')
    expect(verdict.blockers.some(b => b.code === 'planned-sha-mismatch')).toBe(true)
  })
})
