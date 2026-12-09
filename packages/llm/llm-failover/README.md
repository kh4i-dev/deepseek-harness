---
description: "Switch a Session's model route to a configured fallback after failed model requests, so work continues on another model without re-picking one by hand."
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-failover

English | [中文](README.zh.md)

## Summary

Mount this plugin to move a Session onto a fallback model when its model requests keep failing. You configure, per failing route, an ordered fallback chain and the failure codes that admit a switch - quota exhaustion, provider outages, or any code your deployment names. After downstream recovery declines, the plugin records the next fallback as the Session's durable selection and retries the failed request on it in the same turn; only the request is re-sent, never the turn's completed tool calls. A later step carries the standard model-switch notice.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Add the plugin row to a profile and name at least one failover chain and its eligible failure codes.

### When to choose it

Choose it when a composition runs the agent loop against one route that can fail persistently and another configured route can absorb the work — quota exhaustion on the primary, provider incidents, or capacity gaps. Skip it when every request must stay on one model route: failover moves the Session to a different model, and its answers then come from that model. Pair it with `dsh-llm-retry`, which first retries transient failures on the same route.

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-llm-retry'
- name: '@deepseek-ai/dsh-llm-failover'
  config:
    codes: ['QUOTA', 'SERVER', 'TIMEOUT']
    routes:
      - from: { provider: deepseek-official, model: deepseek-v4-flash }
        to:
          - { provider: nim, model: glm-5.3-flash }
          - { provider: nim, model: nemotron-3.5-lightning-30b-a3b }
```

| Field | Default | Meaning |
|---|---|---|
| `routes` | `required` | One entry per failing route: `from` names the failing provider/model exactly; `to` lists the ordered fallback routes the chain advances through. |
| `codes` | `required` | Failure codes that may switch the route; codes outside the set fail the turn unchanged. |

The generated [configuration catalog](../../../docs/config-catalog.md#deepseek-aidsh-llm-failover) is the exhaustive source for every accepted field.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals - click to expand</summary>

The plugin listens on the agent loop's `agent/request-error` waterfall. It settles downstream recovery first and honors a downstream `retry` decision, so `dsh-llm-retry`'s transient same-route retries keep their route. When downstream declines and the failure code is in `codes`, the plugin reads the Session's current route from the model-selection projection, finds the chain entry after it, and records that selection durably with the agent's `model.select()` - the same seam the model picker uses. It then returns a retry action carrying the new selection: the loop re-prepares the step's request on that route within the same turn, and the recorded selection also survives crashes and resume. The selection fold adds the model-switch notice beside the next step's history.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | The function plugin: config validation, chain resolution, and the waterfall listener |
| [`tests/failover.spec.ts`](tests/failover.spec.ts) | Branch drives on a stub agent and the real agent-loop composition |

### Chain resolution

The chain is `[from, ...to]`; the next route is the entry after the one the failed request used, so an exhausted chain declines and the turn keeps its failure. A manual model pick resets the position naturally: the picker's selection is the route the next failure matches against.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [dsh-llm-retry](../llm-retry/README.md) - the same-extension-point executor whose transient retries this plugin defers to.
- [dsh-llm service](../llm/README.md) - the provider-neutral service whose routes fail over.
- [Model selection projection](../../core/agent/README.md) - the durable selection state and switch notices this plugin records through.

-----

<a id="model-experience"></a>
## Model Experience

### Model-route failover

#### What the model sees

The retried request runs on the fallback route; tools, history, and context assemble exactly as the fallback route's adapter configures them, with no extra content inside the retried step. The switch is recorded through the same `model/selection` event the model picker writes, and the next step after the retry carries the standard model-switch notice stating that turns above it were generated by the previous route.

#### Token effect

The failed request is billed as usual. The retried request bills on the fallback route, and the next step re-reads the history on that route's accounting; the switch notice adds one short user message.

#### KV Cache effect

The fallback route is a different provider request identity, so provider-side cache reuse starts over on that route; the durable session history itself is unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define where failover stops and future work begins.

- **Exhausted chains fail the turn** - when every fallback route also fails, the turn keeps its failure; failover retries only through the configured chain, never beyond it.
- **Failure codes are explicit** - the plugin switches only the configured codes, so a new provider failure class needs a config change before it can fail over.
- **Chain state is derived, not tracked** - the position comes from the selection projection, so a manual model pick re-anchors the chain at that route.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers - click to expand</summary>

This Dev Note is non-authoritative working context. The listener registers after `dsh-llm-retry` in documented compositions; waterfall order gives the retry executor the outer seat, so its transient decisions win before any chain advance is considered.

</details>
