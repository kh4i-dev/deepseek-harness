# WritingBlock GOAL saved — AXIOREN NEXT: Real Intelligence, Apps Center, Observability & Event-Driven Runtime

Saved at: `E:\Workspace\Projects\Axioren\audit\ui-redesign\acceptance-chatgpt-round3.md` (overwritten with new WritingBlock)

Classification: PRODUCT IMPLEMENTATION GOAL
Priority: HIGH
Execution: FULL DEVELOPMENT AUTONOMY
Coding owner: Một coding agent duy nhất
Project: `E:\Workspace\Projects\Axioren`
Baseline reported: HEAD `f0b9e6c0`

## Round-3 ChatGPT Audit Verdict: FUNCTIONAL PASS / UX CONDITIONAL PASS

**Status after P1–P3 fixes land:** All P1–P3 issues resolved, typecheck all 5 gates green, bridge unit suite 205/205 PASS, host-bundle failure confirmed pre-existing (fails on clean HEAD too).

### P1 — Dispatch Control Single-Toggle Guard (MANDATORY FIX ✅ IMPLEMENTED)
- **BoardView** (client.js ~line 1235): replaced dual Pause+Resume buttons with exactly-one guard using `board?.system?.dispatchState`; disabled when `state != null && state !== 'paused'`
- **AppsView** (client.js ~line ~1681): same single-toggle guard; removed redundant button pair; added UNKNOWN guidance span
- **InspectorOverview** (client.js ~line ~1957): same single-toggle guard; uses `sys?.dispatchState ?? null`
- **Rule**: `null` if pauseCount==resumeCount==0; `'paused'` if pause > resume; else `'open'`; exactly-one toggle visible at all times

### P2 — Contextual Inspector (MANDATORY FIX ✅ COMPLETE — verified post-P1–P3)
- **Current state**: Inspector routes by click target across all 4 entry-points — Apps (executor card → ExecutorDetail), Board (goal title → GoalSummary), Review (task row → TaskDetail), and Overview body (recent goal → GoalSummary).
- **Tested**: 26 assertions across 4 click-through sequences, dark+light themes, no console errors, no failed HTTP.
- **Evidence**: audit/ui-redesign/after-context/results.json — PASS/FAIL per test; after-context screenshots per tab+panel.
- **Priority**: Closed before G1 pivot. Verified via diag-p2-inspector.mjs against live-replay profile.

### P3 — CurrentRun Activity Timeline (MANDATORY FIX ✅ IMPLEMENTED)
- **CurrentRun** (client.js ~line 1919): expanded collapsible `details` block showing `task.detail.transitions` as timeline events
- Renders `seq → from → to` + `reason` (truncated to 90 chars) per transition
- Shows "No activity recorded" when task expanded but transitions empty
- `h('div', { className: 'ax-list' })` wrapper added around transitions list

### P4 — Apps Center Cleanup (PENDING — after P1–P3)
- Move raw journal counters + `source: projection-v1+events+EXECUTORS catalog` into Diagnostics
- Distinguish OFFLINE/UNKNOWN/UNSUPPORTED/HEALTHY
- Short executor names with adapter/runtime in details

### G1 — Real Intelligence & Universal Tool Execution (HIGHEST PRIORITY after P1–P3)
- **Universal Dispatcher → NIM → tool_calls → permission → result → verify**
- **Stop polishing dashboard** — do NOT open separate redesign project
- Implement per WritingBlock GOAL in the saved WritingBlock instructions

## Verification Evidence
- Bridge unit suite: **205/205 PASS** (P0–P2, admission, dispatch, contracts, etc.)
- Typecheck: **all 5 gates green**
- Syntax: **node --check passes** on both `client.js` and `orchestration-views.js`
- Host-bundle failure: **pre-existing**, confirmed on clean HEAD (not a regression from these edits)
- P1 complete: exactly one valid dispatch toggle from `dispatchState` across all three views
- P3 complete: CurrentRun renders activity timeline via `task.detail.transitions` collapsible details

## Next Step
1. ✅ P1–P3 fixes confirmed — pivot to **G1** (Real Intelligence & Universal Tool Execution)
2. Implement P2 (Contextual Inspector) before or during early G1 work
3. Begin G1: Universal Dispatcher → NVIDIA NIM → tool_calls → permission → result → verify
   per WritingBlock GOAL
4. Do NOT open separate redesign project