# AXIOREN playbook

- `extensions/jev-hub-bridge/lib/client.js` is the tracked lazy-CJS workspace bundle; `dsh web` serves it through the profile junction, so source edits need no repo bundle. Check `node --check`, then use the isolated Playwright harness.
- Keep `handleCommandSelect` after `runCommand` in WorkspacePanel; declaring it earlier crashes every workspace mount with a TDZ ReferenceError. Regression: `client-wiring.test.js`.
- Canvas E2E must wait for both reviewer and artifact nodes before measuring width; the first artifact-only frame is one column (264px), the settled reviewer+artifact frame is two columns (480px).
- Use `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-command-plane` for real UI verification. Do not rebuild artifacts concurrently with the browser suite.
