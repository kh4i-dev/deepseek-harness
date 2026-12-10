# G0 — Source freeze & ownership reconciliation (2026-11-21)

Base: `f0b9e6c0` (tree `4e544473daa9`) with ~235 dirty paths (125 tracked-modified + 110 untracked).
Result: three intentional workstream commits, zero content lost.

**Frozen HEAD after G0: `6d1b709a`** (tree hash printed by `git rev-parse HEAD^{tree}` at commit time).
**Baseline on the committed tree (G0-A04):** bridge unit suite **205/205 PASS** (25.5s, `node --test --test-concurrency=1` in `extensions/jev-hub-bridge`); observability package host+client typechecks **0 errors**. Client package suites (2,226), build:check 2/2, build:artifacts gates 8/8 were verified by the redesign session on identical content the same day (audit/ui-redesign/e2e-results/RESULTS.md).

## Commits (in order)

1. `e349a85c` — **feat(observability)**: `packages/experimental/axioren-observability` (whole package), tsconfig.base/client/host aggregates, `scripts/experimental-package-policy.ts`, `scripts/gen-cordis-catalog.ts`, `docs/subsystems/session-telemetry.md(+zh)`, generated `packages/extensions/tool-cordis/src/api-catalog.ts`, `pnpm-lock.yaml` (axioren-observability entries only).
2. `efedb009` — **feat(bridge)**: universal dispatcher executor + real NIM usage accounting (`extensions/jev-hub-bridge` src/tests/bundle, `packages/bundle/web-app` patch + READMEs, tracked `audit/gate35-closeout/boot-profile.mjs`, `docs/upgrade-guide/v0.2.2-rc.3/axioren-account-ui/`).
3. `6d1b709a` — **feat(web)**: Quiet Workspace UI consolidation + ProductBrand/navigation seams (`packages/client/*`, `apps/*`, `snapshots/web/*`, `docs/subsystems/slots*`, `ROADMAP.md`, `AXIOREN_UI_PLAN.md`).

## Gate repairs made during reconciliation

- **CRLF worktree files** (25 files across bridge/web workstreams, written by editors with CRLF while `.gitattributes` declares `eol=lf`) normalized to LF before staging; 10 files whose only change was CRLF collapsed to no-op against HEAD — no content change.
- **Translation pairing records** re-recorded for 7 staged pairs after normalization (`slots`, bridge, web-app, brand-official, chat, conversation, sidebar); zh paragraph order in `packages/bundle/web-app/README.zh.md` moved to mirror the en side (account-UI paragraph before "Saved model selections").
- **Staged lint failures fixed** in redesign-session files: two max-len wraps (`ui-chat` ChatFlow/RunningStatus) and one stale eslint-disable removed (`apps/desktop/src/main.ts`).

## Deliberately left untracked (documented, not lost)

- `audit/**` (40 paths) — evidence/reports; repo precedent keeps audit untracked. Includes this manifest.
- `.claude/` — agent session state.
- Root `~` — empty accidental file from an earlier session's shell redirect; harmless, deletion candidate.
- `test-cdp.mjs` — throwaway CDP connectivity probe at root.
- `extensions/jev-hub-bridge/pnpm-lock.yaml` — stray lockfile inside the extension; not referenced by its package.json.
- `packages/{llm/deepseek-llm-api-extensions,test-support/llm-replay,test-support/loader-smoke,test-support/session-snapshot}/src/**.{js,d.ts,js.map,d.ts.map}` (~52 paths) — **compiler output leaked into src/** by an earlier misconfigured tsc invocation. Regenerable artifacts of tracked `.ts` sources; not committed. Cleanup candidate (delete + fix the emitting command).

## Failure classification input (G0-A05)

Windows test-lane evidence with control runs lives in `audit/ui-redesign/e2e-results/RESULTS.md`:
`test:gui` 45 failures in 5 files reproduce identically with the redesign CSS stashed (`control-without-css-changes.log`); `test:web` replay failures cluster on turn/end timeout (~30s) across unrelated DSH scenarios plus 2 known `approval-composer.e2e.ts` fails matching the recorded baseline; the AXIOREN suite passes 9/9 standalone on the same tree. CI (Linux) is the authoritative lane.
