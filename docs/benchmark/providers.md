# Provider telemetry and limits

This guide distinguishes documented vendor behavior from what the Vokai adapters currently capture. Values are telemetry, not a bill or a quality score. Quota can be shared with other activity on the same account.

## Authenticated inventory · 20 December 2026 UTC

[Profile-specific inventory, effort and verification](authenticated.md). The earlier snapshot below records the initial state.

### Before isolated sign-in

[Public catalogue snapshot](2026/catalog.json) · [Metadata-only client](../../evals/benchmark/catalog.mjs)

| Authorized surface | Exposed selection | Evidence boundary |
| --- | --- | --- |
| Codex app-server | gpt-6-luna (default), gpt-5.6-luna. Both list low, medium, high, xhigh and max | Account-specific [model/list and account/rateLimits/read](https://developers.openai.com/codex/app-server/) returned a model list and a quota window. The public file excludes personal quota values. |
| Antigravity ACP | gemini-helium (current), gemini-4-hydrogen. The current thought menu offered low, medium, high and xhigh | [Session config options](https://agentclientprotocol.com/protocol/session-config-options) report selection and available options. Re-read options after switching models. [Effort controls](https://antigravity.google/docs/cli/commands/effort/) can depend on the model. |
| Claude Code | No authenticated catalogue | A local installation and [documented model aliases](https://code.claude.com/docs/en/model-config) do not prove entitlement. The isolated check returned 401 before inference. |

The private command `node evals/benchmark/catalog-cli.mjs codex` or `antigravity` requires the matching authorized pilot environment and installed adapter modules. Use it only while that profile is idle. It initializes the protocol, reads list or session metadata and exits without submitting prompts. Save the raw result privately. Public exports must omit account, quota and session data. Both production profiles responded. The separate benchmark profiles had no active login.

The original shared handler forwarded a model option but both downstream runners ignored it. This branch now passes an explicit [Codex CLI model argument](https://developers.openai.com/codex/cli/reference/) and sets the ACP model before choosing effort. An unsupported or unconfirmed explicit ACP choice stops before a prompt. Malformed aliases are rejected before dispatch. ACP now returns the selected ID separately from the display label. Default requests keep the existing policy. The authenticated comparison verified explicit dispatch with isolated profiles. They cannot reconstruct past defaults or establish a hidden backend revision.

## Antigravity CLI over ACP

**Officially documented.** Google documents `agy acp` as the Antigravity CLI's ACP server and documents its authentication choices, ACP session behavior, and CLI version command. ACP v1 `usage_update` carries current context occupancy (`used`, `size`) and may carry cumulative session cost. Antigravity CLI 1.5.31 added `/usage` in ACP for session context usage, cumulative token counts and refreshed account quota, without a model call. The CLI also has `agy usage --json` for model quota state. Account entitlements and available quota depend on whether the session uses a personal Google account, Gemini Enterprise, an API key, or ADC; these routes are not interchangeable billing plans. AI credit fallback can incur separate spend when enabled.

**Vokai support.** The ACP adapter reads valid v1 `usage_update` notifications and returns context-token occupancy, context-window size, and optional ACP cost. These fields do not identify prompt, cached, output, or reasoning tokens. Benchmark capture also calls the adapter's `/quota` route after a successful turn; that route reads and caches the `agy usage --json` result for up to five minutes and returns normalized remaining fractions and reset times. The adapter does not issue ACP `/usage`, so it does not yet capture Antigravity's documented cumulative token counts. No request-token total is inferred from context occupancy or quota. These benchmark-only fields are optional additions to JSONL captures; the application's existing execution table does not store them.

The adapter requests low, medium or high through ACP thought-level config options and records only the option value ACP reports as current. If the model does not expose that option, reported effort stays absent. A requested level is not evidence about private internal reasoning.

## Codex CLI

**Officially documented.** `codex exec --json` emits JSONL and its `turn.completed.usage` fields include `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, and `reasoning_output_tokens`. These are token counters, not dollars. `model_reasoning_effort` is a CLI configuration option, but the JSONL usage event does not report the model's actual internal effort or the effective model name. ChatGPT-authenticated Codex usage can be shared with ChatGPT under applicable plans; API-key sessions bill separately. Plan allowance and reset details are shown in ChatGPT Settings → Usage, not by this adapter's `codex exec` invocation.

**Vokai support.** The adapter preserves the five reported token counters in its response. Benchmark captures add cached input, cache-write input, and reasoning output as optional fields; existing JSONL records without them remain valid. `totalTokens` remains `input_tokens + output_tokens`; reasoning output is a subset/detail of output and is not added again. Cached input is a subset/detail of input, and cache-write input is retained separately. Missing, malformed, negative, or non-integer values remain unavailable. Vokai passes a low, medium or high `model_reasoning_effort` value but does not claim that this is observed model effort. The adapter records its installed CLI version and does not invent an effective model or quota snapshot. These extra per-attempt details are not stored in the application's execution table.

## Claude Code CLI

**Officially documented.** Claude Code supports print mode with JSON output, model selection and effort levels. Claude Code on a `claude.ai` plan uses that account's subscription allowance; Console or API-key authentication follows API billing. Claude product surfaces share usage limits, and optional usage credits can continue use past plan limits with additional charges. Usage dashboards, plan limits and reset timing are account-level controls, not per-turn quota fields in the CLI result. The JSON result can report `usage` token categories and `modelUsage`; `total_cost_usd` is an estimate and is not treated as a charge here.

**Vokai support.** Session checks accept only `loggedIn: true` with `authMethod: "claude.ai"`, and the child process does not inherit API credentials. The result parser reads input, cache-creation, cache-read and output token fields, and model names from `modelUsage`. It adds cache creation and cache read to input for `inputTokens` and retains cache-read tokens separately; cache-creation tokens are also retained separately when present. `totalTokens` is input plus output. The adapter passes low, medium or high with `--effort` but that is a requested CLI setting, not independently observed reasoning effort. Quota remaining and usage-credit enablement are not available through this adapter.

## Versions and constraints

Versions are captured per attempt from the local installed CLI where the adapter exposes them. Versions observed in the existing dev evidence are Antigravity ACP 1.6.0, Codex CLI 0.177.3 and Claude Code 2.1.318; they describe those captures, not a current-version guarantee. The documented features above can require a newer release: in particular, Antigravity's ACP `/usage` addition is documented for 1.5.31. A missing field or unavailable command is recorded as unavailable rather than estimated.

These pilots use small dev samples and measure adapter responses. Token counts do not make providers comparable on their own: usage allowances, prompt caching, context size, model routing, tool policies, and plan-specific limits differ. No subscription quota is converted to a dollar amount, and reported session cost is preserved with its currency rather than treated as a charge.

## Primary documentation

- [Google Antigravity ACP](https://antigravity.google/docs/ide/extensions/acp/)
- [Google Antigravity CLI changelog](https://antigravity.google/docs/changelog/)
- [Google Antigravity model quotas](https://antigravity.google/docs/cli/commands/usage/)
- [ACP v1 prompt turn and usage updates](https://agentclientprotocol.com/protocol/v1/prompt-turn)
- [Codex non-interactive mode and JSONL](https://learn.chatgpt.com/docs/non-interactive-mode)
- [Codex CLI event and token usage types](https://github.com/openai/codex/blob/main/sdk/typescript/src/events.ts)
- [Codex plan usage and limits](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)
- [Codex with ChatGPT plans](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)
- [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference)
- [Claude Code headless mode](https://code.claude.com/docs/en/headless)
- [Claude Code authentication](https://code.claude.com/docs/en/authentication)
- [Claude Code on Claude plans](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan)
- [Claude usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)
- [Claude paid-plan usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)
