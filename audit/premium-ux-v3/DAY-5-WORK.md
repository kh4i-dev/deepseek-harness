# AXIOREN PREMIUM UX V3 — DAY 5: GRAPH V3

**Date:** 2026-12-01 (Asia/Saigon)
**Starting HEAD:** `1990741e`
**Branch:** `rust-sidecar-poc`
**Target:** Minimap and keyboard navigation over the existing Graph V2/GraphView projections; no second execution owner or synthetic events.

---

## 1. Implemented

- **Workspace mount repaired:** moved `handleCommandSelect` after the `runCommand` initialization. The previous temporal-dead-zone access threw `ReferenceError: Cannot access 'runCommand' before initialization` whenever WorkspacePanel mounted.
- **Minimap toggle:** the existing filter row now exposes an accessible `Show minimap` checkbox. Empty graphs do not show minimap controls.
- **Canonical minimap:** renders only `graphV2.nodes` and `graphV2.edges` supplied by the server. Stage positions are derived locally from the canonical `kind` values; the projection itself is not mutated and no execution facts are inferred.
- **Dependency and recovery edges:** every edge present in the canonical Graph V2 model is drawn, including dependency/recovery edges when those events exist. Missing endpoints are not invented.
- **Keyboard access:** minimap executor nodes support Enter/Space to open the same inspector as the overview chips. Arrow keys move focus among executable minimap nodes.
- **Selection state:** the selected minimap node and the node belonging to the open task are visibly marked and exposed with `data-selected`.
- **Legacy canvas preserved:** pan, zoom, fit, reset, and keyboard inspector behavior remain covered.
- **Readiness assertions:** browser checks wait for both reviewer and artifact nodes before measuring the final two-column canvas, avoiding an intermediate one-column frame.
- **Missing stylesheet utility restored:** `generateAllCSS()` supplies the documented component classes needed by the already-committed component drift test.

## 2. Files Changed

- `extensions/jev-hub-bridge/lib/client.js`
- `extensions/jev-hub-bridge/test/client-wiring.test.js`
- `extensions/jev-hub-bridge/src/design-system.css.js` (restored missing documented utility)
- `apps/web/tests/axioren-command-plane.e2e.ts`
- `audit/gate35-closeout/diag-graph.mjs` (diagnostic evidence only)

## 3. Verification Evidence

| Check | Observed result |
|---|---|
| Live mount diagnostic | `workspaceMounted: 1`; tabs Work, Board, Graph, Review, Agents, Replay, Apps; inspector present; main width 873.6px |
| Root-cause browser error before fix | `ReferenceError: Cannot access 'runCommand' before initialization` |
| Focused client tests | 24/24 PASS before final TDZ regression addition; 44/44 PASS including design-system tests |
| Complete bridge unit suite | **287/287 PASS** |
| Graph-only browser E2E | **1/1 PASS** — canonical minimap nodes and edges, keyboard navigation, canvas behavior |
| Complete command-plane E2E | **10 passed / 3 skipped / 0 failed** |
| Full build | **10/10 gates PASS**, 381 client artifacts |
| Graph projection diagnostic | 5 real nodes: goal, planner, worker, reviewer, artifact; reviewer/artifact share row 3 at columns 0/1; canvas 480×416 at 100% zoom |

The three command-plane skips remain the NIM-key-gated Graph V2 overview, observability RPC, and unavailable Lealia-HUB goal test. They were not converted into passes.

## 4. Remaining Scope

- **Scenario C (multi-goal dependency presentation):** not newly implemented or claimed. Existing Scenario B multi-task dependency tests remain green, and the minimap displays dependency edges present in the canonical model, but this checkpoint does not add a new multi-goal execution contract.
- **Live status updates:** verified through the existing projection-backed graph and terminal goal flows; no second event stream was added.
- **Visual minimap evidence:** reviewed real Light and Dark screenshots showing the minimap and selected executor: `audit/gate35-closeout/screenshots/graph-v3-minimap-light.png` and `graph-v3-minimap-dark.png`.
- **Other suites:** no claim is made about unrelated pre-existing `test:gui` Settings/DocumentPreview failures.

## 5. Next Step

Run the direct-mode regression and write the DAY 5 self-review, then continue DAY 6 without changing the canonical journal, command plane, or execution ownership.
