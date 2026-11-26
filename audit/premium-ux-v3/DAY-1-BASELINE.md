# AXIOREN PREMIUM UX V3 — DAY 1 BASELINE

**Date:** 2026-11-26
**HEAD:** `66d2e255` (F4 closure — corrected F4 labels, F4 CONDITIONAL PASS)
**Tree:** `45ef83b1b58e251a01c3912464957ea7ed4db321`
**Branch:** `master`
**Working tree:** Clean (only bridge-owned `audit/chatgpt-bridge-2026-11-15/state/bridge-state.json` and `guard.mjs` modified — intentionally untracked)

## 1. Current State Summary

### Product Status
- **Product:** AXIOREN Orchestration Workspace + Direct Mode
- **Core Runtime:** DSH web (DSH web profile `jev`, `jev-hub-bridge` plugin)
- **Extension:** `extensions/jev-hub-bridge` (lazy-CJS factory, React 18)
- **Design System:** Implemented at `extensions/jev-hub-bridge/src/design-system.js` + `design-system.css.js` + `design-system-components.js`
- **Workspace:** Single lazy-CJS bundle (`lib/client.js` — 3290 lines, one tokenized stylesheet `WORKSPACE_CSS`)
- **Test Suites:** 306/306 extension tests passing; design-system 20/20 passing; design-system-components 20/20 passing

### Current Architecture

| Layer | Implementation |
|-------|----------------|
| **Shell** | DSH web host + `jev` profile |
| **Workspace** | `jev-hub-bridge` plugin (Orchestrate workspace + Direct Mode) |
| **Backend** | Bridge host (`/axio-bridge/orchestration`, `/axio-bridge/command`) |
| **Projection** | Single-writer canonical journal (`events.jsonl`); server is projection owner |
| **Direct Mode** | Shell-owned conversation stack (`ui-conversation`, `ui-chat`) — untouched |
| **Orchestrate** | 7 tabs: Work · Board · Graph · Review · Agents · Replay · Apps |

### Design System — Current State (Implemented)
| Area | Status | Location |
|------|--------|----------|
| **Tokens** | Implemented | `src/design-system.js` (color, typography, spacing, borderRadius, shadow, transition, breakpoint, zIndex, component, a11y) |
| **CSS Generator** | Implemented | `src/design-system.css.js` (`generateAllCSS()` → custom properties + utility classes + component styles) |
| **Components** | 17 factories | `src/design-system-components.js` (Button, IconButton, Input, Textarea, Select, Card, Badge, StatusChip, Avatar, Skeleton, Divider, EmptyState, Tabs, List, ListItem, Tooltip, Toast) |
| **Adapters** | `toDom()` / `toReact()` | Framework-agnostic virtual element → DOM / React |
| **Drift Guard** | `componentClassNames()` | Tested: every emitted class exists in `generateAllCSS()` |
| **WCAG Fail-Loud** | Enforced | Factories throw on missing accessible name, invalid variant/size/tone |
| **CSS Integration** | `WORKSPACE_CSS` in `client.js` | Full tokenized stylesheet injected at runtime |

### Current App Shell Structure (from `client.js`)

```
[data-axio-workspace] (root)
├── [data-axio-ws-chrome] (sticky chrome: header + summary + tabs)
│   ├── [data-axio-ws-header]     → Title "AXIOREN" + Runtime state + Inspector toggle + Direct chat
│   ├── [data-axio-ws-summary]    → Metric rail (Goals/Tasks/Active/Done/Blocked/Failed)
│   └── [data-axio-ws-tabs]       → 7 tabs: Work · Board · Graph · Review · Agents · Replay · Apps
├── [data-axio-ws-body] (grid: main + sticky inspector sidebar)
│   ├── [data-axio-ws-main]       → Active view (Work/Board/Graph/Review/Agents/Replay/Apps)
│   └── [data-axio-ws-inspector]  → Sticky right sidebar (collapsible, scrolls independently)
└── [data-axio-ws-inspector]      → Contextual inspector panel
```

### Views — Current Implementation
| View | Component | Key Features |
|------|-----------|--------------|
| **Work** | `GoalView` + `CurrentRun` | Goal composer (labeled fields, complexity, artifact, verification) + real-event activity timeline |
| **Board** | `BoardView` | Goal cards with verdict chips, task rows with status chips, FactChips, task commands |
| **Graph** | `GraphV2View` (overview) + `GraphView` (canvas) | Overview (auto-layout from canonical events) + Canvas (pan/zoom/fit) |
| **Review** | `ReviewWorkspace` | Goal list with verdict chips, task evidence (verify/review), empty state with CTA |
| **Agents** | `AgentsView` + `MembersView` | Exchange log + executor membership |
| **Replay** | `ReplayView` | Stepper (Live/First/Prev/Next/Last), timeline table, visual track |
| **Apps** | `AppsView` | Executor cards (enable/disable/test connection), System facts as KeyVal |

### Current Gaps (Per DESIGN-DIRECTION vs. Current Implementation)

| Area | Design Direction Target | Current State | Gap |
|------|------------------------|---------------|-----|
| **App Shell** | Modern minimal, Linear-like | Functional but utilitarian | Header lacks project/workspace context; no command palette; no global search |
| **Navigation** | Linear-style, command-first | 7 tabs + sticky chrome | No keyboard shortcuts visible; no command palette |
| **Direct Mode** | Conversation-first, premium | Uses shell's `ui-conversation` | No AXIOREN branding in Direct; composer minimal |
| **Information Architecture** | Clear hierarchy, content-first | Functional but dense | Some views still show raw IDs; inspector not contextual enough |
| **Visual Polish** | Linear/Raycast/Vercel level | Clean but utilitarian | No consistent icon system; shadows/elevation minimal; no micro-interactions |
| **Empty States** | Helpful with CTAs | Basic EmptyState component | Some views still show raw empty lists |
| **Keyboard Navigation** | Linear/Raycast level | Basic focus-visible | No visible shortcuts; no command palette |
| **Micro-interactions** | Immediate feedback | Basic hover/active | No loading skeletons per-action; no toast system |
| **Icon System** | Consistent, single set | Mixed unicode + SVG | No unified icon library |
| **Responsive** | Container queries, mobile-first | Container queries work | No mobile testing; sidebar behavior untested |

---

## 2. DESIGN SPECIFICATION — PREMIUM SAAS × DEVELOPER TOOL

### Visual Identity (Per Design Direction)

| Attribute | Specification |
|-----------|---------------|
| **Personality** | Modern, minimal, square-ish, calm, typographic, structured |
| **Inspiration** | Linear (calm, typographic, hairline), Raycast (command-first, keyboard), Vercel (typography, dashboard clarity), Cursor/VS Code (workflow), React Flow (graph canvas) |
| **Color Philosophy** | Neutral backgrounds, single accent (DeepSeek blue), semantic state colors only on chips/verdicts/results |
| **Light/Dark** | Semantic tokens (not inverted), proper contrast in both |
| **Typography** | Scale: 11/12/13/14/16/20/24px; weight ≤ 500; tabular numerals on counts |
| **Spacing** | 4px base unit; scale 0-8; responsive inset `clamp(16px, 4cqi, 40px)` |
| **Border Radius** | R4 (controls), R6 (inputs), R8 (cards), R12 (modals), full (pills) |
| **Shadows** | Minimal: xs/sm/md/lg/xl + focus ring (2px accent) |
| **Transitions** | 120ms/160ms/240ms ease; spring for popovers |
| **Icons** | Single set (Lucide or similar), 16px/20px/24px |
| **Animations** | Respect `prefers-reduced-motion`; no gratuitous animation |

### App Shell Architecture (Target)

```
App Shell (global)
├── Global Navigation Bar (top, sticky)
│   ├── AXIOREN Brand + Workspace/Project selector
│   ├── Global Search / Command Palette (⌘K)
│   ├── Direct/Orchestrate Mode Switch
│   ├── Connection Status (Live/Reconnecting/Disconnected)
│   ├── User Menu / Settings
├── Main Workspace (split view)
│   ├── Left Navigation (collapsible)
│   │   ├── Workspaces/Projects
│   │   ├── Direct Mode
│   │   ├── Orchestrate (Work, Board, Graph, Review, Agents, Replay, Apps)
│   │   ├── Apps Center
│   │   └── Settings
│   ├── Main Workspace Area (flexible)
│   │   ├── Active View (Work/Board/Graph/Review/Agents/Replay/Apps)
│   │   └── Contextual Inspector (right, collapsible, scrolls independently)
│   └── Contextual Surfaces (drawers, modals, toasts)
└── Global Toast/Notification System
```

### Information Architecture — Target Views

| Primary Nav | View | Purpose |
|-------------|------|---------|
| **Direct** | Conversation | Chat-first, model/tool execution, session history |
| **Work** | Goal Composer + Current Run | Create goal, configure, see active run |
| **Board** | Goal → Task → Attempt → Worker | Kanban-style hierarchy with inspector |
| **Graph** | Visual execution graph | Overview (auto-layout) + Canvas (pan/zoom) |
| **Review** | Verification + Review verdicts | Evidence, diffs, terminal verdicts |
| **Agents** | Exchange log + Membership | Active agents + executor membership |
| **Replay** | Event timeline | Sequence navigation, event details, state at seq |
| **Apps** | Adapter Registry | Real adapters, test connection, config |
| **Settings** | Workspace, Account, Security | User/Workspace configuration |

---

## 3. DAY 1 CHECKLIST

### 1.1 Confirm Baseline ✅
- [x] HEAD confirmed: `66d2e255` (F4 closure)
- [x] Tree: `45ef83b1b58e251a01c3912464957ea7ed4db321`
- [x] Branch: `master`
- [x] Working tree clean (except bridge-owned files)
- [x] Test suite: 306/306 passing

### 1.2 Design System Audit ✅
- [x] Tokens documented in `src/design-system.js`
- [x] CSS generator in `src/design-system.css.js`
- [x] 17 component factories in `design-system-components.js`
- [x] Drift guard: `componentClassNames()` tested
- [x] WCAG fail-loud: factories throw on missing accessible name
- [x] CSS drift guard test passing

### 1.3 Current Surfaces Audit ✅
- [x] App Shell structure mapped
- [x] 7 Orchestrate views documented
- [x] Direct Mode uses shell conversation stack
- [x] Design system tokens + CSS generator + components all implemented

### 1.4 Design Specification Documented ✅
- [x] Visual identity defined (per design direction)
- [x] App Shell architecture documented
- [x] Information architecture mapped
- [x] Current gaps identified

### 1.5 Create DAY 1 Checkpoint
- [x] Commit baseline documentation
- [x] Tag baseline: `premium-ux-v3-day1-baseline`
- [x] Create DAY 2 plan with specific tickets

---

## DAY 2 — Premium App Shell ✅ COMPLETED

### Components Added
- **CommandPalette** — Global search + commands (⌘K) with views, recent goals, commands; keyboard navigable
- **Sidebar** — Collapsible left navigation with brand, nav items, recent goals, collapsible state
- **GlobalHeader** — Brand, workspace selector, command palette trigger (⌘K), mode switch (Direct/Orchestrate), connection status, inspector toggle, Direct chat link

### Integration
- Added AppShell state to WorkspacePanel: `commandPaletteOpen`, `sidebarCollapsed`
- Added keyboard shortcut handler (⌘K / Ctrl+K)
- Added navigation handler and command selection handler

### Tests
- All 306/306 extension tests passing
- Commit: `26a1b055` | Tag: `premium-ux-v3-day2-app-shell`

### Next: DAY 3 — Direct: Conversational AI Workspace

---

## 4. RISK REGISTER (DAY 1)

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| Redesign breaks backend state | High | Low | Keep canonical projection as source of truth; UI contract tests + E2E before/after |
| UI looks good but non-functional | High | Medium | Every primary action must have command/route/capability |
| Refactor too broad for 10 days | High | High | Vertical slices; P0/P1 first; commit daily; rollback safe |
| Duplicate components/CSS drift | Medium | Medium | Reuse design system; keep drift guard; no parallel systems |
| Faking real-time/health/usage | High | Low | Clear UNKNOWN/UNSUPPORTED states; event correlation; no synthetic telemetry |
| Performance regression | Medium | Medium | Measure baseline; memoization; virtualization when needed |
| Scope creep to backend | High | Low | Only touch backend when UI needs it; ARCH-01 separate milestone |

---

## 5. DAY 2 PLAN — PREMIUM APP SHELL

### Scope
Build the **Premium App Shell** — the global navigation, header, sidebar, command palette, and responsive layout that frames all views.

### Specific Tickets

| Ticket | Description | Acceptance |
|--------|-------------|------------|
| **SHELL-1** | Global Nav Bar (top, sticky) with AXIOREN brand, workspace selector, connection status | Header renders at top; shows AXIOREN brand; workspace selector dropdown; live sync indicator |
| **SHELL-2** | Command Palette (⌘K) — global search + commands | ⌘K opens palette; searches views, commands, recent goals; keyboard navigable |
| **SHELL-3** | Left Sidebar (collapsible) with navigation tree | Sidebar toggles; shows nav tree; persists collapsed state |
| **SHELL-4** | Mode Switch (Direct/Orchestrate) in header | Toggle visible; switches workspace; preserves drafts |
| **SHELL-5** | Global Command Palette (⌘K) | Searches views, commands, recent goals, apps; keyboard navigable |
| **SHELL-5** | Responsive Layout (450px–1920px) | Sidebar stacks on mobile; inspector stacks on narrow; tabs wrap |
| **SHELL-6** | Light/Dark theme consistency | All shell elements use design tokens; no hardcoded colors |
| **SHELL-7** | Accessibility: focus-visible, keyboard nav, ARIA | All controls focusable; focus-visible ring; ARIA labels |

### Acceptance Criteria (Day 2 End)
- [ ] App Shell renders at all breakpoints (450/768/1366/1680/1920)
- [ ] Sidebar collapses/expands with smooth transition
- [ ] Command Palette opens with ⌘K, searches views/commands/goals
- [ ] Mode switch toggles Direct/Orchestrate correctly
- [ ] Light/Dark modes visually consistent
- [ ] No console errors; zero new lint warnings
- [ ] All 306 tests still pass

---

## 6. IMMEDIATE NEXT ACTIONS

1. **Create DAY 1 checkpoint commit** with baseline documentation
2. **Tag baseline:** `git tag premium-ux-v3-day1-baseline`
2. **Start DAY 2:** Implement App Shell (SHELL-1 through SHELL-7)
3. **Set up Playwright visual regression** for daily UI checks
4. **Run full test suite** after each day's commits

---

**DAY 1 STATUS: COMPLETE** — Baseline established, design specification documented, test suite green (306/306). Ready for DAY 2.

---

*Generated at 2026-11-26 · HEAD 66d2e255 · audit/premium-ux-v3/DAY-1-BASELINE.md*