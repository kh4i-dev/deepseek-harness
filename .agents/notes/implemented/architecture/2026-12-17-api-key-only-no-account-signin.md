# Agent Note: Axioren ships API-key authentication without account sign-in

Status: implemented

English | [中文](2026-12-17-api-key-only-no-account-signin.zh.md)

## Problem

Axioren inherited the DeepSeek account sign-in surface: two web-app bundle UI rows (`ui-settings-account`, `ui-account-notifications`), the `deepseek-account` sign-in service with its browser authorization flow and stored grant, the `llm-deepseek-account` model route, a Desktop Welcome sign-in flow beside the API-key page, and the Desktop account backend. Axioren is a local agent harness, not an API provider — API keys exist at providers — so a product-level account login misstates where credentials come from, and the renamed copy ("sign in to Axioren to get your dedicated API Key") promised something no Axioren surface fulfills. The product direction is the OpenCode-style credential story: configure a provider API key and code.

## Decision

The account feature is removed completely. The web-app bundle mounts no account UI rows; the `deepseek-account`, `llm-deepseek-account`, `ui-settings-account`, and `ui-account-notifications` packages are deleted from the workspace, with their base-bundle rows, headless rows, CLI profile patches, recorded snapshots (`web-search-account-billing`, `web-search-account-signout`, `web-search-api-key-billing`, `account-provider-signout`), the Python SDK account test, the Desktop account backend, the account Remote assembly, and the account client slots. The Desktop Welcome flow collects only the official provider API key — save, or set up later — and opens on cold start while no model API key is configured. Model credentials are provider API keys configured in Settings → Models or through `DEEPSEEK_API_KEY`.

`deepseek-auth` stays. It is the request-authentication seam for every DeepSeek API consumer — the official model route connects its key through `ctx.deepseekAuth.connect('api-key', 'deepseek-official', …)`, and the DeepSeek web providers authorize Search and Fetch through the same service. Its account kind degrades gracefully while no account service is mounted ("works without the account service"), so the API-key path is untouched. The route-independence decision survives for the official route: `deepseek-official` keeps its single credential resolver and never falls back to another credential. The account cancellation chain (sign-out ending in-flight account requests) is removed with the feature; the request-authentication signal design it fed remains in the [DeepSeek request authentication note](2026-11-10-deepseek-request-authentication.md) for the kinds that still exist.

The two feature-addition notes this removal supersedes — the account browser login decision and the account sign-out decision — are consolidated here: their motivation was a product that sold DeepSeek account billing through a browser grant (origin- and issuer-bound credentials, local cancellation authoritative over remote ack, PKCE secrets never crossing UI transports, grants persisted before success). None of that motivates a harness that ships no account; the design record stays in git history for a fork that reintroduces the feature.

## Alternatives considered

**Keeping the disabled rows as a documented per-profile opt-in.** The opt-in documented for v0.2.2-rc.3 kept a sign-in path one profile edit away from an API-key-only product, and every rename had to re-polish its copy. The product direction is provider API keys; the composition no longer carries the rows.

**Keeping the foundation packages in the workspace for forks.** Rejected by the product owner: an unshipped account stack still carries the sign-in code, its tests, and its documentation surface. A fork that wants sign-in restores the packages from git history (the pre-removal commits) or from upstream deepseek-harness; `deepseek-auth`'s account-kind seam remains for that reconstitution.

**Deleting `deepseek-auth` with the rest.** Rejected: it is the API-key resolution seam for the official provider and the DeepSeek web providers, with roughly fifteen consumers. Deleting it would break the API-key path the product keeps.

**Deleting the account packages but keeping `platform-view` and the Platform pages.** Deferred, not rejected: the Platform usage/top-up pages need an account session to authenticate, so they are functionally dead without sign-in; removing them is a separate product decision. The client-identity plumbing they compile against (the five Platform headers, cookie merge) was relocated into `apps/desktop/src/platform-protocol.ts`.

## Consequences

Profiles or overlays patching a removed row id fail the boot sweep loudly; the [upgrade guide](../../../../docs/upgrade-guide/v0.2.3-alpha.3/account-signin-removal/guide.md) carries the migration. Desktop shows the API-key Welcome page on cold start only while no model API key is configured, and skipping re-checks credentials at the next launch. Given up: browser account sign-in, balance and bonus-notice reads, the account model route and account billing, account-token request cancellation, the embedded Platform session, and the recorded account snapshots. The web providers keep their `account` kind in `accepts` while it resolves to nothing; removing the kind from the consumers is deferred with the `deepseek-auth` account branch. Absence is verified by repository grep for the removed package specifiers and row ids, the package test suites, and the doc gates (subsystem page, generated catalogs, translation pairing).
