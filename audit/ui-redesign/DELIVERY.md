# AXIOREN UI/UX redesign — delivery (2026-11-21)

Workstream: **Modern Minimal Productivity Workspace** ("Quiet Workspace" design system). Scope: the assembled AXIOREN app — Orchestrate workspace (`extensions/jev-hub-bridge/lib/client.js`) and the Direct flow's shared chrome. All work verified against the real running application; no live model calls (recorded live-NIM journal replay for captures).

## 1. Deliverables map

| Deliverable | Where |
| --- | --- |
| Design system (direction, tokens, primitives, flows) | `design-system.md` |
| Consolidated audit (root causes → resolutions) | `audit-2026-11-21.md` |
| Measured BEFORE (real app, 51 captures) | `baseline-measured/` (+ `before/`, `before-v2/` visual sets) |
| Measured AFTER (real app, 51 captures) | `after-final/` (+ `after-quiet-workspace/` intermediate) |
| Measurement harness (reproducible) | `audit-current.mjs` + `summarize-measurements.mjs` |
| Reference research (licenses verified) | `reference-inventory.md` |
| Status narrative | `baseline.md` |

## 2. Design direction

**Modern Minimal Productivity Workspace**: an operator console for AI agent work that reads calm and typographic (Linear-like), organizes as navigation + one work surface + one inspector (workbench), and answers every action with honest, immediate feedback. Seven principles enforced by the token layer and primitives are in `design-system.md` §1. The decisive measured choice: **mark/ink state pairs** — the theme's state colors are marks (3:1 graphics); text uses a hue-preserving ink mix (4.5:1) because the raw state green measured 2.28:1 as text.

## 3. Flow redesigns by experience

- **Orchestrate entry** — one sticky chrome (toolbar + metric rail + tabs); content owns the canvas below it.
- **Work (goal composer)** — labeled fields, the only filled CTA, ack banner naming the goal and its routing; semantics untouched.
- **Board** — goal card + verdict chip + task rows as name/status/fact-chips; ids and diagnostics demoted; commands only when the backend surface enables them.
- **Inspector** — sectioned evidence (Run / Model / Verification / Review / Repairs / Artifact / Side effects) with KeyVal rows and a collapsed Activity log; collapsible, scrollable, container-responsive.
- **Graph** — ink-toned edges/arrows with dash patterns + legend, aria-labelled zoom transport, keyboard-openable nodes.
- **Replay** — a real transport stepper (Live/First/Prev/Next/Last, crash markers) over a readable mono timeline table.
- **Review / Agents / Apps** — list/card re-sets over the shared primitives with empty states that say what is missing.
- **Direct** — running mark slot-owned (brand mark, whale fallback), neutral "Working" copy in eight locales, long-message preview with a real disclosure button, "Waiting for your response" awaiting state, draft-preserving Direct⇄Orchestrate switch; the measured AA corrections to shared chrome (composer placeholder, shortcut keys, sidebar section header now `label-secondary`).

## 4. Measured results (51 captures per run; dark/light × 1366/1600/1920 × 7 tabs + Direct + narrow)

| Metric | Before | After |
| --- | --- | --- |
| Orchestrate contrast failures (AA) | 116 | **0** |
| Orchestrate worst contrast | 2.28:1 | **5.21:1** |
| Orchestrate smallest font | 8px | **12px** |
| Orchestrate overflow elements | 42 | **6** (intentional: SVG text metrics, pan area) |
| Orchestrate inline-styled nodes | 40% | **5%** |
| Direct contrast failures (AA) | 39 | **0** |
| Direct worst contrast | 2.13:1 | **5.55:1** |

Behavioral checks pass in both runs: boot, workspace open, narrow inspector stacking, focus rings via real keyboard walk, Direct composer reachability, zero console errors, zero failed HTTP responses.

## 5. E2E and test results (all against the redesigned UI)

| Suite | Result |
| --- | --- |
| `apps/web/tests/axioren-command-plane.e2e.ts` (real harness + real Playwright) | **9/9 pass** (3× standalone across the workstream) |
| Bridge units (`test/`) | **174/174** |
| Command-plane units (`command-plane/test/`) | **30/30** |
| Client wiring | **5/5** |
| Touched DSH client suites (ui-primitives, ui-conversation, ui-workspace) | **2,226/2,226** |
| `build:check` (host + client aggregates) | **2/2 pass** |
| Measured UI audits (before AND after): 7 behavioral checks each | **7/7 both runs** |

**Full web lane (Windows dev host):** 124/123/5 files, 762/279/69 tests — dominated by the **pre-existing, documented Windows replay problem** (`turn/end` timeouts across unrelated DSH scenarios; `approval-composer.e2e.ts` shows the same 2 failures `baseline.md` recorded before this workstream). Two controls separate the redesign from that noise, both in `e2e-results/RESULTS.md`: (1) the AXIOREN suite passes **9/9 standalone on the identical tree** that showed 4 in-lane failures; (2) `test:gui`'s 45 failing tests reproduce **identically with the three redesign CSS files stashed**. Full analysis: `e2e-results/RESULTS.md`.

## 6. Solved issues

| # | Issue (measured evidence) | Resolution |
| --- | --- | --- |
| 1 | 46px page title + gradient consumed prime space | Compact toolbar; gradient removed |
| 2 | Six bordered stat boxes | Metric rail, hairline separators |
| 3 | Bordered pill tabs read as buttons | Underline text tabs |
| 4 | Mixed Vietnamese/English copy | Unified English; tests synced |
| 5 | Raw goal/task/event ids dominated Board/Inspector | Ids demoted to captions |
| 6 | Task cards were 8–10 undifferentiated lines | Two-line card + FactChip row |
| 7 | Inspector was an event dump | Sectioned KeyVal evidence + collapsed Activity |
| 8 | 8–11px text (chips, graph sublabels, transitions) | 12px floor; collapse instead of shrink |
| 9 | Hardcoded off-palette accents | `--dsw-alias-link` accent everywhere |
| 10 | Unicode glyph transport buttons | AxButton with text labels + aria-labels |
| 11 | Every view invented button/card values | One primitive set; radius tokens only |
| 12 | One-line dashed empty states | EmptyState with title + hint |
| 13 | Feedback was a raw diagnostic string | FeedbackBar: human verdict + code/requestId secondary |
| 14 | No loading treatment (2s poll gap) | Skeleton rows; stale data stays visible |
| 15 | Graph sublabels 8–9px; color-only edge meaning | 12px labels; legend + dash + ink tones |
| 16 | Replay toolbar mixed unicode arrows | Stepper primitive + timeline table |
| 17 | Cards nested cards | Fill levels instead of nested strokes |
| 18 | **State color as text failed AA (2.28:1)** — 50 of 116 failures | Mark/ink tone pairs (design-system §2) |
| 19 | Toolbar/tabs scrolled away on long boards | Sticky chrome unit |
| 20 | Inspector never scrolled independently | Own scroll region; stacks < 980px |
| 21 | Review task rows were 20px hit targets | `.ax-review-task` 32px min-height |
| 22 | Composer placeholder 2.1:1; shortcut hints 3.7:1; sidebar section header 3.5:1 | Shared chrome reads `label-secondary` (AA measured) |
| 23 | Prior session's "2.28:1 is a timing artifact" misdiagnosis | Corrected in `baseline.md` with the composited-surface probe |

## 7. Remaining known items (honest gaps)

- G5 criterion 2 (unified permission dock across the two approval scopes) is untouched — a different seam, tracked in `ROADMAP.md` §7.
- Desktop distribution acceptance (windows/installer flows) is out of this workstream's evidence.
- The 6 residual "overflow" flags are intentional internals (SVG text metrics, the sidebar's own scroll/mask regions); the "New Session" control is 24×24 — WCAG 2.2 AA compliant.
- The theme's state marks themselves (green-500 as a graphic) remain ~2.3:1 against white; the system now keeps them off text, and the host theme owns any future mark retune.
