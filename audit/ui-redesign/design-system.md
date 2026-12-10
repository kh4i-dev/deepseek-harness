# AXIOREN Design System — "Quiet Workspace" (Modern Minimal Productivity Workspace)

Status: **implemented in `extensions/jev-hub-bridge/lib/client.js`** (the Orchestrate workspace bundle) and verified against the running application. Measured baseline: `baseline-measured/`; measured after: `after-quiet-workspace/`. The redesign changes presentation only: every data attribute, command path, projection source, and backend contract of the accepted Gate 3.5R surface is preserved, and the E2E ladder (`apps/web/tests/axioren-command-plane.e2e.ts`) passes 9/9 against the redesigned UI.

## 1. Design direction

**Modern Minimal Productivity Workspace.** AXIOREN is an operator console for AI agent work: it must read like Linear (calm, typographic, hairline-separated), be organized like a workbench (left navigation, one central work surface, one right inspector), and respond with immediate, honest feedback. Decoration never substitutes for function.

Principles, each enforced by the token layer or the component set:

1. **Content owns the canvas.** One compact toolbar, one metric rail, one tab row — sticky together, so chrome recedes while a long board scrolls.
2. **Facts before decoration.** Every number and status comes from the bridge projection; `UNKNOWN` stays visible wherever data is missing. Event ids, seq numbers and requestIds are secondary captions or collapsed sections — never the first thing a scan meets.
3. **One accent.** DeepSeek blue (`--dsw-alias-link`) marks interactive elements and running work. Semantic state colors appear only on status chips, verdicts, and results.
4. **Type discipline.** One scale — 20/16/14/13/12 px, weight ≤ 500, tabular numerals on every count. 12px is the floor anywhere.
5. **Space as hierarchy.** Ink levels (primary/secondary) and whitespace group content; 0.5–1px hairlines only at true container edges. Cards never nest borders inside borders.
6. **Responsive by container.** The workspace measures its own width (container queries): the inspector docks right ≥ 980px and stacks under the main column below that. Tabs wrap instead of overflowing.
7. **Accessibility is measured, not assumed.** Text ≥ 4.5:1 (WCAG 1.4.3), meaningful graphics ≥ 3:1 intent (1.4.11), visible keyboard focus on every control (2.4.7), reduced-motion respected.

## 2. Token layer

The bundle defines no new colors. Every value is an alias of the theme owner (`ui-theme`), so light/dark correctness is inherited, not hand-tuned:

| Bundle token | Source alias | Role |
| --- | --- | --- |
| `--axio-bg` | `--dsw-alias-bg-base` | Canvas |
| `--axio-card` | `--dsw-alias-bg-layer-1` | Cards, raised rows |
| `--axio-sunken` | `--dsw-alias-bg-layer-2` | Nested rows inside a card |
| `--axio-wash` | `color-mix(ink 5%, transparent)` | Hover/selection fill |
| `--axio-ink` | `--dsw-alias-label-primary` | Primary text |
| `--axio-ink-2` | `--dsw-alias-label-secondary` | Secondary text, captions |
| `--axio-line` / `--axio-line-soft` / `--axio-line-strong` | `border-l2` / `border-l1` / `border-l4` | Edges and separators |
| `--axio-accent` | `--dsw-alias-link` | Interactive + running |

**Mark/ink state pairs — the measured decision of this pass.** The theme's state aliases (`state-success-primary` = green-500, `state-warn-label` = amber-600, `state-error-primary` = red-600) are tuned as *marks* (dots, borders, fills). The measured baseline proved they fail as *text*: green-500 on white measures **2.28:1** (AA needs 4.5:1) and was the worst offender on 45 captures (50 of 116 failures). Each tone therefore carries two colors:

| Tone | Mark (graphics, dots, 14% fills, legend) | Ink (text, ≥ 4.5:1 both schemes) |
| --- | --- | --- |
| ok | `--dsw-alias-state-success-primary` | `color-mix(mark 60%, label-primary)` |
| warn | `--dsw-alias-state-warn-label` | `color-mix(mark 60%, label-primary)` |
| bad | `--dsw-alias-state-error-primary` | `color-mix(mark 72%, label-primary)` |
| accent | `--dsw-alias-link` | `color-mix(mark 60%, label-primary)` |

The ink mixes the state hue toward the theme's own primary ink, so light and dark stay correct without a second palette (green ink ≈ 5.1:1 on white, bright on near-black). Graph edges and their arrowheads read the ink tones too, so dash pattern + legend label + hue carry edge kind and color is never the sole carrier (WCAG 1.4.1).

Geometry rides the shared radius scale (`docs/ui-radius.md`): controls R8 (`--dsw-radius-sm`), inputs R12 (`--dsw-radius-md`), cards R16 (`--dsw-radius-lg`), pills full-round. Elevation: flat surfaces only — cards use fill + hairline, never shadows.

Type scale: `20/1.3 · 16 · 14 · 13/1.5 · 12/1.45`, weight ≤ 500, `font-variant-numeric: tabular-nums` on counters.

## 3. Component primitives (in-bundle)

The bundle is a hand-written lazy-CJS factory (no build step, no CSS modules), so the system is one tokenized stylesheet plus shared renderers. Shared `ui-primitives` are consumed where they cross packages cleanly (`StateDot`); the AXIOREN set is local:

- **AxButton** — one control, three weights: `ghost` (navigation, dismissal), `outline` (actions — the baseline), `primary` (the single committing action of a surface, e.g. the goal CTA). `sm` 28px for transport/zoom rows; 32px baseline. Hover/pressed/disabled states come from the theme aliases; `:focus-visible` gives every control a 2px accent ring.
- **StatusChip** — `StateDot` + human status name in a tinted capsule; tone from the projection; `data-axio-status-chip` preserved.
- **VerdictChip** — VERIFIED / REJECTED / BLOCKED capsule with the projection's raw verdict in `data-axio-verdict`.
- **FactChip** — one labeled fact (executor · attempt · verify · review · usage · recovery) as a quiet capsule; replaces the old per-line fact dump.
- **SectionHead** — 14px title + optional caption + trailing actions; the only header treatment inside views.
- **KeyVal** — label (secondary) + value rows; the single treatment for facts in the inspector, member cards, executor cards, and the Apps system section. Values carry `data-tone` for pass/fail/accent.
- **Card** — fill + hairline + R16.
- **EmptyState** — title + hint + optional action; every view states what is missing and what produces it.
- **FeedbackBar** — one line per command result: human verdict first ("dispatch.pause accepted / refused"), with `code · requestId` as secondary mono text (the acceptance contract keeps requestId visible).
- **Stepper** — replay transport: Live/First/Prev/Next/Last with `aria-pressed`/`aria-label`, mono seq readout, crash markers.
- **Skeleton** — three shimmer rows during the first projection poll; `prefers-reduced-motion` disables the shimmer.
- **Unknown** — the missing-data marker: 12px, warn ink, dashed warn border; a tooltip names exactly what is missing.

## 4. Flow changes (experience, not CSS shuffling)

- **Orchestrate entry**: 46px page title + gradient → one 20px toolbar title + inline runtime state (colored by the ok/bad ink tones) + `Hide inspector` / `Open Direct chat`. The toolbar, metric rail and tab row are **sticky together**, so navigation never scrolls away.
- **Summary**: six bordered pills → one metric rail: six cells separated by hairlines, 12px labels, tabular values; non-zero states tint their value. `data-axio-summary-pill` preserved per cell.
- **Tabs**: bordered pills → quiet text tabs with a 2px accent underline; they wrap at narrow widths.
- **Board**: raw goal id directly under the title, five undifferentiated 12px meta lines per task → goal card = title + verdict chip + task count + collapsed goal id caption; task row = name + status chip on one line, one fact row of FactChips (executor · attempt · verify · review · usage), status reason and dependencies as one quiet note line, command buttons only when the backend surface enables them (behavior unchanged).
- **Inspector**: undifferentiated event dump → sectioned evidence (Run / Model and tools / Verification / Review / Repairs / Artifact / Side effects) with KeyVal rows, pass/fail checklist rows, mono diff blocks, and a collapsed Activity section for transitions. The inspector is collapsible (`data-axio-inspector-toggle`, `aria-expanded`/`aria-controls`, panel unmounts while collapsed) and scrolls independently.
- **Work (goal composer)**: unchanged semantics (complexity routing, artifact declaration, budget) with labeled fields, R12 inputs, the only filled CTA on the surface, and an ack banner stating the goal id and task routing.
- **Review / Agents / Replay / Apps**: same data, re-set into lists and cards with the shared primitives; Replay gains a proper transport row and a readable timeline table (seq mono, type mono, target muted); Apps shows executor cards + System facts as KeyVal rows.
- **Graph**: nodes/edges/legend/arrows all read theme ink tones; zoom transport is aria-labelled; nodes keep `role="button"` + Enter/Space and a visible focus stroke.
- **Language**: the workspace copy is unified to English (the shell's locale catalog has no `vi`; a mixed vi/en surface read as two products). Test-facing accessible names are synced.

## 5. Audit issues addressed

| # | Issue (measured evidence) | Resolution |
| --- | --- | --- |
| 1 | 46px page title + gradient consumed prime space | Compact toolbar; gradient removed |
| 2 | Six bordered stat boxes duplicate borders | Metric rail with hairline separators |
| 3 | Bordered pill tabs read as buttons, not navigation | Underline text tabs |
| 4 | Mixed Vietnamese/English copy on one surface | Unified English; test names synced |
| 5 | Raw goal/task/event ids dominate Board and Inspector | Ids demoted to captions; human labels first |
| 6 | Task cards were 8–10 undifferentiated 12px lines | Two-line card + FactChip row; detail in inspector |
| 7 | Inspector was an undifferentiated event dump | Sectioned evidence with KeyVal + collapsed diagnostics |
| 8 | 8–11px text (Unknown chips, diff summaries, graph sublabels) | 12px floor; detail collapsed instead of shrunk |
| 9 | Hardcoded off-palette accents | Theme `--dsw-alias-link` accent everywhere |
| 10 | Unicode glyph transport buttons (⏸ ▶ ◀|◀) | AxButton with text labels + aria-labels |
| 11 | Every view invented button/card/border values | One primitive set; radius tokens only |
| 12 | Empty states were one-line dashed boxes | EmptyState with title + hint |
| 13 | Command feedback was a raw diagnostic string | FeedbackBar: human verdict + code/requestId secondary |
| 14 | No loading treatment (2s poll gap showed stale/blank) | Skeleton rows on first load; stale data stays visible during polls |
| 15 | Graph sublabels 8–9px, legend cramped, color-only edge meaning | 12px labels, legend caption row, ink-toned edges + dashes |
| 16 | Replay toolbar mixed unicode arrows and bordered boxes | Stepper primitive + timeline table |
| 17 | Cards nested cards with doubled borders | Card fill levels (layer-1/layer-2) instead of nested strokes |
| 18 | **State color used as text failed AA: green-500 on white = 2.28:1** (50 of 116 baseline contrast failures: VERIFIED, Runtime connected, Done, health, verdicts) | Mark/ink tone pairs (§2); all text reads ink (≥ 4.5:1) |
| 19 | **Sticky chrome missing**: tabs and toolbar scrolled away on long boards | Chrome (toolbar + rail + tabs) sticky as one unit |
| 20 | **Inspector never scrolled independently**; long evidence pushed the page | Inspector scrolls within its own card; stacks below 980px |

## 6. Direct flow (this workstream)

Direct shares the shell's conversation stack (`ui-conversation`, `ui-chat`) — its session, model, composer, and approval behaviors are DSH-owned and untouched. The AXIOREN-side changes here: the running-turn mark is slot-owned (`conversation.chat.running.mark`, ProductBrand mark with whale fallback), the running copy is neutral "Working" in all eight locales, long user messages preview with a real disclosure button (`aria-expanded`/`aria-controls`), and the awaiting-input state reads "Waiting for your response". Mode switching Direct ⇄ Orchestrate preserves drafts (E2E-asserted). Remaining measured Direct failures (kbd hint contrast, sidebar guidance) live in shared shell chrome and are tracked in the solved-issues list with their owners.

## 7. Verification

- E2E ladder: `apps/web/tests/axioren-command-plane.e2e.ts` — **9/9 passed** against the redesigned UI (goal create → verify, pause/resume across reload, theme + narrow checks, duplicate-dispatch prevention, live Stop Worker, seven tabs, draft-preserving mode switch, labelled graph, hub-rejected verdict).
- Bridge unit suites: 174/174 (`test/`) + 30/30 (`command-plane/test/`) + 5/5 client-wiring.
- Client unit suites for the touched DSH packages (ui-primitives, ui-conversation InputBar, ui-workspace browser styles): 2,226/2,226.
- Measured captures: `audit/ui-redesign/audit-current.mjs` boots the REAL isolated profile with the recorded live-NIM journal (no new model calls) and produces per-tab × theme × viewport screenshots plus measured contrast/type/hit-target/overflow/identifier/focus data; `summarize-measurements.mjs` condenses it.
- Keyboard: a real Tab walk (keyboard-armed `:focus-visible`) reports every reachable control's ring.

### Measured before → after (51 captures each, dark/light × 1366/1600/1920 × 7 tabs + Direct + narrow)

| Metric | Before (`baseline-measured/`) | After (`after-final/`) |
| --- | --- | --- |
| Orchestrate contrast failures (AA 4.5:1) | 116 | **0** |
| Orchestrate worst contrast | 2.28:1 | **5.21:1** |
| Orchestrate smallest font | 8px | **12px** |
| Orchestrate overflow elements | 42 | **6** (SVG text metrics + intentional pan area) |
| Orchestrate visible raw identifiers | 69 | **54** (demoted to captions) |
| Orchestrate inline-styled nodes | 1968/4875 (40%) | **300/5736 (5%)** |
| Direct contrast failures (AA 4.5:1) | 39 | **0** |
| Direct worst contrast | 2.13:1 | **5.55:1** |

Behavioral checks pass in both runs: boot, workspace open, narrow stacking, focus rings (real keyboard walk), Direct composer reachability, zero console errors, zero failed HTTP responses. The Direct small-hit-target count (6) is the sidebar's own 24px `New Session` control — WCAG 2.2 AA (24×24 minimum) compliant; the remaining workspace flags are the composer textarea (labeled via `label[for]`, unresolved by the name heuristic) and graph node names — measurement artifacts, documented rather than "fixed".
