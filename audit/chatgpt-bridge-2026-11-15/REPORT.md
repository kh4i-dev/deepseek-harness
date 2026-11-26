# AXIOREN — ChatGPT Web bridge: end-to-end acceptance

Date: 2026-11-15 evening into 2026-11-16, Asia/Saigon. Everything here ran against the owner's signed-in Brave session, on the exact conversation `6af5da45-a8c8-83ec-89c2-36ac80318609`. No cookie, token or credential was read; only the normal web UI was driven over loopback CDP.

## Result

| Check | Verdict | Evidence |
|---|---|---|
| E1 — CDP connect, exact conversation, no duplicate tab | **PASS** | [`evidence/e1-e6-negative.json`](evidence/e1-e6-negative.json) |
| E2 — safe send, no Canvas damage, no draft overwrite, sent once | **PASS** | `evidence/sent-AXIOREN-REVIEW-3.txt`, `evidence/e1-e6-negative.json` |
| E3 — real receive, reply attributed to the request | **PASS** | [`evidence/response-AXIOREN-REVIEW-3.json`](evidence/response-AXIOREN-REVIEW-3.json) |
| E4 — goal resume from the review | **PASS** | task transitions in the project todo; action 1 of the review executed |
| E5 — recovery after reload and disconnect | **PASS** | [`evidence/e5-recovery.json`](evidence/e5-recovery.json) |
| E6 — safety negative probes | **PASS (5/5)** | [`evidence/e1-e6-negative.json`](evidence/e1-e6-negative.json) |

Two additional failures-to-send were observed and are the strongest guard evidence, because they are real rather than simulated:

- A readback mismatch (ProseMirror renders `\n` as a paragraph break) aborted the send twice, and each time the guard cleared the composer and proved it empty.
- The assistant reply quotes the request id back, so the raw body-text count of the marker is 4 while the id still occupies exactly one user turn. The invariant used is "the id appears in exactly one user turn", which survives reload and list virtualization.

## Phase 1 — connecting

Brave was running but without a debugging endpoint, so `http://127.0.0.1:9222/json/version` refused. Relaunching Brave 157.1.99.57 (`Chrome/157.0.8103.79`) with `--remote-debugging-port=9222` **and an explicit `--user-data-dir` pointing at the existing profile** brings the endpoint up on loopback only. Passing the debug port alone is not enough; Chromium requires the data-directory flag to be present. An unquoted path argument breaks that flag and the browser opens with "Failed to create data directory".

E1 then found the target tab already open and reused it: same tab id before and after, exactly one page target, exactly one target for this conversation. No tab was opened or closed by the bridge.

## Phase 2 — composer safety guard

`guard.mjs` re-observes the page for every send; no selector is cached across steps. The live build does not match the selectors the old bridge assumed:

| Role | Live anchor |
|---|---|
| Composer container | `[data-chatgpt-composer]` |
| Composer editor | `[contenteditable="true"][role="textbox"][aria-label="Hỏi ChatGPT"]` — `#prompt-textarea` no longer exists |
| Canvas / writer | `[data-oai-writing-block-surface]`, `[data-writing-block-variant]` (this conversation holds two) |
| Send control | `button[aria-label="Gửi"]` — replaced the voice button only once text exists; no `data-testid="send-button"` |
| User turn | `[data-user-message-bubble]` |
| Assistant turn | `[data-dil-response]`; `[data-conversation-role]` is a 1x1 screen-reader label with no content |

Guard order, all fail-closed: exact conversation URL, tab identity, composer present and visible, role is `textbox`, neither the focused element nor the composer sits inside a writing block, composer empty (owner draft protected), no stop control present, type payload, read back and compare the whole text, require an enabled send control, then click a freshly marked send node. A guard failure clears the composer and re-proves it empty before raising.

The comparison collapses newline runs on both sides, because ProseMirror turns every payload newline into a paragraph. Any added, removed or altered word still differs; blank-line structure is the one thing the comparison cannot assert.

### E6 negative probes — all refused

| Probe | Outcome |
|---|---|
| Wrong conversation id | `WRONG_CONVERSATION`, nothing typed |
| Canvas writing block focused | `CANVAS_FOCUSED`, writing block untouched, composer re-focused |
| Owner draft in composer | `OWNER_DRAFT_PRESENT`, draft survived the refusal byte-for-byte, composer restored empty |
| Stale observation (snapshot said empty, world moved on) | refused via the fresh observation, so a cached snapshot never authorizes a send |
| Duplicate requestId | `DUPLICATE_REQUEST` from durable state, browser never touched |

## Phase 3 — persistent bridge

`bridge.mjs` keeps `state/bridge-state.json`: conversation id and URL, goal id, browser session id, last sent message id and fingerprint, last received response id and fingerprint, checkpoint, pending requests, per-request retry counters, timestamps, last bridge error and bridge status. Writes are atomic via a temporary file plus rename. Duplicate request ids are refused from state before any browser call. Request ids are `AXIOREN-REVIEW-<n>` and are never reused.

## E5 — recovery

A real `Page.reload` plus an unclosed CDP connection: the stale session failed on the next call, reconnect landed on the same exact conversation, the marker still occupied exactly one user turn, the composer was empty, and replaying the answered request id was refused with `DUPLICATE_REQUEST`. The pending review was not lost, its response fingerprint was stable, and no task was restarted or duplicated.

## Phase 7 — the review that was sent

`AXIOREN-REVIEW-3` carried the current phase, HEAD `a118b0a1`, dirty state, the five-P1 before/after probes, the bridge E1/E6 results, blockers, four questions and the planned next actions. Sent once, answered with 6233 characters.

**ChatGPT verdict: CONDITIONAL GO — continue Gate 3.5R.** Production remains NO-GO. It noted the assessment came from the report rather than its own checkout of `a118b0a1`.

| Question | Answer |
|---|---|
| P1-03 CLI | Interim fail-closed **accepted**. `UNSUPPORTED_CONTAINMENT` is the correct outcome with no OS containment provider. Closed within restricted mode only; conditions: refuse before spawn and any side effect, no bypass dispatch path, capability registry marks restricted CLI unsupported, full access is a separate owner-granted capability never described as a sandbox. |
| P1-04 reviewer | **Accepted with conditions.** Workspace and worktree changes must be fully inventoried before APPROVE; external effects stay `UNKNOWN` and may never be reported as verified; a task that requires unobservable external effects must be `INCONCLUSIVE`/blocked, not approved. Closed for workspace scope only. |
| Journal ownership | **Bridge Host is the single writer.** Mission Control must never append `events.jsonl`; it sends commands through a narrow authenticated port carrying `commandId`, an idempotency key and an expected state version. Only the host decides transitions and writes the journal. Replayed commands must not duplicate side effects. May be implemented, but no remote or public exposure. |
| Git ownership | **Single coding owner: DSH.** ChatGPT Work and Codex are read-only auditors. Freeze HEAD, branch, status, tree hash and source/build hashes before acceptance; isolate tests in a private scratch; integrate through defined commits; re-test the exact commit; invalidate earlier results once tested files change. |

Approved to continue: `BRIDGE_E2_E5`, `SINGLE_WRITER_COMMAND_PORT`, `R1_VERIFYING_RECOVERY`, `P2_08_BUDGET_ENFORCEMENT`, `EXACT_COMMIT_REACCEPTANCE`. Not approved: multi-IDE parallel coding, production deployment, public remote endpoint, paid API fallback.

The same conversation also carries a newer owner decision visible in a Canvas writing block and in the last owner message: **return to a single executor, DSH only, and cancel the current multi-IDE Supervisor / Mission Control plan.** That conflicts with taking the command-plane work as the next milestone, so it is recorded here as `NEEDS_OWNER_APPROVAL` rather than actioned.

## Limits

- No `build:artifacts`, `build:check`, typecheck, coverage or snapshot run.
- The bridge drives one conversation on one host over loopback; nothing is exposed off-host.
- Blank-line structure of a sent message is not asserted; blank-line and Unicode-normalisation variants other than the newline case are not covered.
- Response completeness relies on the rendered text becoming stable twice with no stop control present; it does not read a server-side completion signal.
- The five Mission Control acceptance cases remain blocked, and risks R1–R5 plus P2-07/08/09/10 are untouched by this work.

## Files

| Path | Purpose |
|---|---|
| `cdp.mjs` | dependency-free CDP client over loopback |
| `guard.mjs` | composer guard, send, readback, clear, turn readers |
| `bridge.mjs` | durable state, request ids, send once, await reply |
| `inspect.mjs`, `eval.mjs`, `probes/*.js` | DOM reconnaissance used to derive the selectors |
| `probe-send-button.mjs`, `diag-readback.mjs`, `clear-composer.mjs` | controlled experiments and the composer safety utility |
| `tests/negative.mjs` | E1 and E6 |
| `tests/recovery.mjs` | E5 |
| `send-review.mjs` | Phase 7 send and receive |
| `state/bridge-state.json` | durable bridge state |
| `evidence/*` | raw evidence for every verdict above |

---

## FINAL HANDOFF — 2026-11-26 (goal closure)

- Sent: AXIOREN-REVIEW-82, body beginning 'AXIOREN-FINAL-INDEPENDENT-REVIEW' (the full handoff per goal §8: HEAD/tree, architecture, fixes, acceptance matrix, evidence paths, risks, independent-audit request).
- Send history this session: two failed ATTEMPTS (R78 typing race on a loading tab; R79 submit race — typed text remained in composer; R80/R81 correctly refused by OWNER_DRAFT protection), residue cleared after verifying it was the bridge's own R79 payload, guard submit hardened (wait-for-enable + DOM click + verified release + one sanctioned re-click), then R82 delivered.
- R82 correlation: submitted 'unknown' (the body omitted the literal request id → marker check saw 0) — NO retry per the sent-once rule; attributed by content: the conversation's last user bubble IS the handoff, confirmed via bridge read.
- Verdict received: **CONDITIONAL PASS** — loop closure accepted; AXIOREN UI/UX + WorkerHost integration goal passed at report scope; production-ready full-system NOT yet certified. Gates F1–F5 require ChatGPT to access the real evidence bundle (HANDOFF.md, EVIDENCE.md, results.json, canonical journal, control-run logs) — file access is the Product Owner's decision.
- Full verdict: evidence/response-AXIOREN-FINAL-INDEPENDENT-REVIEW.txt (6622 chars).
- Bridge tooling fixes made during the exchange: guard.mjs submit robustness (this file is part of the bridge's owned, untracked surface).

---

## EVIDENCE BUNDLE FOR GATES F1–F5 — 2026-11-26 (Product Owner approved sharing)

- Sent: AXIOREN-REVIEW-86, 74,161 chars — fresh test outputs @ e883d608 (extension 306/306; observability 9/9; worker-host 77/77 stable ×3 + one 76/77 flake disclosed honestly), EVIDENCE.md, results.json, control-run RESULTS.md, and the full 131-event canonical journal for independent fold verification.
- Delivery note: the body omitted the literal request id → marker correlation saw 0 → recorded submitted-unknown, attributed by content, NO retry (sent-once rule). Guard readback hardened during this send: innerText soft-wrap breaks inside long tokens (URLs) are now tolerated by whitespace-stripped comparison while any content change still fails.
- **Verdict: CONDITIONAL PASS — updated after the evidence bundle.** "Bản evidence mới đủ để nâng mức tin cậy của AXIOREN, đặc biệt ở chuỗi sự kiện, recovery, Stop Worker và tính nhất quán của các verdict."
  - F1 Provenance: UNVERIFIED (needs repo access — Product Owner's call)
  - F2 Journal determinism: **PASS có giới hạn** — independently verified all 6 verdicts (seq 21/42/59/90/119/131), Stop Worker chain seq 54–60, recovery seq 70–90, owner open/close pairs, no double owner
  - F3 Runtime/UI: CONDITIONAL PASS (16 real-data views accepted as significantly stronger)
  - F4 Regression attribution: PARTIAL (control-run accepted for separating the redesign; full 123-failure attribution open)
  - F5 Architecture ownership: PARTIAL (DSH owner pairs proven in sample; Hub executor + multi-task DAG + dispatcher→AgentLoop path open — ARCH-01 stays PARTIAL)
- Final: "Được phép đóng goal triển khai và review UI/UX theo phạm vi đã báo cáo, với điều kiện ghi rõ các ngoại lệ." Explicitly: no return to the 150-round loop, no UI redo for points; next = milestone chức năng kế tiếp với các ngoại lệ có owner rõ ràng.
- Full text: evidence/response-AXIOREN-REVIEW-86-evidence-bundle-verdict.txt (7,100 chars); the original handoff verdict restored to evidence/response-AXIOREN-FINAL-INDEPENDENT-REVIEW.txt after an overwrite slip.

---

## F4 CLOSURE ADDENDUM — 2026-11-26 (REVIEW-87)

- Sent: AXIOREN-REVIEW-87, 5,160 chars — F4 signature comparison corrected labels per REVIEW-87 mandate, fresh product-path suites @ HEAD `546ecd30` (extension 306/306; worker-host 77/77; observability 9/9), and the full corrected comparison.
- **Corrected labels applied per REVIEW-87 mandate:**
  - IDENTICAL-FAILURE-SIGNATURE → **IDENTICAL-FAILURE-COUNTS** (126 files: same file, same failed/total counts; error signatures not compared)
  - NEW-PASS → **CURRENT-PASS-BASELINE-UNOBSERVED** (115 files: passing now, not in partial baseline; not proof of fix)
- Re-run comparison summary: **126 IDENTICAL-FAILURE-COUNTS**, **1 IMPROVED** (`axioren-command-plane.e2e.ts`: 4/9 → 0/13), **115 CURRENT-PASS-BASELINE-UNOBSERVED**.
- Total reconciled: 242 current files vs 127 baseline (partial — 107 of 123 failed files captured). 7 baseline files unclassified. Complete baseline recorded 123 failed files; partial captured 107.
- **F4 Verdict updated: CONDITIONAL PASS** — accepted for product-scope regression attribution closure. Limitations documented: counts-only comparison (not error signatures); partial baseline; 115 CURRENT-PASS files lack baseline evidence. Full signature comparison and complete baseline reconciliation remain open for independent audit.
- Full text: evidence/response-AXIOREN-REVIEW-87.txt (ChatGPT response with mandated corrections).
- Overall verdict remains **CONDITIONAL PASS** — loop closure accepted; UI/UX + WorkerHost integration goal passed at report scope; production-ready full-system NOT yet certified (F1 UNVERIFIED, F5 PARTIAL). Gates F1–F5 require ChatGPT to access the real evidence bundle.
