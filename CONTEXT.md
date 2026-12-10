# Project context

The founder learned English by reading Korean web novels translated into English. For each unfamiliar expression, he copied the source sentence, investigated its exact sense, translated it into Spanish, made examples, found a representative image, generated word and sentence audio, and assembled the flashcard. A chapter could mean repeating the process one hundred times.

Lemavela prepares a contextual multimedia deck from what a reader chooses. The MVP serves Spanish-speaking English learners, roughly A2–B2, from public URLs and pasted English. The UI is Spanish, deck creation is automatic, and review is practical and editable. The app retains original evidence, separates different senses of a word, and distinguishes verified lexical data from estimates. Audio is core. Use a conceptual image when it accurately clarifies the sense.

## Founder decisions

Next.js and TypeScript, PostgreSQL for the standalone app, replaceable authorized AI providers, local neural speech with a fallback, hybrid visual retrieval and generation, and a simple versioned scheduler. Start with URL and pasted text. Defer PDF, EPUB, Anki export, and video. Preserve language extensibility. The budget for additional API spend is USD 0. No paid billing. The project name and repository stay Lemavela until the founder approves a change.

## Phase 1 status

The standalone foundation provides process health, Zod contracts, a provider registry, versioned prompts, a review interval function, a first PostgreSQL migration, and a Commons search adapter. The Deska-native protocol skeleton uses a user-confirmed offer and a typed write. Keep the standalone PostgreSQL and Deska-local storage boundaries. Read the spike outcomes before making integration claims. The next product objective is a vertical slice from one source to a generated card and a persisted review.

- [Architecture](docs/ARCHITECTURE.md) and [decisions](docs/DECISIONS.md)
- [Requirements](docs/REQUIREMENTS.md), [workflow](docs/WORKFLOW.md), and [data model](docs/DATA_MODEL.md)
- [Deska](docs/DESKA_INTEGRATION.md), [AI providers](docs/AI_PROVIDERS.md), [multimedia](docs/MULTIMEDIA.md), and [cost model](docs/COST_MODEL.md)
- [Research](docs/RESEARCH.md), [roadmap](docs/ROADMAP.md), and [Deskathon](docs/HACKATHON.md)
