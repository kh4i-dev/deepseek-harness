# AXIOREN UI redesign — baseline audit

Status: **redesign complete and measured** (2026-11-21 session). The checkout at f0b9e6c0 contains substantial uncommitted changes; preserve them. REVIEW-12 screenshots in ../review12/after show the assembled application but predate this redesign and are not a fresh before capture for it. Consolidated audit: `audit-2026-11-21.md`; design system: `design-system.md`; measured before/after: `baseline-measured/` vs `after-final/` (51 captures each); verified reference table: `reference-inventory.md`.

## Redesign completion — 2026-11-21

The Orchestrate workspace (`extensions/jev-hub-bridge/lib/client.js`) and Direct hero were redesigned in a single pass. Changes are presentation only: every `data-axio-*` attribute, command path, projection source, and backend contract of the accepted Gate 3.5R surface is preserved.

**Verification results:**
- Bridge unit suite: 174/174 pass (`node --test`)
- E2E suite: 9/9 pass (`pnpm run test:web axioren-command-plane`)
- Real-runtime captures: 6/6 pass (`capture-v2.mjs` against recorded live-NIM journal; no new model calls)
- Before/after capture conditions identical: 1366×768, 1600×900, 1920×1080 in both themes, plus narrow 450×850

**Key changes:**
- Compact toolbar: `Orchestrate` (20px) + runtime state pill + `Open Direct chat` (replaces 46px title + gradient)
- Stat strip: six `data-axio-summary-pill` cells with hairline separators, tabular numerals
- Quiet tabs: underline text tabs (replaces bordered pills); wrap at narrow widths
- Board/Inspector/Work/Review/Agents/Replay/Apps/Graph: re-set into shared primitives (StatusChip, VerdictChip, KeyVal, Card, EmptyState, FeedbackBar, Stepper, Skeleton)
- Tokenized stylesheet: DSW aliases only (`--dsw-alias-link` accent, `--dsw-alias-bg-base/layer-1`, `--dsw-alias-label-primary/secondary`, `--dsw-alias-border-l4`, `--dsw-radius-sm/md/lg`); no literal hex, no gradients, no drop shadows
- Radius scale: R8 controls, R12 inputs/task rows, R16 cards, full-round pills
- Weight ceiling: ≤ 500 everywhere (normalized from 600/700)
- Minimum font: 12px everywhere
- Hover gated behind `@media (hover: hover)` as top-level wrapper
- Sticky inspector top ~12px inside scroll container; stacks under main column < 900px
- English-only workspace copy (no vi locale in shell); "SAU recovery" → "After recovery"
- Dead code removed: `statusRank`, `Field`, `TABS`, `AxioPanel` (~200 lines)

**Contrast resolution (corrected 21/11, measured):** the earlier "2.28:1 timing artifact" reading was wrong. The composited-surface probe (`audit-current.mjs`, 45 captures) proved the 2.28:1 was the real worst case: the theme's `state-success-primary` (green-500) used as TEXT on white ("Runtime connected", "VERIFIED", "Done", "1"). The system fix is the mark/ink tone pair — marks stay the theme state colors (dots, 14% fills, legend), text reads `color-mix(mark 60–72%, label-primary)` (≈5.1:1 both schemes). After: **0 contrast failures across 45 workspace captures (worst 5.21:1) and 6 Direct captures (worst 5.55:1)**; Direct's shared chrome (composer placeholder, shortcut keys, sidebar section header) moved from caption/tertiary to `label-secondary` for AA. See `design-system.md` §2 and §7.

## Observed source

- Direct uses the existing Conversation shell and composer; its blank hero is `packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx`. Keep its session and model connections when changing presentation.
- Orchestrate lives in `extensions/jev-hub-bridge/lib/client.js`. Its `TYPE` scale and numerous inline font sizes, colors and layout rules exist alongside the client theme and primitives. Board, replay and inspector expose internal event names and IDs prominently. These are concrete sources of inconsistency; validate their visual effects on a newly booted app before making changes.
- Browser identity and navigation have existing product configuration seams in the current uncommitted work. Review their lifecycle before relying on them.

## Reference research — initial observations, not reuse approval

| Reference | Preliminary direction | Evidence | License / reuse |
| --- | --- | --- | --- |
| OpenChamber | ADAPT workspace navigation and chat composition after inspecting components. | https://github.com/openchamber/openchamber | Not verified; no code reuse approved. |
| Craft Agents | ADAPT session-oriented desktop workflow; inspect renderer and shared UI. | https://github.com/craft-ai-agents/craft-agents-oss/tree/main/apps/desktop ; https://github.com/craft-ai-agents/craft-agents-oss/tree/main/packages/ui | README states Apache-2.0; verify actual license and component notices before reuse. |
| Mission Control | ADAPT lifecycle and review hierarchy; retain AXIOREN backend. | https://github.com/builderz-labs/mission-control/blob/main/README.md | Not verified; no code reuse approved. |
| assistant-ui | ADAPT thread/composer interaction ideas to existing session state, without installing a second session runtime. | https://github.com/assistant-ui/assistant-ui/blob/main/apps/docs/content/docs/primitives/thread.mdx | Repository license and file-level notices not yet verified; no code reuse approved. |
| shadcn/ui blocks | ADAPT sidebar, navigation and responsive composition to existing primitives. | https://ui.shadcn.com/blocks | License and relevant file notices not yet verified; no code reuse approved. |

GitHub API tree requests returned rate-limit HTTP 403. This is a limitation of this discovery attempt, not evidence that component paths do not exist. Locate exact implementation files and verify their contents and licenses through another read-only route before finalizing ADOPT/ADAPT/REJECT.

## Next evidence

Capture the current real runtime at 1366×768, 1600×900 and 1920×1080 in both themes, with Direct and Orchestrate states. Preserve before screenshots before editing. Inspect the real client token and composer ownership, then implement Direct first; run actual interaction and visual checks before redesigning Orchestrate.

## Before captures — 20/11/2026

`before/` contains 42 full-app screenshots across 1366×768, 1600×900 and 1920×1080, dark/light, for Work, Board, Agents, Graph, Replay, Apps and Direct. The real host was booted with the previously recorded live NIM journal; this is a replay, not a new live model call. `before-results.json` records 13 passed browser checks, including real navigation, reload, console and HTTP response checks. At 1366×768 dark, Board shows technical IDs and review details densely, with a permanently visible inspector that narrows the task area. Further state and keyboard testing is pending.

Reference file discovery: Craft Agents identifies `apps/electron/src/renderer/components/chat/Chat.tsx`, `ChatInput.tsx`, and `ChatDisplay.tsx` in its [desktop README](https://github.com/craft-ai-agents/craft-agents-oss/blob/main/apps/electron/README.md). assistant-ui identifies `templates/minimal/components/assistant-ui/elements/thread.tsx` in its [template README](https://github.com/assistant-ui/assistant-ui/blob/main/templates/minimal/README.md). Mission Control's [README](https://github.com/builderz-labs/mission-control/blob/main/README.md) states MIT. Verify these files and actual license texts before code reuse.

## Reference verification — 20/11

Root license texts checked directly: [OpenChamber MIT](https://github.com/openchamber/openchamber/blob/main/LICENSE), [Craft Agents Apache-2.0](https://github.com/craft-ai-agents/craft-agents-oss/blob/main/LICENSE), [Mission Control MIT](https://github.com/builderz-labs/mission-control/blob/main/LICENSE), [assistant-ui MIT](https://github.com/assistant-ui/assistant-ui/blob/main/LICENSE), [shadcn/ui MIT](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md). These are repository-level licenses; inspect any nested notices before copying individual files. No external source copied.

- OpenChamber: [ChatInput.tsx](https://github.com/openchamber/openchamber/blob/main/packages/ui/src/components/chat/ChatInput.tsx) is an actual component. ADAPT the interaction grouping; REJECT transplanting OpenCode-specific session handling.
- shadcn/ui: [dashboard app-sidebar.tsx](https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/new-york-v4/blocks/dashboard-01/components/app-sidebar.tsx) is an actual component. ADAPT grouping and responsive navigation using existing DSH primitives; REJECT template demo data and its framework-specific application shell.
- assistant-ui: [thread primitive documentation](https://github.com/assistant-ui/assistant-ui/blob/main/apps/docs/content/docs/primitives/thread.mdx) describes the viewport/message composition. ADAPT behavior; REJECT replacing the existing session runtime. The template path previously recorded in its README returned 404 and must not be treated as verified source.
- Craft Agents: its desktop README names ChatInput, but the guessed `apps/electron/src/renderer/components/chat/ChatInput.tsx` URL returned 404. The exact current implementation path remains unverified. ADAPT the documented session-first layout only provisionally.
- Mission Control: task lifecycle is documented in its README; exact current board component remains unverified. ADAPT lifecycle hierarchy provisionally; REJECT a second orchestrator or task database.

## Populated Direct conversation — 21/11

The web scaffold drove 12 successive turns and two real platform-shell calls in one Session, with deterministic model responses replayed by the test provider. On Windows the standard preset registers PowerShell, not Bash; the test now chooses the platform shell and asserts its exact native newline and corresponding disclosure UI. The complete test passes. This proves a real browser/composer/session/tool execution path with a replayed model, not a live model-provider call.

Six full-page captures are in `direct-populated/` for all three requested sizes and both themes. They show the scaffold's conversation UI; its profile does not mount the AXIOREN orchestration bridge, so the screenshot sidebar is not evidence of the complete AXIOREN navigation. At 1366×768 dark, a long assistant answer dominates the reading area, while a compact session header and pinned composer remain reachable. The generic test transcript uses artificial marker text; it is not runtime product data. Review content density, metadata placement and tool-result disclosure against a live AXIOREN session before changing the product layout.

## Direct ↔ Orchestrate navigation — 21/11

Direct now contributes a compact mode selector to the existing conversation header slot. The Orchestrate control calls the existing layout service; the current Direct state is marked with `aria-current`. Switching back continues to use the existing Orchestrate action. The layout service is a required plugin dependency. A real-profile browser run switched modes with Enter, returned with a click, and verified that an unsent Direct draft survived. It used the existing recorded NIM journal, not a new model call. `after-navigation/` contains full-app Dark/Light screenshots at the three target dimensions; `after-navigation-results.json` records the checks. The command-plane E2E now includes the same draft-preservation interaction and passed 9/9; bridge client-wiring tests passed 5/5 and build:check 2/2.

Visual review at 1366×768 in light and dark: both mode labels are visible and the composer remains accessible; the header control is compact and needs further typography/spacing review alongside the full redesign. The Direct screen remains largely unchanged, and Orchestrate still uses a different header treatment. This interaction is one incremental navigation improvement, not UI acceptance.

## Direct evidence gaps — 21/11

The populated scaffold capture still displays inherited DSH presentation. In source, the running indicator renders `packages/client/ui-chat/src/client/chat/RunningWhaleTail.tsx` and the `chat.deepDiving` copy from `RunningStatus.tsx`; this is an AXIOREN brand seam gap. Any replacement must preserve other product profiles and running-state accessibility. The existing `axioren-direct-mode.e2e.ts` contained a Queue/Steer count asserted to be at least zero, which could not fail. That assertion and its coverage claim were removed. The idle smoke does not verify Queue/Steer: exercise a genuinely running turn in the full AXIOREN profile before claiming that behavior is covered. Existing component tests exercise running/queue behavior but do not replace the requested real-app evidence.

Direct network access to github.com from the development host failed on this date. Research via web browsing remains available; root README descriptions are not a substitute for source-level inspection or nested license checks.

## Running composer controls — 21/11

The 12-turn browser replay now exercises the actual composer during a long streamed turn: an empty draft exposes Stop, typing exposes Queue or Steer, and clearing the draft restores Stop. The test passed with two real shell tool executions and deterministic model replay. It does not submit a queued or steering message, does not exercise the full AXIOREN bridge profile, and is not a new live-provider call; those remain open acceptance items.

## Running status identity — 21/11

The chat flow now exposes `conversation.chat.running.mark`. Configured ProductBrand supplies its own mark; the existing whale remains the fallback for profiles without an occupant. The browser brand plugin installs and disposes the mark with its other identity seats. Chat, running-status and brand component tests passed 197/197; the full build passed 10/10. The 12-turn web replay test passed with the A mark asserted during streaming, two real shell calls, and composer busy-state checks. `running-brand/direct-running.png` and `running-brand/direct-running-dark.png` show the actual web scaffold at 1680×900; both were visually inspected. This profile does not mount the AXIOREN bridge and the model response is replayed. The label still says “Deep diving”; full-product desktop captures, other viewport sizes and comprehensive redesign remain open.

## Long user messages — 21/11

Long user messages now start with a preview and native disclosure; users can open the entire original text and close it again with Enter. Attachments and extra blocks retain their existing handling. Two component suites passed 196 tests and the full build passed 10/10. Browser replay passed all 12 turns, two real shell calls, busy composer checks, and keyboard expand/collapse; the Session event still contains the original full prompt. `long-message-after/` contains six full-page web-scaffold captures for 1366×768, 1600×900 and 1920×1080 in both themes; 1366 Dark and Light were visually reviewed and show the preview with response and composer nearby. `running-brand/direct-running.png` and `direct-running-dark.png` show the same long input before this change, although those captures were taken during streaming at 1680×900, so they are not a matched-size before/after pair. The web scaffold does not mount the AXIOREN bridge; recorded-session snapshot coverage and full desktop visual acceptance remain open.

## Long-message accessibility and recorded-session coverage — 21/11

A browser accessibility probe found that the first native disclosure did not expose a button in this Chromium accessibility tree. It now uses an explicit button with `aria-expanded` and `aria-controls`; the preview can be selected separately. A focused browser test reopens the committed `approval-composer/session.v4.jsonl` and checks collapsed and expanded accessibility snapshots plus Enter activation. Snapshot refresh and replay passed. The continuous 12-turn browser replay also passed, including two real shell calls and keyboard toggle; `long-message-accessible/` has six full-page web-scaffold captures, with 1366 light/dark visually inspected. The full build passed 10/10 and the two component suites passed 196/196.

A separate replay of `approval-composer.e2e.ts` failed: both button and keyboard cases timed out waiting for the approval panel, and the resulting session did not match the recording. The host is Windows and the recorded scenario uses Bash, but that cause is not yet established. Do not claim approval-path coverage from this run; investigate the actual tool result and reproduce appropriately. The full AXIOREN bridge and desktop acceptance remain open.

## Windows approval path — 21/11

The existing Bash approval replay failed because the recorded tool call returned `ToolNotFoundError: unknown tool "bash"`; its subsequent read also failed because the file had not been created. The shipped base profile explicitly disables Bash and enables PowerShell on Windows. The existing replay now reports a turn ending before approval promptly with tool-result evidence. This diagnoses a fixture/platform mismatch; the Bash replay itself still fails on Windows and was not marked passing.

A separate Windows-only replay exercises the actual PowerShell tool with `read-only` access and a request for `workspace-write`: it checks the target does not exist before the approval, clicks Allow once, then checks the real file and the matching successful tool result. The test passed twice, and `build:check` passed after the latest edits. `pwsh-approval/approval-dark.png` and `approval-light.png` show the full 1680×1000 web scaffold while approval is pending; both were inspected. The response is replayed, and this scaffold does not mount the AXIOREN bridge. The layout still exposes technical context injection and “Deep diving”; real desktop and full redesign acceptance remain open.

## Awaiting-user status — 21/11

When the current Session has a pending interaction, the active-turn indicator now says “Waiting for your response” and stops shimmering; once the interaction clears it returns to its ordinary running status. This uses the existing Session status service and declares its lifecycle dependency. Component tests passed 188/188 plus 15 apply-wiring tests; the final build passed 10/10. Windows browser replay exercised the real PowerShell approval, asserted the waiting announcement and its removal after approval, and verified the real write. Matching 1680×1000 web-scaffold screenshots are in `pwsh-approval/` (before) and `pwsh-approval-waiting-final/` (after), both themes visually inspected. The model was replayed and this scaffold does not mount the AXIOREN bridge. Technical context rows remain exposed. A keyless recorded-session snapshot for this status and full desktop acceptance remain open.

## After-redesign capture matrix — 21/11 (UI/UX redesign pass)

`capture-after-redesign.mjs` boots the real desktop-profile harness with the recorded NIM journal (`review12/live-events.jsonl`) mounted through the AXIOREN bridge, then captures every redesigned surface from the live render: 7 Orchestrate tabs × Dark/Light × 1366/1600/1920 (42 shots), collapsed and reopened inspector, the 450 px narrow contract, and Direct at all three sizes in both themes (blank-state composer, the honest empty state of a fresh profile). A second `--empty` run captures the no-journal boot for Orchestrate empty states. Assertions in the same run: inspector collapse/reopen toggles, narrow stacking, composer reachability, zero browser console errors, zero failed HTTP responses. Runs: `after-redesign-2/` (53 PNGs, all PASS) and `after-redesign-empty/`.

Visual review of the first matrix found one real layout bug — the Recent-goals verdict chip wrapped mid-word ("VERI FIED") inside the inspector row; fixed by truncating the title with an ellipsis and keeping the chip nowrap, then re-verified in the second matrix. Review also surfaced the remaining server-side Vietnamese copy in `src/orchestration-views.js`; all ~15 user-visible strings (view `source`/`note` captions, health basis, exchange summaries, relation census note) are now English while the test-pinned phrases `board card = goal` and `Hub subtask` were preserved; the bridge suite re-ran 205/205 after the change.

Replay-suite attribution (no-regression evidence): the subagent-interrupt and turn-tail replay mismatches are pre-existing fixture drift — the `Injected context` grouping key already exists at HEAD and the last committed change to those goldens predates all AXIOREN work; every hunk that differs is Bash-fixture-on-Windows content, while the redesigned copy (`status: Working`) matches on both sides. Component suites 188/188, build 10/10, ladder 9/9, bridge 205/205.
