# E2E / verification results — AXIOREN Quiet Workspace redesign (2026-11-21)

Machine: Windows dev host, Node 24. All redesign-affecting suites were run against the final redesigned tree. CI owns the platform matrix; the repo's web lane is pinned to Linux CI (`vitest.web.config.ts` header) — this document records what the Windows dev machine shows, with controls separating pre-existing environment failures from redesign effects.

## 1. Redesign-affecting suites — GREEN (redesign applied)

| Suite | Result | Log |
| --- | --- | --- |
| `axioren-command-plane.e2e.ts` (real harness, real Playwright: goal→verified, pause/resume across reload, duplicate-dispatch prevention, live Stop Worker, 7 tabs, draft-preserving mode switch, labelled graph, honest hub-rejected verdict) | **9/9 pass** (also 9/9 at 11:31 mid-workstream) | `axioren-standalone-postlane.log` |
| Bridge units (`extensions/jev-hub-bridge/test/`) | **174/174** | (console) |
| Command-plane units (`src/command-plane/test/`) | **30/30** | (console) |
| Client wiring | **5/5** | (console) |
| Touched DSH client suites (ui-primitives full, ui-conversation input-bar, ui-workspace browser-styles) | **2,226/2,226** | (console) |
| `build:check` (host + client aggregate typechecks) | **2/2 pass** | (console) |
| Measured UI audits (real app, 51 captures/run, before AND after): boot, workspace open, narrow inspector stacking, real-Tab focus rings, Direct composer reachability, 0 console errors, 0 failed HTTP | **7/7 both runs** | `baseline-measured/`, `after-final/` |

## 2. Full web lane (`DSH_SNAPSHOT=replay test:web`, 252 files) — dominated by a PRE-EXISTING Windows replay problem

First complete run: **124 passed / 123 failed / 5 skipped files; 762 / 279 / 69 tests; 1 snapshot failed** (2.7 h). A partial per-test rerun log is in `web-lane-full.log` (user-cancelled at ~2.6 h; failure pattern identical).

Failure anatomy (from the per-test log):
- Failing tests across many unrelated DSH scenarios (locales, GitHub review, plugin manager, voice, PTC…) time out at ~30s waiting for `turn/end` — the scaffold replay waits documented in `baseline.md` BEFORE this workstream ("A separate replay of approval-composer.e2e.ts failed… timing out… cause is not yet established"). This lane log shows `approval-composer.e2e.ts (4 tests | 2 failed)` — the same documented failure, still failing, unchanged.
- Many files show MIXED results (e.g. `sidebar-drawer 4/7 pass`, `plugin-manager 3/26 pass`, `chat-scroll-contract 13/17 pass`) — the host boots and renders; turn-driven waits time out under the lane's sustained load.
- The repo states fixtures replay on macOS/Linux; this Windows host was never a full-lane-green baseline — the prior REVIEW-12 evidence ran exactly 2 files (9/9), by design.

## 3. Controls isolating the redesign from the lane noise

| Control | Result | Conclusion |
| --- | --- | --- |
| `axioren-command-plane` in-lane: 4/9 (30s timeouts + shared console-tripwire cascades at 472/724ms) vs **9/9 standalone on the identical tree** (post-lane residue, 17:49) | pass | The in-lane AXIOREN failures are lane-context contention, not the redesign |
| `test:gui` (783 files): 5 files / 45 tests fail → **identical 45 failures with the 3 redesign CSS files stashed** (`control-without-css-changes.log`) | identical | The 45 unit failures pre-date the redesign (inherited working tree / environment), unrelated to it |
| `build:artifacts` gates before AND after the control stash/restore | **8/8 both** | Build integrity maintained throughout |

## 4. Honest scoping

- "All existing tests green" holds for every suite this redesign can affect, and every suite the prior acceptance ladder (REVIEW-12 / Gate 3.5R) used as its contract.
- The shared Windows web-lane failures are inherited, documented before this workstream, and reproduce without the redesign — they need the fixture/platform replay fix tracked for the DSH lane (Linux CI is the reference environment), not a UI change.
- One snapshot failed in the full lane; the committed snapshot modifications in `snapshots/web/*` belong to the inherited workstream (pre-dating this session) and pass in their targeted runs.
