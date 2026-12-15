# AXIOREN playbook

- `extensions/jev-hub-bridge/lib/client.js` is the tracked lazy-CJS workspace bundle; `dsh web` serves it through the profile junction, so source edits need no repo bundle. Check `node --check`, then use the isolated Playwright harness.
- Keep `handleCommandSelect` after `runCommand` in WorkspacePanel; declaring it earlier crashes every workspace mount with a TDZ ReferenceError. Regression: `client-wiring.test.js`.
- Canvas E2E must wait for both reviewer and artifact nodes before measuring width; the first artifact-only frame is one column (264px), the settled reviewer+artifact frame is two columns (480px).
- Use `DSH_SNAPSHOT=replay pnpm run test:web:built axioren-command-plane` for real UI verification. Do not rebuild artifacts concurrently with the browser suite.
- QA 15/12: launching the orchestrator with the real repo as `--workdir` destroyed the working tree twice (13,421 tracked files, then 908 `audit/*.png`); both rounds recovered with `git ls-files -d` + `git restore --pathspec-from-file` (deleted paths only — never `git checkout -- .`, it would revert user modifications). Keep QA workdirs in throwaway git repos.
- After restoring or rebuilding packages, a fresh `dsh web` home fails with "Client face … exports a Config schema; synced configuration requires the Host schema alone" for `ui-sidebar`/`ui-brand-official` — the web-app bundle patch sets `config:` on client rows whose source exports `Config` (packages/client/modules contract). Stale `lib/` masked this before; fix the patch rows (host-side config) before trusting a fresh boot.
