---
kind: upgrade-guide
description: "AXIOREN orchestrator v1.0.0-rc1 adds a fail-loud dispatcher prompt token budget (AXIO_PROMPT_TOKEN_BUDGET), per-run eval events, optional architect/editor planning, durable verify claims with per-step checkpoints, and a headless chaos gate; a run whose composed system prompt exceeds the budget now stops before the first model call instead of proceeding."
---
# AXIOREN orchestrator hardening in v1.0.0-rc1

English | [中文](guide.zh.md)

## Change

The orchestrator bridge (`extensions/jev-hub-bridge`) gains the following externally visible behavior; the persisted journal format gains new event types but no existing event type changes meaning.

- Dispatcher prompts are composed from ordered sections and measured against `AXIO_PROMPT_TOKEN_BUDGET` (estimated tokens, default 32768). A run whose joined system prompt exceeds the budget stops before the first model call with `stoppedBy: 'prompt-budget'` and the task becomes `blocked`; previously such a run proceeded.
- Each goal verdict transition emits one aggregate `axio.run.eval` journal event (task counts by status, repairs, attempts, dispatches, gates, tokens) folded into the `goal.eval` projection.
- `spec.dispatcher.architect: true` makes the dispatcher issue one tool-less model call before the editor tool loop; the plan is injected as the `ARCHITECT_PLAN` prompt section and recorded as `axio.task.architect.plan`. A failed or empty plan stops the run with `stoppedBy: 'architect-plan-failed'` and no silent fallback.
- Verification claims are durable: `axio.task.verify.started`/`axio.task.verify.abandoned` replace the in-process claim set, fenced by `bootSeq`, and settle/verify/review commit `axio.task.checkpoint` entries when `autoCheckpoint` is enabled.
- Gate resolution responses for an already-resolved gate return HTTP 409 with a `currentHeadSeq` field so a stale caller can detect its own staleness.
- `node scripts/chaos-gate.mjs` runs headless chaos scenarios T1-T5 (journal gaps, stale fences, crash windows, gate conflicts, double resolve) without a model key and reports GO/NO-GO; `tests/swarm-soak.spec.js` soaks 4 goals x 2 tasks on a real temporary Git repo with a real `answer_conflict` gate.

## Migration

1. If your integration matches on `stoppedBy` or task `statusReason`, add `prompt-budget` and `architect-plan-failed`. Runs that previously succeeded with an oversized prompt now stop early; raise `AXIO_PROMPT_TOKEN_BUDGET` only after checking why the prompt is large.
2. If you consume gate resolution responses, read `currentHeadSeq` on 409 responses and treat your request as stale instead of retrying blindly.
3. Journal readers must tolerate the new event types (`axio.run.eval`, `axio.task.architect.plan`, `axio.task.verify.started`/`axio.task.verify.abandoned`, `axio.task.checkpoint`, `axio.task.side_effect.replanned`, `axio.task.workspace.gc_skipped`); unknown event types are ignored by existing safe readers, so no migration is required for replay.
4. To verify, run `node scripts/chaos-gate.mjs` (GO expected, no key needed) and `npx vitest run --config vitest.config.mts --root .` inside `extensions/jev-hub-bridge` (26/26 expected).
