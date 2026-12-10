# Decisions

| ID · 2026-12-10 | Status | Decision and consequence |
| --- | --- | --- |
| D01 | Interim | Keep Lemavela and `lemavela` in use. Review 20 candidates and wait for founder approval before any rename. |
| D02 | Accepted | Start with Spanish UI, English learning from Spanish, paste and supported public URLs, deck editing and study. PDF and EPUB follow later. |
| D03 | Accepted | Preserve contextual senses, original evidence and origin on every lexical label. Unknown data stays unknown. |
| D04 | Superseded | Phase 0 proposed React/Vite, SQLite and a worker. D08 sets framework and persistence. Bounded durable jobs remain the target. |
| D05 | Superseded | Phase 0 proposed browser speech as primary. D10 promotes local neural audio and retains browser speech as a fallback. |
| D06 | Accepted | Keep noon Peru as an internal cutoff, one hour before the official event deadline. |
| D07 | Accepted | Use original or rights-cleared material in the demo and keep learner passages out of the repo and logs. |
| D08 | Accepted | Next.js App Router, TypeScript and PostgreSQL for standalone. Test migrations with local PGlite, then validate a native PostgreSQL connection before deployment. Consider OCI as compute only. |
| D09 | Accepted | Adapt providers based on capability and billing mode. USD 0 additional spend. Prefer a current authorized Deska task or a confirmed standalone free tier. Document a contract-preserving manual bridge while live panel validation is pending. |
| D10 | Accepted | Prioritize Kokoro CPU for local WAVs and concept-focused images through reuse, licensed retrieval, eligible generation, or manual replacement. Keep Web Speech as an explicitly degraded fallback. |
| D11 | Accepted | Investigate Deska in parallel from Phase 1. Keep its network-free agent panel and standalone app separately deployable. Store panel data locally through the SDK. |
| D12 | Accepted | Start with a simple, versioned two-rating review scheduler. Defer Anki export until standalone MVP works. |
| D13 | Pending | Name approval, deployment and native PostgreSQL acceptance, first standalone model credentials, final lexical sources, accent presets, pronunciation and visual acceptance thresholds, and panel installation. |

See [design](DESIGN.md) for the naming review, [costs](COST_MODEL.md) for candidates, and [workflow](WORKFLOW.md) for implementation details.
