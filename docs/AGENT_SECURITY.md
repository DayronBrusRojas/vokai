# Agent security

## Boundaries in the current app

- Imported HTML, paragraphs and agent results are untrusted. The extractor pins approved public DNS addresses, validates redirects, caps time and size, and strips unrelated content before sending bounded text. The workflow validates structured output and exact quotes.
- Owner and job ID scope persisted analysis, generation plans, study data and review state. A revoked generation lease prevents late worker writes. Completed or paused cards remain available to the owning session. The current workspace cookie is appropriate for local or access-controlled use.
- Agent failures presented to learners and logged by the worker use a small set of messages. Database configuration, passage content and linked account credentials belong outside Git, logs and client-readable configuration.

## Connected-account rollout requirements

- Use real application identity and access control before opening writable endpoints to public users. Authenticate as the workspace before resolving a runtime connection, recording consent, using a fallback or disconnecting.
- Give each account its own execution sandbox, agent home, bounded task directory and quota. Separate it from Next.js, PostgreSQL, production source, Docker sockets, cloud metadata and other accounts. Limit CPU, memory, tasks and provider-bound egress. Keep fresh vendor-managed sessions inside the runtime boundary.
- Restrict each turn to an approved learning task and the supplied excerpt. Deny interactive tooling approvals by default in automated jobs. Exclude shell, filesystem mutations, browser access and arbitrary network tools from the learning workflow.
- Use the vendor's documented browser/device flow. Pass only provider-permitted transient authorization data, hide it from unrelated sessions and logs, reject mismatched account authorization, and expire unused attempts. Never reuse browser session material or another application's OAuth registrations.
- Where the approved flow supplies tokens to Vokai, encrypt them in a server-side secret store with per-account access and a renewal lock. Serialize refresh and revocation. Force active turns to stop on revocation and remove access without exposing or exporting the credentials.
- Measure counts and timings without logging prompts, quotes, user account identifiers, access tokens or raw provider stderr. Test denial, cancellation, account isolation and recovery before enabling a live integration.

The private pilot exercises a single explicit local trust boundary. The web container or dev server must listen only on loopback, and the runtime accepts a private service token with no direct browser access. A workspace cookie scopes the slot within that private instance. This cookie does not provide production identity. A public deployment also requires per-account sandboxing, provider-bound egress, workload quotas, and revocation verification.
