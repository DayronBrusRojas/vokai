# Provider contracts: audit and evidence

2026-12-20 · Reviewed at `3727fd55da2ef34d76de771958f718227d496569`

## Scope

This review covers Vokai's connection routing and job snapshots, the shared `/learn` contract, and the Antigravity ACP, Codex CLI and Claude Code adapters. Checks use simulated services and local unit tests only. No provider profile, agent CLI, live inference, account credential, VPS or holdout data was accessed.

## Verified behavior in the checked-out implementation

- Connection identity is a UUID tied to an operator-provisioned profile reference. Readiness requires an attached, verified and enabled connection whose service is enabled. Routes are owner scoped; task routes use a composite owner/connection constraint.
- New work follows task route, primary, then priority. Quota and session errors do not rotate an in-flight call onto another connection. Deck jobs persist connection, mode and model and pause if the pin is unavailable. Explicit resume can release an unavailable pin.
- Antigravity starts a fresh ACP session for each turn and reads `configOptions` returned by `session/new`. It can request effort only when the session offers that value. In `fast`, it selects an offered model whose name matches Gemini Flash, and refuses a known slower model when no Flash choice is offered. The returned model label and thought level are taken from ACP options.
- Codex uses `codex exec --json` with ephemeral, read-only, strict configuration and no tools. Its adapter reports usage only when the CLI supplies counters and does not claim a model because the tested CLI surface does not report one.
- Claude Code uses the CLI with tools, MCP, slash commands and session persistence disabled. Its child environment is built without API keys. Session checks accept `claude.ai` authentication only. Model aliases are constrained by the current connection catalog; usage/model metadata is kept only when reported by the CLI.
- The application checks authoritative prompt task, version, template hash and assembled hash before accepting the response. Execution telemetry stores reported non-negative integer counters and leaves unavailable counters null.

These are code-path and simulated-contract observations. They do not establish a live account's entitlement, quota, model availability, provider-side billing behavior or successful inference.

## Defect found and correction

Two workers could resolve an unpinned deck at once. `pinJob` correctly wrote only the first snapshot, but both callers returned their independently selected route. The losing worker could therefore execute one attempt on a connection/mode different from the snapshot retained for resume.

If the initial conditional update affects no row, routing now rereads the persisted pin and returns that connection, mode and model. If the persisted connection is unavailable, resolution fails with a session error. A PGlite-backed concurrent-resolution test checks that both callers receive the same winning snapshot.

## Model selection boundary

No stable Antigravity model catalog is currently exposed to the connection manager. ACP does provide per-session model options, and historical pilot observations mention `gemini-helium` and `gemini-4-hydrogen`; those observations do not prove that these IDs are valid choices in every current session or are safe to persist as a product catalog. The adapter presently selects from live ACP options for the fast preset and reports the chosen option's display name. Vokai does not offer explicit persisted Antigravity model IDs.

Codex does not report a model through the exercised `exec --json` contract, so a configurable model cannot be verified there. Claude has an explicit alias allowlist, but this review did not query the installed CLI or add aliases. No model catalog or permission was broadened, and no paid model fallback was introduced.

## Operator boundary

See [Google ACP](https://antigravity.google/docs/cli/acp/), [Codex authentication](https://developers.openai.com/codex/auth/) and [non-interactive execution](https://developers.openai.com/codex/noninteractive/), and [Claude Code authentication](https://code.claude.com/docs/en/authentication) and [legal and compliance guidance](https://code.claude.com/docs/en/legal-and-compliance). These describe vendor tools. A compatible protocol does not confer rights to redistribute account access. Restrict this setup to the operator's own permitted usage. Use an isolated login, never relay credentials, never offer a shared subscription to other users and leave paid overage disabled. See the [Claude adapter](claude-code-adapter.md) for the operator boundary and [live evidence](mining-comparison.md) for what actually ran.

## Remaining limits

- The concurrency test verifies route consistency over simulated PostgreSQL behavior; it does not test multi-host contention under production PostgreSQL load.
- Adapter child-process tests elsewhere in the suite use fake CLIs. They cannot establish current vendor CLI compatibility or real session and quota error wording.
- Telemetry counters remain provider-reported values, not independently audited billing records. Missing counters are intentionally unavailable.
- Dynamic ACP option names and values may vary by session or provider release. Persisted explicit model selection should wait for a verified catalog contract and an adapter-level check that rejects unsupported values before inference.
