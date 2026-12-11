# Project context

The founder learned English from Korean web novels translated into English. Preparing a study card for each unfamiliar expression required identifying its exact sense, preserving the source sentence, translating it, writing examples, finding visuals and pronunciation, and assembling the card. A chapter could involve repeating this work one hundred times.

Vokai prepares a contextual multimedia deck from reading a learner chooses. The MVP serves Spanish-speaking English learners, initially A2–B2. The interface is in Spanish. Study preserves evidence and distinguishes different senses, estimated labels and missing lexical data. The founder approved Vokai in Phase 2.

## Confirmed architecture

Vokai is a standalone Next.js and TypeScript web app with UTF-8 PostgreSQL, a background generation worker, founder-approved Kokoro local speech (`en-US` and `en-GB`), CMUdict + IPA phonetics, a Phase 3.1 hybrid visual engine (meaning-first semantic classifier routing concrete items to licensed Wikimedia Commons, Wikipedia, Openverse, Pexels/Pixabay search and actions/abstracts to an independent `ImageGenerationProvider` or strict semantic fallback/`pending` without ever mislabeling web images as AI-generated, plus sense-scoped approved cache reuse), and a four-rating study scheduler. The founder's existing Oracle Cloud VPS with Dokku remains the deployment destination, pending a VPS resource benchmark. Deska integration (`deska/spike`) is paused from the critical path in Phase 3 without deleting the prototype. Additional API spend is USD 0.

The app supports local `llama.cpp` (`Qwen3-4B-Instruct-2507`), Gemini Developer API (free tier without billing, including optional visual suitability verification), and OpenRouter strictly scoped to `:free` / `openrouter/free` models. Language free plans never implicitly assume or bill AI image generation. URL extraction enforces SSRF-safe public HTTPS boundaries with optional strict host allowlists.

Phase 3.2 centers the interface on **Mazos**, focused study and activity from PostgreSQL review events. Learners can start with an empty deck, add contextual cards manually, or append an AI generation job to an existing deck. Scheduled review retains the four-rating planner. Additional practice leaves the schedule and activity history intact.

Phase 3.3 adds a confirmation step for web sources. Vokai fetches public HTTPS content, classifies usable blocks in HTML order, and shows the exact study excerpt, source credits, warnings and grounded vocabulary before generation. Pasted passages can still go directly to generation. PostgreSQL keeps the confirmed analysis so the worker can reuse its evidence and vocabulary on retry.

- [Architecture](docs/ARCHITECTURE.md), [thread-safe workflow](docs/WORKFLOW.md) and [decisions](docs/DECISIONS.md)
- [Requirements](docs/REQUIREMENTS.md), [roadmap](docs/ROADMAP.md) and [Deskathon](docs/HACKATHON.md)
- [AI providers](docs/AI_PROVIDERS.md), [multimedia](docs/MULTIMEDIA.md), and [Deska](docs/DESKA_INTEGRATION.md)
