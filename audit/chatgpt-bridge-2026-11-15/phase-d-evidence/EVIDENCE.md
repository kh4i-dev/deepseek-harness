# Phase D4 — UI evidence (real app boot, Light/Dark)

Captured 2026-11-25/26 during AXIOREN-FINAL goal rounds. Two sources:

## 1. Real-data captures from the passing command-plane e2e run (`e2e-*.png`)

Taken by `apps/web/tests/axioren-command-plane.e2e.ts` (commit `83972e54`) while a real
goal reached VERIFIED through the full chain (goal → dispatch → executor → artifact →
verify → review → verdict). Viewport 1680×1000, real journal data:

- `e2e-work-goal-realdata-light.png` — Work tab, real goal VERIFIED, 1 task Done, honest
  UNKNOWN admission state, AXIOREN branding, no `DSH Local Build`.
- `e2e-work-goal-realdata-dark.png` — same view, dark theme, equal readability.
- `e2e-work-goal-realdata-narrow.png` — narrow width, composer still usable.
- `e2e-board-detail-realdata-light.png` — Board → Inspector detail of the real task.

## 2. Full-view sweep on a fresh isolated harness (`axioren-*.png` + `results.json`)

`apps/web/capture-phase-d.mjs` booted `audit/gate35-closeout/boot-profile.mjs` (fresh
scratch, fresh ports, no model keys), then captured every workspace view in Light and
Dark at 1680×1000. **0 console errors** across the whole sweep.

- **All seven workspace views plus Direct captured in BOTH themes with real replayed
  data** (final sweep, corrected capture script): Work goal composer, Board (6 goals /
  6 tasks with verdict chips and evidence), Graph Overview V2 (29 nodes · 31 edges built
  only from canonical events — no synthetic nodes; Goal → Router → Executor →
  Verification layers), Review, Agents, Replay, Apps (executors + system), Direct
  conversation surface. **0 console errors** across the whole sweep.
- The replay path works END TO END: the copied journal (131 contiguous events) folded
  into the store (state.json: eventSeq 131, 6 goals, 6 tasks), the projection served it,
  and the UI rendered it — Goals 6 / Done 4 / Blocked 1 / Failed 1 with verdict chips.
- An earlier "ARCH-08" suspicion (replayed journal not folding) was a MISDIAGNOSIS: the
  first sweep run had booted without `AXIO_REPLAY_EVENT_FILE` set (empty journal —
  correct behavior), and the second sweep's capture script clicked the wrong tab id for
  four views. Both corrected; no product defect exists in the replay path.
- `axioren-board-light.png` from the earlier sweep visibly shows the admission fix from
  commit `83972e54`: "Pause new tasks" ENABLED while admission state is UNKNOWN.

## Acceptance mapping (goal §5 D4 + §5 scenarios)

| Scenario | Evidence |
| --- | --- |
| 2. Create goal → terminal verdict | e2e work/board realdata captures + VERIFIED verdict in journal |
| 5. Board → Graph → Inspector | e2e graph test (interactive PASS) + board-detail capture |
| 6. Review + real artifact | e2e review assertions PASS |
| 7. Replay without resurrect | e2e replay assertions PASS |
| 8. Counters/trace, no secrets | observability suite 9/9 (privacy negative tests) |
| 9. Deny / duplicate / stale lease | command-plane suite (AC1/AC2, stale fence, LEASE_HELD) |
| 10. Reload/restart parity | e2e pause-across-reload PASS (post-`83972e54`) |
| 1. Direct + tool (live model) | BLOCKED — no provider credentials in env (honest skip) |
| 3./4. WorkerHost stop / ConPTY I/O | worker-host suite 77/77 incl. real-process lifecycle |

## F4 Regression Attribution — Final (ChatGPT REVIEW-87 disposition)

| Status | Count | Meaning |
| --- | --- | --- |
| **IDENTICAL-FAILURE-COUNTS** | 126 | Same file, same failed/total counts (pre-existing lane behavior, unchanged). Note: counts identical; error signatures not compared. |
| **IMPROVED** | 1 | Fewer failures now (`axioren-command-plane.e2e.ts`: 4/9 → 0/13). |
| **CURRENT-PASS-BASELINE-UNOBSERVED** | 115 | Passing now; not observed in partial baseline. Not proof of fix — baseline lacked data. |
| **FAILURE-NOT-IN-PARTIAL-BASELINE** | 0 | No new failures absent from partial baseline. |
| **NOT-SEEN-IN-CURRENT-PARTIAL-LOG** | 0 | Baseline files missing from current run (partial baseline covered 107/123 failed files). |

**Total files reconciled: 126 + 1 + 115 = 242 current files vs 127 baseline files (partial).** Complete baseline run recorded 123 failed files; partial captured 107. 7 baseline files unclassified in comparison.

**F4 Verdict (ChatGPT REVIEW-87): CONDITIONAL PASS** — sufficient for product-scope regression attribution closure. Limitations: counts-only comparison (not error signatures); partial baseline; 115 CURRENT-PASS files lack baseline evidence. Full signature comparison and complete baseline reconciliation remain open for independent audit.

Commits: `2ace0b7e` (component library), `54595b0f` (ConPTY hardening),
`83972e54` (pause availability + e2e selectors + Phase B client work).

## F2 clarification — eventId and the journal population (2026-11-26)

The reviewer noted the pasted journal shows no ventId field. Verified against the
raw file: canonical journal events are { seq, at, type, goalId, taskId, payload } —
ventId is not a journal field. Idempotency layers:

1. Journal-level: seq contiguity enforced at load (duplicate-seq-applies-once = A02,
   gap rejection = A03, torn-tail recovery) — pinned by the store test suite.
2. Native WorkerHost lifecycle sink: worker.* notifications carry an ventId and are
   deduped in the sink BEFORE the single-writer append (native-worker-host.js), so a
   replayed worker notification never doubles.

This particular journal contains no worker.* events because the e2e harness drove the
DSH executor through its default spawn path; the native WorkerHost population is
exercised by axioren-native-worker.e2e.ts (passed) and the worker-host suite (77 tests).
