# Cost and infrastructure

**Maximum additional API spend: USD 0.** Phase 1 made no billable API calls and created no cloud resources. Current source pages checked 2026-12-10. Eligibility depends on model, region, account, and quotas. Verify current conditions before activation and keep billing disabled.

| Candidate | Role and constraint |
| --- | --- |
| Local PostgreSQL | Preferred dev server. Runs on Windows or through Docker when available. Keep data on a durable volume and separate working credentials from Git. PGlite already verifies the schema and disk persistence without a server. |
| [Neon Free](https://neon.com/pricing) / [Supabase Free](https://supabase.com/pricing) | Candidate managed PostgreSQL. Watch storage, connections, suspension/scale-to-zero, egress and backup behavior. Supabase free projects can pause. Do a cold-start check before the demo. |
| [OCI Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | Candidate VM host for an independently installed PostgreSQL and long-running worker, with durable boot/block volume when eligible. Check home-region capacity, idle reclamation, signup requirements and volume quotas. Autonomous Oracle Database is a separate database and does not implement this application's PostgreSQL adapter. |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Candidate host for Next.js if use qualifies. Keep media and jobs off ephemeral function storage. Confirm execution duration and plan usage terms. |
| Local media / [R2](https://developers.cloudflare.com/r2/pricing/) | Local durable directory first. Consider a managed service only if its activation and usage can stay under the budget without paid billing. No bucket created. |
| [Gemini Developer API](https://ai.google.dev/gemini-api/docs/pricing), [OpenRouter free models](https://openrouter.ai/collections/free-models/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) | Developers can evaluate eligible free models within rate and policy limits. Explicitly pin the free model and enforce request budgets. Skip model routes that require deposits, paid activation or metered fallback. |
| Existing authorized Deska task | Uses the person's already-authorized agent plan allowance under provider terms. Keep scope and consent visible. No credential sharing. |
| Kokoro and self-contained artifacts | No per-call API cost. Local disk, CPU, RAM and first model download are material; use cache and bounded concurrency. |
| Openverse / Wikimedia | Public APIs subject to fair-use limits. Cache attribution and result fingerprints. Verify rights per source. |

Disable metered fallbacks. Cap each run at 12 cards, start visual search at one primary plus up to three alternatives, cap retries and avoid unnecessary text transfers. Report observed latency and disk usage separately from spend. Plan the live demo around existing local hardware. Cloud services are optional candidates only.
