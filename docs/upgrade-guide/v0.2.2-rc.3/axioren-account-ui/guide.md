---
kind: upgrade-guide
description: "Axioren Web and Desktop no longer show DeepSeek account sign-in by default."
---

# Axioren account UI defaults

English | [中文](guide.zh.md)

## Change

The Web application bundle previously mounted the DeepSeek account menu and account notifications by default. This also enabled account onboarding on Desktop. The bundle now starts with those two UI rows disabled. Desktop opens the workspace directly with the account UI disabled. Axioren users configure model providers and credentials in Settings → Models.

## Migration

1. To use an API key or another provider, open Settings → Models and configure its credential. Existing model settings and credential records remain available.
2. If your deployment offers DeepSeek account sign-in, put the following entries in its profile's `cordis.patch.yml` and restart.

   ```yaml
   - id: ui-settings-account
     disabled: false
   - id: ui-account-notifications
     disabled: false
   ```

3. Check that the account menu appears in the sidebar after the application reconnects.
