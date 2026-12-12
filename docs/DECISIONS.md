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
| D31 · 2026-12-11 | Accepted | Keep imported readings independent of decks. Store source positions, occurrence-specific consultations and user-edited selections. A manual deck compiles its plan directly from the selected senses. The same study scheduler and media pipeline apply. |
| D32 · 2026-12-11 | Accepted | Enable native visual generation after the authorized ACP session returns verifiable image bytes. The installed Antigravity 1.5.28 probe produced no tool events. Preserve licensed retrieval, reviewable pending illustrations and manual replacement. |
| D33 · 2026-12-11 | Accepted | Prepare sentence translations and exact lexical alignments in the active reading window. A missing alignment falls back to the sentence, with explicit lookup available. Prepare saved senses separately and publish only on confirmation. Share prioritized Kokoro synthesis in the worker and retain compatible disk cache keys. |
| D34 · 2026-12-11 | Accepted | Make automatic deck preparation the default for explicitly submitted URLs. The worker uses the grounded analysis pipeline and retains source credits in the plan. The optional manual URL review retains D24’s confirmation and D29’s candidate controls. Documents use the existing bounded file extractor. |
| D35 · 2026-12-11 | Accepted | Report a card as established when its current scheduled review interval reaches at least 21 days. Count this from persisted scheduler state and keep it separate from saved vocabulary and review events. |
| D36 · 2026-12-11 | Accepted | Use the supplied novel covers in the founder's loopback development preview. Publish a separately credited set of covers with independently verified reuse rights. The public demo reads local assets and uses the existing scheduler with session-only example state. |
| D37 · 2026-12-12 | Accepted | Retain a primary deck per reading and record secondary associations. Add pending senses on explicit confirmation, using the destination voice and retaining existing cards. Keep progress by card and deck. Store new sense identities from lemma, grammar and contextual English gloss, preserving compatible historical identifiers. |
| D38 · 2026-12-12 | Accepted | Default to active recall with word and IPA. Play the word on entry and play word, source and example on reveal, with configurable pauses after each completed clip. Playback settings apply to existing decks and voice selection applies to new decks. |

| D39 · 2026-12-12 | Accepted | Derive the default ID for new file imports from the file bytes and format. Membership remains scoped to the workspace. An explicit copy gets a fresh ID. Keep original reading records and do not retroactively match imports without their original bytes. |
| D40 · 2026-12-12 | Accepted | Use standards-based customizable selectors in the study workspace with native fallback. Keep the shared upload picker backed by the browser file input. Preserve the current upload budget until production measurements justify changing it. |

See [design](DESIGN.md) for the naming review, [costs](COST_MODEL.md) for candidates, and [workflow](WORKFLOW.md) for implementation details.

### Phase 6.3 · Public landing production

Use the existing illustrated passage for the Stage A interaction and audio changes. The landing uses one Kokoro voice per static release, with Michael provisional pending founder listening. Generate static clips during preparation and keep model weights and generated media out of Git and the runtime server path. The first study face presents English and IPA. The answer adds the image, meaning and source context. The public review remains a demonstration backed by the domain scheduler.

The founder deferred the replacement artwork. Retain the existing illustrations for this release.

Run `npm run landing:audio` once in a clean checkout before previewing the landing. The command uses the existing Kokoro provider and FFmpeg with `libmp3lame`. Docker generates the same clips in the build stage.
