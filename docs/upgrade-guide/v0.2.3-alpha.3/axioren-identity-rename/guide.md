---
kind: upgrade-guide
description: "Model-visible and user-visible product naming changes from DeepSeek Harness (DSH) to Axioren across prompts, runtime context, tool text, and error messages; exact-string matching on the old names breaks."
---
# Product naming changes to Axioren in prompts, tool text, and errors

English | [中文](guide.zh.md)

## Change

The fork renames its product identity from DeepSeek Harness (DSH) to Axioren in every model-visible and user-visible surface, while keeping the engine layer's technical names: the `dsh` CLI, `DSH_*` environment variables, `engines.dsh`, `@deepseek-ai/dsh-*` package names, and the `subagent_dsh_sdk` tool name are unchanged.

Texts that embed the product name change wording, and anyone matching them exactly observes the break:

- The system prompt opens `You are an AI agent powered by Axioren.` instead of `You are an AI agent powered by DeepSeek Harness.`
- Runtime context reads `Current Axioren file policy: ...` and `the Axioren file sandbox ...` instead of the DSH wording, and names `the Axioren implementation checkout` and `the Axioren Web GUI`.
- Tool text changes: the `plugin_manager` next step reads `Tell the user to restart Axioren to apply this change`, and the skill catalog describes Axioren instead of DSH.
- Error and diagnostic messages change: `the Axioren Host is running <platform>`, `must declare a public bundle at Axioren version <version>`, `Cannot approve Axioren <version>: this application runs Axioren <version>`, `Subagent failure (provider: Axioren SDK; ...)`, and `no Axioren version satisfies the Axioren range: ...`.
- Plugin display metadata changes: the inspector profile description and the SDK subagent backend title now say Axioren.

Session logs, SQLite stores, and configuration keep their formats; nothing persisted is renamed.

## Migration

1. Update exact-string matchers in SDK clients, ACP adapters, review scripts, and prompts to the new wording above. Prefer matching a stable token (the section name `sandbox:policy`, the tool name, the error code) over the sentence when a matcher only needs to detect the condition.
2. Grep your integration for the old sentences — `DeepSeek Harness`, `DSH file policy`, `restart DSH`, `provider: DSH SDK` — and replace the hits that match product naming; leave the technical tokens listed in the change section untouched.
3. To confirm, run one turn against the upgraded runtime and inspect the request's system prompt and one `plugin_manager` result: both name Axioren, and the persisted session format and tool names are unchanged.
