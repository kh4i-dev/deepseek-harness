---
name: chatgpt-bridge
description: Use when the user asks to consult ChatGPT as an external reviewer/advisor, send an AXIOREN review request, await a ChatGPT reply, resume the existing ChatGPT Web bridge, or asks why a ChatGPT review did not send/receive. Do not use for ordinary web browsing or to make ChatGPT a coding owner.
---

# ChatGPT Bridge

Use the existing Axioren ChatGPT Web bridge; do not build a new CDP script, raw pixel-click helper, or DeepSeek goal loop for this workflow.

## Owned surface

- Bridge: `audit/chatgpt-bridge-2026-11-15/`
- Durable state: `audit/chatgpt-bridge-2026-11-15/state/bridge-state.json`
- Guards and readback: `audit/chatgpt-bridge-2026-11-15/guard.mjs`
- Report and evidence: `audit/chatgpt-bridge-2026-11-15/REPORT.md`

This bridge drives ChatGPT as an external reviewer. ChatGPT never becomes the coding owner and never writes the repository.

## Standard request flow

1. Confirm the browser tab and conversation are still the intended ones.
2. Compose one review request with a unique request ID.
3. Send through the existing bridge helpers.
4. Wait for the correlated assistant reply.
5. Persist the raw request and response under `audit/chatgpt-bridge-2026-11-15/evidence/`.

```js
import { sendReview, awaitResponse } from '../../audit/chatgpt-bridge-2026-11-15/bridge.mjs'

const requestId = 'AXIOREN-REVIEW-<next>'
await sendReview({ requestId, body })
const response = await awaitResponse({ requestId })
```

Do not reuse a request ID. `sendReview` refuses duplicates before touching the browser.

## Required safety rules

- Use `guardedSend` / `awaitResponse` from the existing bridge, not raw `Input.dispatchMouseEvent`, pixel coordinates, or one-off scripts.
- Require the exact conversation URL and tab identity before sending.
- Refuse to overwrite an owner draft; if the composer is non-empty, stop.
- Send once. If receipt, correlation, or completion is unknown, report `submitted: 'unknown'` and do not retry.
- Attribute a reply to the request by request-id echo or a new completed assistant turn; never return an older reply.
- Do not put credentials, tokens, private paths, or repository secrets into the prompt, evidence, logs, or durable state.
- Treat ChatGPT output as review advice, not as a repository mutation or verified execution.

## Failure handling

- `READBACK_MISMATCH`, `CANVAS_FOCUSED`, `OWNER_DRAFT_PRESENT`, or `SENT_NOT_ONCE` are terminal for that attempt.
- If the extension or page reports `context-invalidated`, reload the extension and the ChatGPT tab, then re-observe before the next attempt.
- If the response times out, keep the request marked as sent/awaiting and do not resend.
- Report the stable failure code and evidence path; do not silently start a replacement bridge.
