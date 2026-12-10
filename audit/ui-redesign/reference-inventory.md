# AXIOREN reference inventory — ADOPT / ADAPT / REJECT (verified 2026-11-21)

Research method: raw.githubusercontent.com + GitHub contents API fetches; default branch `main` confirmed per repo. Root licenses fetched directly. `web_search` unavailable (402); one transient network drop retried. Honest gaps are marked UNVERIFIED per row.

## License verification (fetched, not assumed)

| Repo | License | Evidence |
| --- | --- | --- |
| OpenChamber | MIT © 2025 Bohdan Triapitsyn | raw `LICENSE` fetched |
| Craft Agents | Apache-2.0 © 2026 Craft Docs Ltd **+ NOTICE disclosing Claude Agent SDK under Anthropic Commercial ToS** | raw `LICENSE` + `NOTICE` fetched |
| Mission Control | MIT © 2026 Builderz Labs | raw `LICENSE` fetched |
| assistant-ui | MIT © 2026 AgentbaseAI Inc. — **no per-package LICENSE files exist on main** (4 probed, all 404) | raw `LICENSE` fetched; nested 404s recorded |
| shadcn/ui | MIT © 2023 shadcn — file is **`LICENSE.md`** (root `LICENSE` is 404) | raw `LICENSE.md` fetched |

## ADOPT / ADAPT / REJECT per repo (component → real source path → AXIOREN use)

### OpenChamber (MIT) — chat workbench
- **ADOPT** `packages/ui/src/components/chat/ChatInput.tsx` + `composer/{state,submit}` structure + `ComposerStatusStrip.tsx` — composer run-state/stop UX maps to our composer busy states; MIT permits copy-adaptation.
- **ADOPT** `ChatEmptyState.tsx` (1.4 KB) as empty-state reference for Direct blank hero.
- **ADAPT** `ChatMessage.tsx` (36 KB, couples to OpenCode event shapes — pattern only) ; `TimelineDialog.tsx`, `AutoReviewStrip.tsx`, `BackgroundShellsStrip.tsx` as replay/review/parallel-agent presentation patterns; per-folder `DOCUMENTATION.md` convention.
- **REJECT** OpenCode session/runtime handling; as a token source (none verified).

### Craft Agents (Apache-2.0 + NOTICE) — turn-card model
- **ADAPT** `packages/ui/src/components/chat/TurnCard.tsx` (71 KB) + `turn-utils.ts` — turn container collapsing tool calls; **AcceptPlanDropdown.tsx / CompactAcceptPlanDrawer.tsx** as plan-approval interaction; `InlineExecution.tsx`, `SessionViewer.tsx`, `EmptyStateHint.tsx` patterns. Re-implement with DSH primitives; never copy wholesale.
- **REJECT** wholesale code adoption: NOTICE discloses Anthropic Commercial ToS via Claude SDK — treat all Craft code as pattern-only. The documented `apps/electron/src/renderer/components/chat/Chat.tsx` does **not exist** (404-class; dir holds only `AuthRequestCard.tsx`, `EmptyStateHint.tsx`).

### Mission Control (MIT) — orchestration dashboard
- **ADOPT** `src/components/panels/log-viewer-panel.tsx`, `exec-approval-panel.tsx`, `audit-trail-panel.tsx`, `activity-feed-panel.tsx` (15–25 KB each) — direct maps for AXIOREN logs / approvals / review evidence feeds; MIT copy-adaptable.
- **ADAPT** `task-board-panel.tsx` (114 KB) and `agent-detail-tabs.tsx` (123 KB) — god-files; extract board column/state model and inspector-tab structure only. `orchestration-bar.tsx` (24 KB), `empty-state-launchpad.tsx`, `theme-selector.tsx`/`theme-background.tsx` pattern.
- **REJECT** copying `message-bubble.tsx`/`conversation-list.tsx` (consumer-messaging idiom, not a workbench transcript); a second orchestrator/task database.

### assistant-ui (MIT) — headless thread primitives
- **ADOPT (strongest)** `packages/react/src/primitives/thread/` (`ThreadRoot/ThreadViewport/ThreadEmpty/ThreadMessages/ThreadSuggestions/ThreadLoadEarlier/ThreadScrollToBottom`, `useThreadViewportAutoScroll`), `composer/`, `messagePart/`, `queueItem.ts` (queue state as a primitive), `branchPicker.ts` (replay branching). Map to AXIOREN session state via our own adapter; **no second session runtime**.
- **ADAPT** the primitive/context layering for inspector/board state design.
- **REJECT** as a token/typography source (deliberately unstyled); replacing DSH session runtime.
- Note: `templates/minimal/.../thread.tsx` path from the old README is dead (404); the real primitives are per-part files as listed.

### shadcn/ui (MIT, `LICENSE.md`) — shell + dashboard blocks
- **ADOPT** `apps/v4/registry/new-york-v4/blocks/dashboard-01/components/` — `app-sidebar.tsx` (3.6 KB, inset variant), `site-header.tsx`, `section-cards.tsx`, `nav-main.tsx` — as layout references for the Orchestrate shell skeleton and sidebar-inset pattern; new-york-v4 CSS-variable token naming as design-system vocabulary.
- **ADAPT** `data-table.tsx` for tabular run views; `sidebar-01..16` responsive collapse patterns.
- **REJECT** for chat (no thread blocks exist in the catalog — verified listing); template demo data.

## Decision summary

| AXIOREN need | Primary ADOPT | Secondary ADAPT | REJECT |
| --- | --- | --- | --- |
| Direct chat | assistant-ui primitives; OpenChamber ChatInput/composer + ChatEmptyState (MIT) | Craft TurnCard/AcceptPlan patterns (pattern-only, NOTICE); MC empty-state-launchpad | shadcn (no chat blocks); second session runtime |
| Orchestrate dashboard | MC log-viewer/exec-approval/audit-trail/activity-feed panels (MIT); shadcn dashboard-01 shell | MC task-board/agent-detail (extract only); OpenChamber Timeline/AutoReview; Craft InlineExecution | second orchestrator; consumer-chat idioms |
| Design system | shadcn new-york-v4 token naming + block layouts (MIT) | MC theme switching pattern; Craft styles/motion organization | assistant-ui/OpenChamber as token sources |

## Applied in this workstream

- Adoption is **pattern/structure-level**: DSH already owns a primitive catalog (`ui-primitives`), CSS-Module token system, and locale-owned i18n; external code is not copied into the repo. Where a reference informs layout (inspector collapse, stat strip, quiet tabs, feedback strip), the implementation uses DSH primitives and `--dsw-*` aliases only.
- Craft Agents code is never copied (NOTICE constraint). assistant-ui is referenced for interaction contracts (queue/stop/branch) already covered by DSH's composer states.
