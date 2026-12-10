# AXIOREN — Independent re-verification of the five P1 findings

Session date: 2026-11-15 (evening), Asia/Saigon. Scope: read-only re-verification plus one untracked evidence directory. No repo source changed, no commit, no push, no model call.

## A. Bridge status — BRIDGE_UNAVAILABLE (not a PASS)

The ChatGPT Web bridge mandated for this goal could not be established.

| Probe | Result |
|---|---|
| `GET http://127.0.0.1:9222/json/version` | connection actively refused |
| TCP listeners on 9222 / 9223 / 9229 / 9333 | none |
| `brave.exe` processes | none (only `BraveCrashHandler` / `BraveCrashHandler64` residue) |

**Cause:** Brave is not running, and no Chromium instance on this host was started with `--remote-debugging-port`. Chrome/Chromium only honours that flag at process start, so no existing browser can be attached and no debug endpoint can appear later. A fresh instance on a dedicated `--user-data-dir` would not carry the owner's signed-in session and could not reach the target conversation.

**Owner action required to unblock:** relaunch Brave with `--remote-debugging-port=9222` on the existing profile, reopen `https://chatgpt.com/c/6af5da45-a8c8-83ec-89c2-36ac80318609`, confirm it is reachable. Relaunching the owner's browser is an owner decision; this session did not start, restart or re-profile it.

Consequences: Phase 2 (composer safety guard), Phase 3 (persistent bridge), Phase 6 (E1–E6) and Phase 7 (send the review to ChatGPT) are **blocked**. No bridge capability is claimed as PASS.

## B. Repository state moved during the session

The tree changed between the first and second command of this session.

| When | Observed |
|---|---|
| Start of session | `master` @ `263016de`, 10 tracked files modified, `audit/` and dispatcher/auth/NIM untracked |
| ~2 minutes later | `master` @ `c4f26b25`, working tree clean, `+24` commits vs `reference/master` |

Reflog shows a concurrent actor (`Khải`) committing and merging five worker branches at 18:48–18:50 (+07): `codex/axioren-mission-control`, `codex/axioren-p1-remediation`, `codex/axioren-mc-ui`, `codex/axioren-mc-tests`, `codex/axioren-mc-command`, preceded by `a97cd105 wip(bridge): preserve uncommitted dependency-gate worktree variant`. No merge is in progress, and no branch is ahead of `master`.

During the same session the tree moved a second time: `a118b0a1 fix(mc): make the panel fail closed on revoked auth and missing command adapter` (20:56 +07) touched only `extensions/mission-control/**` (panel, UI, `10-gui-panel`). No bridge file changed, so the P1 verification below remains valid for its code; the Mission Control acceptance suite was re-run on `a118b0a1` and returned the same totals.

This session made no commit, no branch change and no push. P1 verification and the bridge/MC unit runs were measured on `c4f26b25`; the acceptance suite was re-measured on `a118b0a1`.

## C. Five P1 findings — re-verified as FIXED

Method: the auditor's own probes (`audit/independent-2026-11-15-161205/reproduce/*.mjs`) were re-run, but split into isolated probes so one admission rejection cannot abort the rest, and the reviewer probe was corrected to capture `workspaceBefore` the way the engine does. Runner: [`verify-p1.mjs`](verify-p1.mjs). Raw output: [`evidence/p1-verification.json`](evidence/p1-verification.json). The only fake used is a held worker promise, exactly as the original audit did.

| P1 | Before (16:20 audit, `263016de`) | After (this run, `c4f26b25`) |
|---|---|---|
| P1-01 dependency gating | `spawnCalls: 3`; `first`, `second` (depends on `first`) and `missing` (depends on a nonexistent task) all `running` | 1 spawn only; dependent stays `accepted` while prerequisite unverified; after the prerequisite fails the dependent becomes `blocked` / `prerequisite did not verify`; spawn count stays 1 |
| P1-01 missing dependency | dispatched anyway | `AdmissionError` `invalid-goal` / 422 `missing dependency does-not-exist for missing`, 0 spawn, no goal admitted |
| P1-01 dependency cycle | not probed | `AdmissionError` `invalid-goal` / 422 `dependency cycle at a`, 0 spawn, no goal admitted |
| P1-02 stale snapshot | `seqs [1,2,2]`, `duplicateSeq: true` | `seqs [1,2,3]`, contiguous, `duplicateSeq: false`; stale snapshot recovered from the canonical log |
| P1-03 CLI scope escape | `ok: true`, `exitCode 0`, `escaped.txt` created outside the workspace | `UNSUPPORTED_CONTAINMENT` — "Restricted CLI has no OS containment provider; execution blocked"; `escaped.txt` absent. Full access now requires an explicit owner grant channel, a durable one-use grant, executable path+SHA-256 identity and an action audit |
| P1-04 reviewer inventory | `status: done`, `review: approved`, only `allowed.txt` reviewed while `undeclared.txt` existed | `status: failed`, verdict `rejected`, blocker `diff-out-of-scope`, `outOfScope: created:undeclared.txt`. **Control:** the same task with only the declared file returns `done` / `approved`, so the reject is caused by the undeclared change, not by a reviewer that refuses everything |
| P1-05 duplicate task name | `spawns: 2`, `storedTaskCount: 1`, the same taskId listed twice in the goal | `AdmissionError` `invalid-goal` / 422 `duplicate task name: same`, 0 spawn, 0 stored goals and 0 stored tasks (no partial admission) |

Result: **8/8 probes PASS**.

### Independent review scope note

The reviewer now receives a complete before/after workspace inventory (every created, modified, deleted and renamed path, including untracked files) instead of only `task.sideEffects`. An incomplete inventory never approves. `outsideEffects` remains `UNKNOWN` by design, so the fix bounds wrong-approval, it does not prove the absence of external effects.

## D. Regression state of the merged work

| Suite | Command (cwd) | Result |
|---|---|---|
| Bridge package test script | `node --test --test-concurrency=1` (`extensions/jev-hub-bridge`) | **148 pass / 0 fail**, ~13.7 s |
| Mission Control command plane | `node --test --test-concurrency=1 src/command-plane/test/{plane,bridge-store.e2e,bridge-dispatch.e2e}.test.js` (`extensions/mission-control`) | **25 pass / 0 fail** |
| Mission Control baseline | `node --test --test-concurrency=1 test/{observe,server}.test.js` (`extensions/mission-control`) | **3 pass / 0 fail** |

P2-06 (broken package test command) also no longer reproduces: the extension's `test` script is now `node --test --test-concurrency=1`, and it succeeds on Node 24.22.1 / Windows, so the explicit-file-list workaround is no longer needed.

## E. Not verified here — do not read as accepted

- Bridge E1–E6: blocked, see §A.
- No full `build:artifacts` / `build:check` / typecheck / coverage / snapshot run. Only the extension test suites above were executed.
- Risk R1 (restart while `verifying` can stall) was not re-probed; the P1 fix added the dependency gate, which is a different code path from the boot-resume path.
- P2-07 (roadmap/contracts drift), P2-08 (Task B token budget), P2-09 / P2-10 (UI empty state and panel readability) and risks R2–R5 were not touched.
- P1-03 now blocks restricted CLI execution entirely. That is fail-closed rather than contained: no OS sandbox provider exists, so genuine contained execution remains unimplemented.
- Concurrent-session risk: another actor is merging into this repository. Any further work must re-read HEAD before writing.

## F. Next actions

1. Owner: relaunch Brave with `--remote-debugging-port=9222` and the target conversation open, then the bridge phases can start.
2. Treat the five P1 findings as remediated on `c4f26b25`; update `ROADMAP.md` Gate 3.5R wording only through the single canonical gate ledger (P2-07).
3. Remaining hardening candidates from the audit, in its own order: P2-08 token budget enforcement, R1 boot-while-verifying resume, R2 startup disposer ordering, R3 worker ownership beyond PID liveness, R4 Hub approval fallback verdict, R5 NIM concurrency ownership.
4. Before any further bridge phase: reconcile the bridge and ChatGPT-bridge state into one persistent checkpoint file, and confirm no other session is writing the tree.

## Commands

```powershell
# CDP probe
Invoke-RestMethod -Uri 'http://127.0.0.1:9222/json/version' -TimeoutSec 4   # refused
Get-NetTCPConnection -LocalPort 9222 -State Listen                          # none
Get-Process | Where-Object { $_.ProcessName -match 'brave' }                # none

# P1 re-verification (writes only under this directory)
node audit/bridge-verification-2026-11-15/verify-p1.mjs c4f26b25

# Regression state (cwd: extensions/jev-hub-bridge | extensions/mission-control)
node --test --test-concurrency=1
```
