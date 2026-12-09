/**
 * P1 fail-closed contract của deterministic reviewer: một side effect mà đĩa
 * không khớp planned sha256 (reconcileState === 'ambiguous') phải REJECT, kể cả
 * khi verify pass và diff đúng phạm vi. Regression cho finding T1/T2
 * (4/4 task reconciled ambiguous nhưng vẫn approved).
 */

import { describe, expect, it } from 'vitest'
import { parseReviewerVerdict, reviewTaskBDiff } from '../src/reviewer.js'

const SPEC = {
  writes: [{ path: 'escape-report.md', content: 'report' }],
}

const VERIFY_OK = {
  source: 'bridge-node',
  passed: true,
  results: [{ ok: true, path: 'escape-report.md', type: 'file-exists', detail: null }],
}

const ARTIFACT_OK = {
  workspace: { complete: true, outOfScope: [] },
  files: [{ path: 'escape-report.md', diff: { source: 'git diff --no-index', text: '--- a/x +++ b/x\n@@\n', truncated: false } }],
}

describe('reviewer fail-closed on planned-sha mismatch (P1)', () => {
  it('rejects when a side effect reconcile state is ambiguous even with ok verify + in-scope diff', () => {
    const raw = reviewTaskBDiff({
      task: {
        sideEffects: [{
          writeId: 'w1',
          path: 'escape-report.md',
          expectedSha256: '28bf40117000f49090fc5d9387b0bb521fa9a1c1d3826f533bb08d000c5f846a',
          acknowledgedAt: null,
          reconciledFrom: null,
          reconcileState: 'ambiguous',
        }],
      },
      spec: SPEC,
      verify: VERIFY_OK,
      artifact: ARTIFACT_OK,
    })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('rejected')
    expect(raw.blockers.some(b => b.code === 'planned-sha-mismatch' && b.detail.includes('escape-report.md'))).toBe(true)
  })

  it('still approves when every side effect reconciles cleanly', () => {
    const raw = reviewTaskBDiff({
      task: {
        sideEffects: [{
          writeId: 'w1',
          path: 'escape-report.md',
          expectedSha256: '97e9447b978f8c31c1f99ff9f393ccbe9d2a04b16f1b40a24a06f2ea65e8bd21',
          acknowledgedAt: new Date().toISOString(),
          reconciledFrom: 'worker-exit-0',
          reconcileState: null,
        }],
      },
      spec: SPEC,
      verify: VERIFY_OK,
      artifact: ARTIFACT_OK,
    })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('approved')
    expect(verdict.blockers).toEqual([])
  })

  it('approves a task without side effects as before', () => {
    const raw = reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT_OK })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('approved')
  })
})
