---
kind: upgrade-guide
description: "Axioren removes DeepSeek account sign-in entirely: the account packages, their bundle rows, and the recorded account snapshots are gone; model access is API-key-only."
---

# DeepSeek account sign-in is removed

English | [中文](guide.zh.md)

## Change

The web-app bundle shipped `ui-settings-account` and `ui-account-notifications` as disabled rows that a profile could enable for DeepSeek account sign-in, and Desktop offered sign-in beside the API-key page in its Welcome flow. Axioren is a local agent harness, not an API provider: model access uses provider API keys configured in Settings → Models. The account feature is now removed completely. The two account UI packages, the `deepseek-account` and `llm-deepseek-account` packages, their base-bundle rows, the Desktop account backend, and the recorded account snapshots (`web-search-account-billing`, `web-search-account-signout`, `web-search-api-key-billing`, `account-provider-signout`) are gone. `deepseek-auth` stays: it is the request-authentication seam for the DeepSeek APIs, and its account kind degrades gracefully while no account service is mounted. The Desktop Welcome flow collects only the official provider API key. Profiles or overlays that patch a removed row id fail the boot sweep loudly instead of applying.

## Migration

1. Delete entries for `ui-settings-account`, `ui-account-notifications`, `deepseek-account`, and `llm-deepseek-account` from the profile's `cordis.patch.yml` and home-level patch files; patch ids that match no row now fail boot.
2. Configure model access with a provider API key in Settings → Models, or the `DEEPSEEK_API_KEY` environment variable for the official DeepSeek provider. Existing credential records are unaffected.
3. Confirm: `dsh --profile web` boots without patch warnings, and Desktop opens the API-key Welcome page when no key is configured and the workspace directly when one is.
