# Connected agents

Vokai resolves reasoning through **Ajustes → Tus agentes** for document analysis, deck generation and linguistic field regeneration. Antigravity is available in the single-user private ACP pilot. Codex is available in the single-user private pilot through the official CLI and OpenAI device-code sign-in; a hosted client for other users still awaits an approved Vokai OAuth client. Claude Code and OpenCode are catalog entries pending integration.

The Codex card starts the [private pilot sign-in](AGENT_AUTHENTICATION.md#piloto-privado-de-codex). OpenAI permits managed app-server authentication for local or open-source apps and directs hosted or commercial services to their Sign in with ChatGPT partner process. After approval, the runtime must verify an eligible completion on the authorized plan before showing Connected. See [app-server authentication](https://learn.chatgpt.com/docs/app-server#auth-endpoints) and [client registration](https://developers.openai.com/siwc/request-client-id).

The ACP pilot records Vokai requests and their outcomes. The ACP `usage_update` supplies context-window occupancy and optional cumulative cost. Google reports input, output, cache and thinking counters through its separate headless interface. Vokai shows **No disponible** for token counters on the ACP pilot. [ACP prompt turn](https://agentclientprotocol.com/protocol/v1/prompt-turn#session-usage-updates) · [Antigravity headless mode](https://antigravity.google/docs/cli/headless/) · [Execution telemetry](AGENT_USAGE.md)

Kokoro synthesizes contextual pronunciation on the worker and has its own settings. The hybrid visual resolver searches licensed sources for concrete meanings and preserves a pending state for concepts without suitable media. Generative visuals require a separately verified agent capability. The editor supports reviewing and replacing media even without a connected agent.

The former local and free-tier reasoning adapters remain part of the decision history. Current installations use the [private pilot setup](AGENT_AUTHENTICATION.md#piloto-web-privado) for AI-assisted work.
