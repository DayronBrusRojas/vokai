# Project context

The founder learned English from Korean web novels translated into English. Preparing a study card for each unfamiliar expression required identifying its exact sense, preserving the source sentence, translating it, writing examples, finding visuals and pronunciation, and assembling the card. A chapter could involve repeating this work one hundred times.

Vokai prepares a contextual multimedia deck from reading a learner chooses. The MVP serves Spanish-speaking English learners, initially A2–B2. The interface is in Spanish. Study preserves evidence and distinguishes different senses, estimated labels and missing lexical data. The founder approved Vokai in Phase 2.

## Confirmed architecture

Vokai is a standalone Next.js and TypeScript web app with UTF-8 PostgreSQL, a background generation worker, founder-approved Kokoro local speech (`en-US` and `en-GB`), CMUdict + IPA phonetics, a Phase 3.1 hybrid visual engine (meaning-first semantic classifier routing concrete items to licensed Wikimedia Commons, Wikipedia, Openverse, Pexels/Pixabay search and actions/abstracts to an independent `ImageGenerationProvider` or strict semantic fallback/`pending` without ever mislabeling web images as AI-generated, plus sense-scoped approved cache reuse), and a four-rating study scheduler. The founder's existing Oracle Cloud VPS with Dokploy remains the deployment destination, pending a VPS resource benchmark. Deska integration (`deska/spike`) is paused from the critical path in Phase 3 without deleting the prototype. Additional API spend is USD 0.

Shared voice, narration, contextual lookup and study preferences use owner-scoped PostgreSQL settings (D62). An explicit reading voice or deck playback setting takes precedence. Reader appearance stays local to the owner and browser. Existing jobs retain their synthesis inputs. [Engineering evidence](docs/engineering/shared-preferences.md)

URL extraction enforces SSRF-safe public HTTPS boundaries with optional strict host allowlists.

Phase 3.2 centers the interface on **Mazos**, focused study and activity from PostgreSQL review events. Learners can start with an empty deck, add contextual cards manually, or append an AI generation job to an existing deck. Scheduled review retains the four-rating planner. Additional practice leaves the schedule and activity history intact.

Phase 3.3 adds a confirmation step for web sources. Vokai fetches public HTTPS content, classifies usable blocks in HTML order, and shows the exact study excerpt, source credits, warnings and grounded vocabulary before generation. Pasted passages can still go directly to generation. PostgreSQL keeps the confirmed analysis so the worker can reuse its evidence and vocabulary on retry.

Phase 4 publishes validated cards before multimedia, checkpoints the plan and resources, and supports study, pause and resume during generation. Pasted text supports up to 100 requested cards through model-sized batches.

Phase 4.1 adds **Tus agentes** to the web app. The opt-in single-user Antigravity pilot connects over a private service to Google's official ACP harness and can reuse the approved profile on the same Docker host. On a public deployment the catalog shows availability but account linking stays disabled. Codex web sign-in for other users awaits an approved Vokai OAuth client; the personal deployment connects the founder's ChatGPT account through the official Codex CLI.

- [Architecture](docs/ARCHITECTURE.md), [thread-safe workflow](docs/WORKFLOW.md) and [decisions](docs/DECISIONS.md)
- [Requirements](docs/REQUIREMENTS.md), [roadmap](docs/ROADMAP.md) and [Deskathon](docs/HACKATHON.md)
- [Agent runtime](docs/AGENT_RUNTIME.md), [authentication](docs/AGENT_AUTHENTICATION.md), [multimedia](docs/MULTIMEDIA.md), and [Dokploy](docs/DOKPLOY_DEPLOYMENT.md)

Phase 4.2 makes connected agents the only reasoning path. One verified account is selected automatically. Kokoro retains standalone voice and playback settings. Study starts with the word, IPA and audio, then reveals contextual meaning, media and sentences. Linguistic metadata stays available under progressive disclosure.

Phase 4.3 adds persisted URL analysis stages, reusable reading previews, bounded candidate selection for up to 100 requested cards, and execution history in deck details and agent settings. The private Antigravity pilot remains the verified reasoning route. The Codex catalog exposes the authorization requirement for a hosted Vokai client. [Execution telemetry](docs/AGENT_USAGE.md)

Phase 4.4 analyzes longer chapters in ordered windows, publishes compact linguistic batches independently of both media queues, and stores publication milestones. Study shows an exact cited excerpt on the front and can play the word followed by that excerpt. Visual retrieval keeps relevance and license checks, and the current ACP pilot has no verified image-generation entitlement. [Chapter validation](docs/PERFORMANCE.md)

Phase 5 adds an independent reading library, a contextual reader, personal vocabulary and manual selection of senses for generation. The reader stores source coordinates and resumes in the same chapter. The authorized Antigravity pilot resolves context one citation at a time. Kokoro still handles pronunciation and PostgreSQL still records study scheduling. [Reader](docs/READER.md)

Phase 5.1 follows the visible reading position with bounded Spanish translation batches and grounded contextual alignments. A selection can reuse its prepared meaning, example and word audio. The worker checkpoints these resources separately from deck publication. [Smart Reader benchmark](docs/PERFORMANCE.md#phase-51--smart-reader)

Phase 6 adds a public landing page and a personal learning home. Learners can submit a public URL, pasted text or supported document for automatic deck preparation, use the optional grounded URL preview or study from their own reading selections. The connected agent, evidence validators, resumable worker and media policies serve both paths. [Deskathon demo](docs/HACKATHON.md) · [Validation](docs/PERFORMANCE.md#phase-6--consumer-flow)

Phase 6.1 uses overlapping covers, illustrated reading genres and a self-contained passage-to-review demonstration. Founder-provided covers remain in the loopback development preview. The public edition uses credited, redistributable material. The study image pipeline remains independent of the landing and prefers licensed retrieval for strongly confirmed physical senses. [Editorial design](docs/DESIGN.md#phase-61--biblioteca-de-mundos) · [Visual routing check](docs/MULTIMEDIA.md#phase-61--comprobación-de-rutas-visuales)

Phase 6.3 refines the public landing using the existing illustrations. The demo connects reading, word lookup, active recall and review. It serves static Kokoro clips. Replacement illustrations are deferred.

Phase 7 makes the reading, vocabulary and deck relationship explicit. A reading retains a primary deck and may link to other decks. A learner can compile saved senses into a new deck or add pending senses to an existing one. Lookup identity follows lemma, grammar and contextual gloss. Review history stays attached to each card and deck. Study defaults to active recall and plays available clips in sequence when the answer is revealed. [Reader](docs/READER.md) · [Study experience](docs/DESIGN.md#phase-7--estudio-cotidiano)

Phase 7.1 refines the internal workspace controls and reading import. File imports from this version offer existing-workspace deduplication or an explicit copy. The chapter index restores the chosen chapter, and the supported Project Gutenberg HTML structure can be extracted without a language-model call. [Compatibility and verification](docs/READER.md#fase-71--compatibilidad-de-importación)

Phase 8 adds multi-chapter web series discovery and on-demand next-chapter loading for public HTTPS novels, a bundled PostgreSQL-backed English–Spanish contextual dictionary (62,409 headwords from FreeDict+WikDict CC BY-SA 4.0 with lemmatization, phrasal-verb detection and Lesk/POS disambiguation, enabling instant lookups and deck compilation even without an external AI agent), full reader appearance controls (Papel/Claro/Sepia/Noche/OLED themes, 5 fonts, font size, brightness dimming and warm filter, column width and alignment), a self-hosted Spanish translated audiobook player (local `Xenova/opus-mt-en-es` translation cached in PostgreSQL + Kokoro v1.0 Spanish voices `ef_dora`/`em_alex`/`em_santa` with pre-buffering and auto-chapter advance), contextual double-tap word disambiguation and passage translation backed by the local neural translator or connected agent (with `Ajustes → Sentido en contexto` engine selection and sentence translation persistence for saved cards), and single-user Oracle Cloud + Dokploy personal deployment support (`VOKAI_PERSONAL_WORKSPACE_ID`). [Reader](docs/READER.md#fase-8--novelas-web-multicapítulo-diccionario-contextual-e-interfaz-de-lectura) · [Dokploy](docs/DOKPLOY_DEPLOYMENT.md)

Phase 8.1 makes this installation private. One operator-provisioned owner retains a stable workspace. Pages, media and API data require a revocable database session. The reader and Settings expose a reusable US pronunciation dictionary independent of translation. A private ARM64 or AMD64 deployment can opt into an isolated Antigravity profile on an exact HTTPS origin. Hosted ChatGPT access is still pending. [Private setup](docs/DOKPLOY_DEPLOYMENT.md#cuenta-privada)

The reader keeps private highlights, underlines, strikethroughs, notes and pen strokes per chapter. Selections use the original paragraph indices and UTF-16 offsets. The reader and audiobook skip detected introductory credits while the reading details preserve access to the original source. [Reader](docs/READER.md#anotaciones-y-consultas)
