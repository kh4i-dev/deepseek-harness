---
description: "Browser half of the workbuddy AI expert surfaces: the expert list and expert cards rendered from the expert registry on the Web surface."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-expert

English | [中文](README.zh.md)

## Summary

This browser contribution renders workbuddy AI expert surfaces: a list of experts and the expert card for skills, experts, and connectors. The Host entry is empty; every surface lives in `src/client/`. Showing the expert list or a card makes no model request.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The browser plugin injects `slots` and `locale`. It registers the expert dictionaries for the `expert` namespace in the eight shipped languages, creates the expert state store, and registers the `expert.card` factory and the `expert.list` entry that host surfaces render. It has no configuration fields.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

| Source | Contents |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Dictionaries, store, and slot registration |
| [`src/client/components.tsx`](src/client/components.tsx) | Expert card and expert list |
| [`src/client/state.ts`](src/client/state.ts) | Expert snapshot store and registry |

</details>

-----

<a id="model-experience"></a>
## Model Experience

None, as the package renders browser surfaces and contributes nothing to a model request's content.

#### KV Cache effect

None; no model-visible text changes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The expert registry holds built-in demonstration entries and the selection callback is not connected to a dispatch yet; both wait for the Workbuddy expert source design.
- The package has no tests yet.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
