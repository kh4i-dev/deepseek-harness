# AXIOREN Mission Control

Read-only runtime observations mounted as a Cordis plugin through `dsh --profile web --patch <overlay>`. It does not dispatch, persist tasks, acquire worker leases, or signal processes. Unsupported controls are disabled.

Required environment: `AXIO_MC_REPO` is the source Git repository, `AXIO_MC_PORT` is an available loopback port, `AXIO_MC_GIT` and `AXIO_MC_POWERSHELL` are absolute executable paths, and `AXIO_MC_TOKEN` is a session token of at least 32 characters. Open `http://127.0.0.1:<port>/#token=<session-token>`; the browser removes the fragment and keeps the token in page memory. Refreshing the page requires the launch URL again. No token is embedded in the HTML or persisted by the panel.

Optional `AXIO_MC_JOURNAL` names the existing bridge's canonical `events.jsonl`. Without it, the board reports unavailable. The reader rejects incomplete lines, missing sequence numbers and duplicate sequence numbers; it does not repair or write the journal. `AXIO_MC_EVIDENCE` names a trusted directory of sanitized JSON receipts. Do not put credentials in these receipts.

Fleet discovery queries Windows process names and PIDs. Process existence is not an agent status or heartbeat. Model, quota and session ownership remain unknown without a runtime adapter. Git worktrees are read from Git. All API requests require the session token and the existing bridge's Host/Origin/CSRF checks; writes return 405 without dispatching.

Run focused checks with `node --test extensions/mission-control/test/*.test.js`. Multi-IDE coding, command actions, safe handoff and fenced integration remain unverified.
