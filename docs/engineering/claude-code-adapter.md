# Claude Code adapter

2026-12-19 · Commit `8a38a51` · [`deploy/claude/`](../../deploy/claude) · Builds on the [feasibility review](reader-audit/claude.md)

**Implemented and tested with simulated CLI output and with the real CLI in an ARM64 container without a session. Not yet verified with a signed-in profile. Off by default: it stays disabled until the operator sets `VOKAI_CLAUDE_PILOT_URL`.**

## What Anthropic documents and what Vokai does

| Boundary | Vokai behaviour |
| --- | --- |
| Offering the CLI in a product requires applicable commercial terms, the unmodified binary and end-user authentication ([legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)) | Vokai never starts a Claude sign-in. `/login/start` answers 404. The operator runs `claude auth login` inside the container. Vokai only reads `claude auth status --json` |
| Subscription use and Console API billing are different ([authentication](https://code.claude.com/docs/en/authentication)) | Only `loggedIn: true` with `authMethod: "claude.ai"` counts as a session. Console or API-key auth is treated as no session. The child environment is built from scratch, so no inherited `ANTHROPIC_API_KEY` can apply |
| `--bare` skips OAuth and reads only API keys ([headless](https://code.claude.com/docs/en/headless)) | Not used |

The flags were checked against the installed CLI `claude --help`, version **2.1.318**, on 2026-12-19:

```text
claude -p --output-format json --tools "" --strict-mcp-config --disable-slash-commands \
  --safe-mode --no-session-persistence --permission-mode dontAsk --effort low|medium|high [--model sonnet|opus|fable]
```

- `--tools ""` removes every built-in tool. `--strict-mcp-config` without a config loads no MCP server. `--safe-mode` disables CLAUDE.md, skills, plugins and hooks while keeping auth and model selection; administrator policy settings still apply. `--no-session-persistence` avoids saved sessions.
- The prompt from the [registry](../../prompts/registry.mjs) is written to stdin. It never passes through a shell or an argument.
- Modes map to effort: fast → `low`, balanced → `medium`, advanced → `high`. Model aliases come from the same `--help` text. The account default is used unless the owner picks one.
- The [Dockerfile](../../deploy/claude/Dockerfile) pins `@anthropic-ai/claude-code@2.1.318`. The [Compose service](../../compose.yaml) is behind the `claude` profile and `VOKAI_CLAUDE_PILOT_URL` defaults to empty. It uses the same hardening as Codex: dropped capabilities, read-only root, a private volume, no logging and the private `agents` network only: no published ports, outbound access allowed.

## Result handling

[`readResult`](../../deploy/claude/claude.mjs) accepts one `type: "result"` envelope:

- `is_error` or a non-success subtype is classified as `quota` (usage limit), `session` (login or token messages) or `unavailable`.
- Any `permission_denials` entry or more than one turn means the answer did not come from the supplied data only. The result is `invalid`.
- The answer must parse as JSON after removing an optional code fence. The shared handler and the app then validate the task schema and the prompt trace, as for Antigravity and Codex.
- **Telemetry.** The model is read from `modelUsage` keys. Input tokens add `input_tokens`, `cache_creation_input_tokens` and `cache_read_input_tokens`. Cached input is `cache_read_input_tokens`. Output is `output_tokens`. Missing values stay missing, except that an absent cache-creation count adds 0 to the input total. `total_cost_usd` is ignored: for a subscription it is an estimate, not a charge.

Codex now also returns its effort and, when `turn.completed` carries `usage`, its token counts. Its model is still unreported, so none is stored.

## Tests

[claude-agent.test.ts](../../tests/claude-agent.test.ts): argument list without bypass flags, effort and model mapping; success envelope with telemetry; tool denial, extra turn, malformed JSON, usage limit, expired token and overload; subscription-only status; the shared handler forwarding a valid model alias and dropping an invalid one; `/login/start` absent; `/check` mapping; and an end-to-end run through `pilotLanguageModel` that stores route, effort, harness version and tokens.

## ARM64 validation · 2026-12-20

On the isolated VPS the image built from `f6e2dfc` reported ARM64. CLI 2.1.318 started. The authenticated activity endpoint returned 200, and the session check returned 401 with a session error. No inference ran. This was an isolated service, separate from the disabled production profile.

Anthropic documents [operator login](https://code.claude.com/docs/en/authentication), [print mode](https://code.claude.com/docs/en/headless) and [plan accounting](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan). Plan sign-in and a linked Console API key have different billing paths. Keep automatic paid usage off and verify the owner's entitlement before any turn. This private installation does not establish permission to distribute a hosted service.

## Pending real verification

1. Start the opt-in service on the private host and sign in as the operator:

   ```bash
   docker compose --profile claude up -d claude
   docker compose exec -it claude claude auth login
   ```

2. Add `VOKAI_CLAUDE_PILOT_URL=http://claude:3814` to `pilot.env`, which already holds the pilot origin and token that `web` and `worker` require, redeploy, then select *Comprobar sesión* in *Tus agentes*.
3. Before any learning task, confirm in the Claude account settings that usage beyond the plan (extra usage) is disabled. Vokai cannot read that setting.
4. One authorized task with a valid schema and a matching prompt trace is required before calling the integration functional. It counts against the experiment ceiling.

Unknowns include the exact CLI wording for every signed-in error, model availability, and whether successful responses always contain `modelUsage`. The ARM64 check covers startup and unauthenticated behavior only.
