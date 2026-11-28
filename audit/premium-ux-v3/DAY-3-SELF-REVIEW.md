# AXIOREN PREMIUM UX V3 — DAY 3 SELF-REVIEW

**Date:** 2026-11-28
**Source HEAD:** `aa5066f8`
**Verdict:** DAY 3 accepted for progression to DAY 4; this is not a full-goal PASS and no independent R0 audit has been sent.

## 1. Product review

- Direct Workspace keeps the composer and model picker usable on an empty Session without a sign-in wall. The picker uses the existing registry-backed component rather than a parallel catalog.
- Tool Activity is useful as a developer diagnostic view but was too prominent as a primary tab. It is now an optional view in More conversation views, while Chat remains the default. It still uses the real Tool lifecycle and the shared ToolCallTree rather than a second activity feed.
- Empty Tool Activity reports `0 calls` with actionable guidance. A real Session call expands through Enter and shows the recorded output instead of a synthetic preview.
- Permission uses the existing approval card and real scope/reason text. A general `riskLevel` is not present in `approval/request`, so no invented risk classification was added.
- Streaming follows real provider chunks and reload recovery, not a token timer. History search, ZIP export, clipboard copy and completed-tail branching are real user actions.
- Regenerate/edit/share are not presented as generic message actions because no common real command owns them. No placeholder or no-op action was introduced.

## 2. Findings and corrections

| Finding | Severity | Correction and evidence |
|---|---|---|
| Tool Activity competed with Chat for attention and looked empty with few calls | P2 UX | Moved the optional view to More conversation views; verified More access, empty state and a real expanded result in the assembled app. |
| `t('model.label')` referenced no dictionary key | P2 correctness | Removed the unresolved label while retaining the real model picker wrapper; Direct browser smoke confirms the picker remains available. |
| Initial Tool Activity used the Session-wide Chat source instead of its own target | P1 data integrity | Added `useToolActivity` bound to `tool-activity`; real empty state now shows `0 calls` and real tool data appears only when present. |
| Duplicate Slot ownership and Factory props caused real renderer failures | P1 composition | Shared one `tool.call.tree` Factory and filtered wrapper owner props; nested Tool and Tool Activity regressions now pass. |
| Generic risk and regenerate affordances could have been fabricated | P1 honesty | Kept actual approval reason/scope and existing actions only; no generic risk level or unsupported regenerate was added. |

## 3. Technical and evidence review

- `tool-activity` is a separate Conversation target fed by the existing Tool Definition lifecycle. It is not a scheduler, event store, tool engine or synthetic activity source.
- `useToolActivity` and `conversation.tool.activity.node` preserve target ownership; `tool.call.tree` owns `tool.call.toolview` once for both Chat and Tool Activity.
- Approval evidence is a real Windows PowerShell operation: the file is absent before Allow once and exists only afterward, with Light/Dark screenshots.
- Streaming evidence holds a real replayed text delta, reloads the active stream and then settles it. No paid credentials or live provider was needed.
- History evidence exercises real Session persistence and the real `/api/session.export` route, not the upload preference or a mocked download.

## 4. Verification at this checkpoint

- `pnpm run build` on the final HEAD: **10/10 gates PASS**, 381 client artifacts.
- `pnpm run build:check` after the history-action test changes: **2/2 PASS**.
- Focused Conversation/Tool Activity/Tool renderer regression: **155/155 PASS**.
- Direct browser suite: **5/5 PASS** — composer/model picker, More-menu empty Tool Activity, real tool result, history search/clipboard copy, and streaming reload.
- Approval component suite: **35/35 PASS**; real PowerShell approval E2E: **1/1 PASS**.
- Session Header and `/export` ZIP route: **1/1 PASS**; completed-tail branch: **1/1 PASS**.
- Workspace shortcuts: **3/4 PASS**; the remaining assertion is a path-separator/golden mismatch.

## 5. Known limitations and unverified scope

- `pnpm run test:gui` still reports **47 failing tests** in the existing Settings Account/General and document-preview suites. They are not converted to PASS or silently assigned to this DAY 3 change.
- The older `session-replay-reload` scenario remains unverified because its fixture requires an unavailable `bash` registration and WebKit is not installed. The independent streaming case above is the verified replacement for this scope, not a golden rewrite.
- Older navigation search/copy tests retain separate golden/path assertions; no golden was refreshed merely to make them pass.
- DAY 2 App Shell components exist, but the old WorkspacePanel render integration is not treated as visually verified by this review.
- Regenerate/edit/share remain unsupported as generic message actions. Copy and completed-tail branch are the verified alternatives.
- No current-goal `AXIOREN-UX-V3-INDEPENDENT-AUDIT-R0` has been sent. R0 waits for the full development plan and final evidence review.

## 6. Next decision

Proceed to DAY 4 Work + Board. Start with the existing Goal Composer, projections and command plane; do not create another execution owner or turn Board into a screenshot-only timeline.
