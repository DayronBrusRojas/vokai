# Decisions

| ID · 2026-12-10 | Status | Decision and consequence |
| --- | --- | --- |
| D01 | Superseded | Lemavela was the working name through Phase 1. D14 records the founder-approved rename. |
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
| D12 | Accepted | Start with a simple, versioned review scheduler with four ratings exposed in the Phase 2 UI. Defer Anki export until standalone MVP works. |
| D13 | Superseded | Phase 1 naming, hosting and provider research. D14–D16 establish Phase 2 decisions and open checks. |
| D14 | Accepted | Rename Lemavela to Vokai under the same GitHub repository ID. Standalone web is primary and Deska is a complementary integration. |
| D15 | Accepted | Use the founder’s existing Oracle VPS with Dokku and PostgreSQL. Validate locally first. Compare VPS and local media costs only after the VPS benchmark. |
| D16 | Superseded | Local llama.cpp with Qwen is the first verified adapter. D17–D21 record Phase 3 phonetic, multimedia, provider and scope updates. |
| D17 | Accepted | Founder approved Kokoro perceived audio quality. Retain Kokoro CPU across four voices (`af_heart`, `am_michael`, `bf_emma`, `bm_george`) and contextual phoneme splicing for heteronyms; keep Oracle VPS benchmark open. |
| D18 | Accepted | Resolve `en-US` IPA, stress and heteronym candidates locally through `cmu-pronouncing-dictionary` (`en-US` only, never labeled `en-GB`). Keep Spanish approximations clearly labeled as approximate. |
| D19 | Accepted | Retrieve conceptual images from Wikimedia Commons (`filetype:bitmap`), Wikipedia PageImages and Openverse (3.5 s timeout + 60 s 504 breaker) using conservative title/metadata scoring, safety filtering, `vokai_approved_visual` reuse, optional Vision checks and user uploads. Never fill unrelated images. |
| D20 | Accepted | Add Gemini Developer API (free tier) and OpenRouter (`:free` / `openrouter/free` only) alongside local `llama.cpp`, storing keys server-side under `APP_DATA_DIR` and honoring `VOKAI_LOCK_PROVIDER_CONFIG=1`. Local PostgreSQL requires UTF-8 encoding (`vokai` DB) to persist IPA strings. |
| D21 | Accepted | Suspend additional Deska panel/MCP work from the Phase 3 critical path while preserving `deska/spike`. Enforce SSRF-safe public HTTPS checks for arbitrary URL extraction (`VOKAI_STRICT_ARTICLE_HOSTS=1` optional). |

See [design](DESIGN.md) for the naming review, [costs](COST_MODEL.md) for candidates, and [workflow](WORKFLOW.md) for implementation details.
