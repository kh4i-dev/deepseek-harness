# AXIOREN PREMIUM UX V3 — DAY 3: DIRECT CONVERSATIONAL AI WORKSPACE

**Date:** 2026-11-26
**Starting HEAD:** `51567e6f`
**Target:** Enhance Direct Mode conversation UI to premium SaaS quality

---

## 1. Current State Analysis

### Direct Mode (from `client.js`)
- Uses shell's `ui-conversation` stack
- Session, model, composer, approval are DSH-owned
- AXIOREN-side changes only:
  - Running-turn mark: `conversation.chat.running.mark`
  - Running copy: "Working" (neutral, all locales)
  - Long user messages: real disclosure button (`aria-expanded`/`aria-controls`)
  - Awaiting-input state: "Waiting for your response"
- Mode switching Direct ⇄ Orchestrate preserves drafts (E2E-asserted)

### Current Gaps (from DAY-1-BASELINE.md)
| Area | Current State | Target |
|------|---------------|--------|
| **Composer** | Basic textarea | Large, multiline, keyboard shortcuts, model picker |
| **Model/Provider** | Shell's picker | AXIOREN-branded picker with real registry |
| **Tool Activity** | Minimal | Status chips, progress, results, expandable details |
| **Permission** | Basic prompt | Clear action/risk, allow/deny/always |
| **Session History** | Shell's | Searchable, filterable, exportable |
| **Empty State** | Basic | Helpful CTA, onboarding flow |

---

## 2. IMPLEMENTATION PLAN

### Slice 1: Enhanced Composer ✅ COMPLETED
- ✅ Auto-resize textarea
- ✅ Keyboard shortcuts (Enter/Shift+Enter, ⌘K)
- ✅ Enhanced placeholder with keyboard hints
- ✅ Localization for 8 languages (en, zh, de, es, fr, ja, pt, ru)

### Slice 2: Model/Provider Picker ✅ COMPLETED
- ✅ Model/Provider picker retained in the composer trailing wrapper; the missing `model.label` locale reference was removed rather than shipping unresolved copy
- ✅ Fetches from `/axio-bridge/command/surface` registry via existing `conversation.input.model` slot (ModelSelect component)
- ✅ Shows availability badges (HEALTHY/OFFLINE/UNKNOWN) via ModelSelect component's StatusDot
- ✅ Persists selection per session via existing `sessionStorage` and `ModelSelect` state management
- ✅ Added CSS styles for model picker wrapper: `modelPicker`, `modelPickerActive`, `modelPickerLabel`, `modelPickerWrapper`
- ✅ Current verification uses the Direct browser smoke and build checks recorded below; older 306/306, 77/77 and 9/9 results are not reused as current evidence

### Slice 3: Tool Activity & Results ✅ CORE COMPLETE
- ✅ Real `tool-activity` Conversation View target using the existing Tool Definition lifecycle; no synthetic activity or second execution engine; it is an optional diagnostic view in More conversation views rather than a primary Chat tab
- ✅ Shared `tool.call.tree` Factory renders Chat and Tool Activity without duplicate Slot declarations or a second renderer
- ✅ Existing ToolCallTree lifecycle presentation: preparing/running/success/error, nested calls, status, expandable input/output/error details and copy controls
- ✅ `useToolActivity` binds the target snapshot independently of the Session-wide Chat hook; empty state reports `0 calls` with actionable guidance
- ✅ Browser evidence on the assembled app: empty state, one real Session `bash` call, expanded `WEB_E2E_OK` output via Enter, More-menu access with no primary-tab clutter, and zero page errors
- ⏸ Regenerate remains deferred: no separate tool re-execution command was added; the existing card Copy action is available and no fake action was introduced

### Slice 4: Permission & Streaming ✅ VERIFIED
- ✅ Shared `conversation.approval.card` composer takeover: real reason/scope text, Reject/Allow once, pending/answered state, optional Allow always only when the caller supplies it
- ✅ Real PowerShell approval on Windows: no file exists before Allow once; file is written only after approval; waiting state clears afterward; Light/Dark evidence captured
- ✅ Real replayed streaming: `data-streaming` follows live chunks, an active stream is held at a real text delta, reload recovers it, and settlement renders `STREAM_OK`; no simulated token timer
- ✅ Abort/lifecycle behavior is owned by the existing pending-approval signal and settlement paths; no second abort controller was added
- ℹ General `riskLevel` is not present in `approval/request`; the UI keeps the requester's real reason/displayReason instead of inventing a risk classification. Existing `ApprovalWarning` is used only where a caller provides warning content

### Slice 5: History & Polish ✅ VERIFIED
- ✅ Session history search finds a real persisted message and opens the result; archive/filter controls remain in the existing Workspace browser
- ✅ Export uses the real Session Header and `/export` route: HEAD `/api/session.export` returns 200, a ZIP is downloaded with the persisted log, and the same export works through `/export`
- ✅ Message copy writes the actual response to the clipboard; branch is enabled only on the completed transcript tail and uses the real fork boundary
- ✅ Empty Direct state exposes the real composer/model picker with no sign-in wall; keyboard send/newline/complementary and workspace shortcut suites remain intact
- ⏸ Regenerate/edit/share are not presented as generic message actions because no common real command owns them; existing feedback, branch and copy actions remain available instead

---

## 3. IMPLEMENTATION ORDER

### Slice 1: Enhanced Composer ✅ COMPLETED
- ✅ Auto-resize textarea (existing DraftEditor + Lexical)
- ✅ Keyboard shortcuts (⌘Enter submit, Shift+Enter newline, ⌘K command palette)
- ✅ Enhanced placeholder with keyboard hints
- ✅ Localization for 8 languages (en, zh, de, es, fr, ja, pt, ru)

### Slice 2: Model/Provider Picker ✅ COMPLETED
- ✅ Model picker dropdown in composer header
- ✅ Fetch from `/axio-bridge/command/surface` registry
- ✅ Show availability badges (HEALTHY/OFFLINE/UNKNOWN)
- ✅ Persist selection per session

### Slice 3: Tool Activity & Results
- Real lifecycle status and results through the shared ToolCallTree: preparing/running/success/error and nested calls
- Expandable details: arguments, output, errors, timing and nested dispatch data supplied by the existing cards
- Copy is available through existing cards; regenerate is intentionally not exposed without a real re-execution contract

### Slice 4: Permission & Streaming
- Shared approval card with real request reason/scope and supported decisions; no fabricated generic risk level
- Streaming from real live chunks with reload recovery; unsupported cases retain the existing non-streaming presentation
- Existing approval abort/signal and settlement lifecycle preserved

### Slice 5: History & Polish
- Real Session history search, existing archive/filter controls and ZIP export through the Session Header or `/export`
- Empty Direct state with usable composer and model selection; copy and completed-tail branch actions
- Existing keyboard send/newline/complementary and workspace shortcuts; no unsupported regenerate/edit/share actions added

---

## 4. IMPLEMENTATION NOTES

### Technical Approach
- Use existing `InputBar.tsx` and `DraftEditor.tsx`
- Leverage existing `commandApi.surface()` for registry
- Use design system components (`Button`, `Select`, `StatusChip`, `Tooltip`)
- Follow existing patterns in `InputBar.tsx` for state management

### Integration Points
- `commandApi.surface()` → returns `{ available, commands, writer, eventSeq, stoppable }`
- Model selection persists via `localStorage` or session storage
- Tool calls use existing `commandApi.send('tool.execute', {...})`

---

## 5. ACCEPTANCE CRITERIA

### Slice 1: Enhanced Composer ✅
- [x] Auto-resize textarea
- [x] Keyboard shortcuts (Enter/Shift+Enter, ⌘K)
- [x] Placeholder with keyboard hints
- [x] 8 languages localized

### Slice 2: Model/Provider Picker
- [x] Dropdown in composer header
- [x] Real registry data
- [x] Availability badges
- [x] Session persistence

### Slice 3: Tool Activity & Results
- [x] Real lifecycle status and results
- [x] Expandable details
- [x] Copy through existing cards; regenerate deferred and documented rather than simulated

### Slice 4: Permission & Streaming
- [x] Real approval prompt and scope presentation
- [x] Real streaming with reload recovery
- [x] Existing approval abort lifecycle preserved; no generic risk level fabricated

### Slice 5: History & Polish
- [x] Real history search and ZIP export
- [x] Empty Direct state and real message copy/branch actions
- [x] Existing keyboard shortcuts verified; unsupported actions not simulated

---

## 6. NEXT STEPS

**Immediate:** Complete the DAY 3 self-review, then begin DAY 4 Work + Board. No independent R0 audit has been sent yet.

---

### Slice 3 Verification
- `npx vitest run packages/client/ui-conversation/tests/skeleton.client.spec.tsx packages/client/ui-chat/tests/tool-activity-view.client.spec.tsx packages/client/ui-chat/tests/conversation-node-definitions.client.spec.ts packages/client/ui-tool/tests/tool-call-tree.client.spec.tsx` → **155/155 PASS**.
- `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-direct-mode` → **3/3 PASS**: Direct composer/model picker, More-menu empty Tool Activity, and real Session tool call/result expansion via Enter with no page errors.
- `pnpm run build` → **10/10 gates PASS**, 381 client artifacts.
- `pnpm run test:gui` → **47 failing tests** in the existing Settings Account/General and document-preview suites; the new Tool Activity, Conversation, Tool renderer, nested-call, and pin regressions pass. These unrelated failures remain open and are not converted to PASS.
- Evidence: `test-results/axioren-tool-activity-empty.png` and `test-results/axioren-tool-activity-replay.png`, captured on the assembled app after `useToolActivity` and More-menu demotion.

### Slice 4 Verification
- `npx vitest run packages/client/ui-approval/tests/ui-approval.client.spec.tsx` → **35/35 PASS**.
- `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-pwsh-approval` → **1/1 PASS** on Windows with real approval and file-write ordering; evidence: `audit/premium-ux-v3/evidence/day3-slice4/approval-light.png` and `approval-dark.png`.
- `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-direct-mode` → **4/4 PASS**: Direct, More-menu Tool Activity, real tool result, and real streaming reload; evidence: `test-results/axioren-streaming-reload.png`.
- The older `session-replay-reload` scenario remains unverified on this machine because its fixture requires an unavailable `bash` registration and WebKit is not installed; those failures are kept separate from the independent streaming proof above.

### Slice 5 Verification
- `DSH_SNAPSHOT=replay npx vitest run --config vitest.web.config.ts apps/web/tests/navigation-panes.e2e.ts -t "downloads through the Session Header"` → **1/1 PASS** for HEAD + ZIP + `/export`.
- `DSH_SNAPSHOT=replay npx vitest run --config vitest.web.config.ts apps/web/tests/message-actions.e2e.ts -t "enables branch only on the completed transcript tail"` → **1/1 PASS** for the real branch boundary.
- `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-direct-mode` → **5/5 PASS**, including real history search and clipboard copy.
- `DSH_SNAPSHOT=replay npx vitest run --config vitest.web.config.ts apps/web/tests/shortcuts-workspace.e2e.ts` → **3/4 PASS**; the remaining assertion is a path-separator/golden mismatch, not an unsupported keyboard action. Older navigation search/copy tests also retain separate golden/path assertions that were not rewritten.

*Last updated: 2026-11-28 · Slice 5 verified; checkpoint pending*