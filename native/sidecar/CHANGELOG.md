# Changelog — axio-sidecar

## [1.0.0] - 2026-12-05

### Added
- Stabilized IPC Protocol v1.0 specification in `docs/sidecar-ipc.md` (N-API `sidecarRequest` + TCP line-delimited JSON).
- Added `--version` / `version` CLI subcommand outputting package semver JSON.
- Added `health` and `projection` IPC operations alongside `ping`, `head`, `append`, and `events_since`.
- Added graceful shutdown handling (`Ctrl+C` / `shutdown` IPC op) releasing `writer.sqlite` lock cleanly.
- Added structured JSON lifecycle logging to `stderr` without exposing auth tokens.
- Added `api_stability` and `hardening` Rust integration test suites.
