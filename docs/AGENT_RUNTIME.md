# Agent runtime

The generation and analysis workflows invoke `src/agents/runtime.ts` using versioned tasks and Zod contracts. The runtime depends on the domain `LanguageModelProvider` interface. It enforces structured results, caller cancellation, a 180-second attempt timeout, bounded retry with backoff, and separate quota, session, timeout, malformed-output and availability errors. An adapter cannot be chosen for paid inference. Alternatives are considered only when an authorized server policy names them. The current application supplies its existing selected provider only.

| Surface | Current status |
| --- | --- |
| Codex subscription | Private personal pilot with the official CLI and device-code sign-in; hosted third-party client pending OpenAI approval |
| Antigravity subscription | Existing isolated profile verified over ACP and linked from the private web pilot |

**Tus agentes** lists the catalog and manages one private slot each for Antigravity and Codex ([Codex pilot](AGENT_AUTHENTICATION.md#piloto-privado-de-codex)). With both connected, the account marked as primary runs the work. The service runs `agy acp` with the profile in a dedicated container. It accepts named vocabulary, document, meanings and translation tasks using Vokai's versioned prompts. The worker checks the owner and attachment before each call. The sole verified connection is selected automatically. An alternative requires a second implemented and explicitly authorized connection. Quota or session failure pauses a started job. Connection state and preference metadata live in PostgreSQL, and auth attempts remain in service memory.

The catalog uses Google's Antigravity press asset, the Codex application icon, Claude's official site mark and OpenCode's published logo for provider identification. Providers retain their respective trademarks.

The reader uses the persisted document analysis. Vocabulary mining, meanings, translations and validation remain distinct bounded operations. Batching and destination deduplication reuse existing contracts. Images are searched or generated through the visual service based on contextual sense. Audio and IPA remain Kokoro and the existing phonetics path. Model-supplied fields are validated before cards become visible.

To evaluate a new adapter, first verify the provider permissions and a separately authorized account, then prove one bounded task, cancellation, quota exhaustion, credential expiry and revocation. Larger latency claims require a real benchmark with the same account and runtime.

- [Authentication and subscription eligibility](AGENT_AUTHENTICATION.md)
- [Isolation and rollout requirements](AGENT_SECURITY.md)
