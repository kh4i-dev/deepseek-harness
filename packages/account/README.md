---
description: "Package map for the DeepSeek account family: the request authentication that releases the provider API key for every DeepSeek API request."
kind: "package-group"
---

# account/ — DeepSeek account

English | [中文](README.zh.md)

## Summary

The `account/` group owns DeepSeek request authentication. `ctx.deepseekAuth` chooses between the credential kinds its consumers accept, binds each to its deployment, and hands the DeepSeek model routes and web providers the request headers of the first kind that has a credential. Axioren ships no account sign-in; the API key configured in Settings → Models or through `DEEPSEEK_API_KEY` is the credential the product uses, and the service reads it from the local credential store that [`credentials/`](../credentials/README.md) owns. Host consumers never read a key value.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

One package provides DeepSeek request authentication; its README covers day-to-day use, and the subsystem reference owns the exhaustive contracts.

| Package | Role | ctx key |
|---|---|---|
| [`deepseek-auth/`](deepseek-auth/README.md) | Request authentication for every DeepSeek API consumer: orders the accepted credential kinds by billing, binds each to its deployment, and releases request headers | `ctx.deepseekAuth` |

-----

<a id="related-documentation"></a>
## Related documentation

Start with the subsystem reference for the authentication contracts, then the credential store the keys live in.

- [DeepSeek request authentication reference](../../docs/subsystems/deepseek-auth.md) — credential kinds, deployment binding, and the generated Cordis surface.
- [Credentials subsystem reference](../../docs/subsystems/credentials.md) — the credential records the keys are stored in.
- [Capability seams](../../docs/capability-seams.md) — the Service Definition / Service Provider / Consumer split this family follows.
- [Generated configuration catalog](../../docs/config-catalog.md) — every accepted field of the shipped packages.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
