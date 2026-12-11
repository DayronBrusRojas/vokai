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
| D15 | Superseded | The founder originally selected Oracle VPS with Dokku. D25 selects the installed Dokploy platform. |
| D16 | Superseded | Local llama.cpp with Qwen is the first verified adapter. D17–D21 record Phase 3 phonetic, multimedia, provider and scope updates. |
| D17 | Accepted | Founder approved Kokoro perceived audio quality. Retain Kokoro CPU across four voices (`af_heart`, `am_michael`, `bf_emma`, `bm_george`) and contextual phoneme splicing for heteronyms; keep Oracle VPS benchmark open. |
| D18 | Accepted | Resolve `en-US` IPA, stress and heteronym candidates locally through `cmu-pronouncing-dictionary` (`en-US` only, never labeled `en-GB`). Keep Spanish approximations clearly labeled as approximate. |
| D19 | Superseded | Superseded by D22 (Phase 3.1 definitive hybrid visual policy). Prior Wikimedia/Wikipedia/Openverse search adapters, safety/noise blocklists, `vokai_approved_visual` cache and manual uploads remain active. |
| D20 | Superseded by D28 | Add Gemini Developer API (free tier) and OpenRouter (`:free` / `openrouter/free` only) alongside local `llama.cpp`, storing keys server-side under `APP_DATA_DIR` and honoring `VOKAI_LOCK_PROVIDER_CONFIG=1`. Local PostgreSQL requires UTF-8 encoding (`vokai` DB) to persist IPA strings. |
| D21 | Accepted | Suspend additional Deska panel/MCP work from the Phase 3 critical path while preserving `deska/spike`. Enforce SSRF-safe public HTTPS checks for arbitrary URL extraction (`VOKAI_STRICT_ARTICLE_HOSTS=1` optional). |
| D22 | Accepted | Adopt the Phase 3.1 hybrid visual generation policy: route concrete physical nouns/objects/places to licensed search (`Wikimedia Commons`, `Wikipedia`, `Openverse`, optional `Pexels`/`Pixabay`) and reserve AI generation (`local-http`, `cloudflare-workers-ai`, `huggingface-free` via independent `ImageGenerationProvider`) for verbs, actions, emotions, phrasal verbs, idioms and abstract concepts, integrated inside existing LLM enrichment. Check sense-scoped approved cache first, never assume image generation on free text LLM plans, enforce educational no-text illustration prompts, use semantic search only as faithful fallback (never labeled AI-generated), mark unmatched abstractions `pending`, and record full deck visual metrics (`USD 0`). |
| D23 | Accepted | Organize study around independent decks and use real review events for activity. Keep the existing scheduler, show its computed intervals before grading, and keep additional practice outside the schedule and activity history. Store learner display options and daily limits per deck in the current browser. |
| D24 | Accepted | Require confirmation of a persisted analysis for new URL jobs. Keep original block order and use the model for block classification and grounded vocabulary selection. Report partial or inaccessible content and offer paste. Launch no browser with user session data. Keep the 12-card limit until larger generation batches are measured. |
| D25 | Accepted | Prepare Oracle Cloud deployment with the founder's existing Dokploy service. Give web, worker, migration and PostgreSQL separate Compose services. Validate on staging before touching the VPS. |
| D26 | Superseded by D28 | Prioritize authorized Codex and Antigravity accounts via supported vendor flows with individual sessions and quotas. Keep the existing local and optional free adapters available explicitly. Only authorized server policy may select a fallback. |
| D27 | Accepted | Serve the single-user Antigravity pilot from the Vokai web manager over an isolated ACP service. Preserve the existing official profile on its original host and keep the public catalog passive until hosted authorization and identity are in place. |
| D28 | Accepted | Use a verified connected account for all reasoning and auto-select the sole available connection. Retire local and free text-provider configuration. Retain Kokoro as independent speech and reserve image generation for a connected agent with authorized visual capability. |
| D27 | Accepted | Persist the vocabulary plan and publish valid linguistic cards before multimedia. Checkpoint image and audio independently and support lease-safe pause and resume. Allow larger pasted-text requests through model-sized batches while retaining the bounded URL preview. |
| D29 · 2026-12-11 | Accepted | Supersede the 12-candidate URL cap in D24. Analyze the bounded excerpt in small batches and allow up to 100 grounded candidates. Reuse successful previews for 24 hours per workspace, URL and level, and support an explicit fresh analysis. Keep sentence evidence and classified paragraph offsets. |
| D30 · 2026-12-11 | Accepted | Store attempt-level execution metadata independently of study activity. Surface unknown token counts as unavailable. Keep the private ACP pilot and require a reviewed Sign in with ChatGPT client for a commercial or hosted Codex integration. |

See [design](DESIGN.md) for the naming review, [costs](COST_MODEL.md) for candidates, and [workflow](WORKFLOW.md) for implementation details.
