# Requirements

| Priority | User outcome and acceptance |
| --- | --- |
| P0 | A Spanish-speaking learner starts from a landing page and requests an automatically prepared deck from English text, a supported document or a public HTTPS URL. An inaccessible site offers paste. |
| P0 | Automatic URL jobs confirm access and grounded evidence before publishing. Learners can opt into manual review with source credits, excerpt counts, exact evidence and coverage limits. |
| P1 | Learners can exclude candidates and add the remaining contextual senses to an existing deck. A completed analysis can be reused by the generation worker without refetching the page or mining the excerpt again. |
| P0 | A job yields an editable deck with exact original evidence, two distinguishable senses if applicable, natural Spanish translation and examples. Reload retains the result. Retry produces no duplicate deck. |
| P0 | The original word, source sentence and example include contextual IPA (`en-US` CMUdict or `en-GB` fallback), optional Spanish approximation, verified audio playback with accent/speed controls, and explicit device-voice fallback when valid neural audio is unavailable. |
| P0 | Hybrid conceptual images (Wikimedia Commons, Wikipedia, Openverse) represent contextual meanings with license/attribution, approved reuse, search/select/regenerate/upload/remove controls, and clean absence when relevance or safety fails. |
| P0 | Learners can edit any card field, delete or reorder cards, delete decks, reveal answers with keyboard shortcuts (`Espacio`, `1`–`4`, `A`/`S`/`E`), configure front/back card density, and persist four-rating reviews across reload. |
| P1 | Filter cards by difficulty, frequency or image status; regenerate individual card fields or media; connect and verify a reasoning agent in Ajustes. |
| P1 | Preserve `deska/spike` while suspending further Deska panel/MCP work from the standalone critical path. |
| P1 | Manage the isolated Antigravity pilot in Ajustes, verify the active profile, use the sole verified account for new learning jobs, and use Google consent from the browser when a fresh login is needed. The public catalog labels integrations awaiting approval. |
| P1 | Show actual reading and generation stages, reuse analysis evidence and report workspace-scoped agent usage. Label unavailable provider counters and preserve review state during interruption. |
| P1 | Import public reading pages, pasted text and supported TXT, DOCX, EPUB or text PDFs into an independent library. Resume at the saved citation and select words or expressions for a contextual deck. Keep reader data scoped to the workspace. |
| P2 | Export to Anki after the functional MVP. Add later languages, broader scheduling and optional video extensions after the core flow. |

The MVP uses keyboard-accessible Spanish UI and supports mobile-sized layout. The target demo needs one complete story from real passage to review, including a source grounded gloss, natural translations, reviewed WAV playback and a visually appropriate image. Verify that transient failures and a restart preserve state, an image with uncertain rights stays out, and an incompatible or metered provider is never selected implicitly. Authentication and server resource limits must precede a public write endpoint. The app must operate within USD 0 additional API spend.

Study uses an English prompt before reveal, with an optional visual hint. The answer presents contextual Spanish meaning, visual evidence and optional linguistic details. The scheduler remains the source of all four rating intervals.

Phase 7 acceptance includes a visible destination for saved vocabulary, reusing the primary deck by default, and appending pending senses without replacing existing cards or reviews. Repeated selections of a sense reuse its membership. Polysemy and grammatical category remain distinguishable. The default front presents the word and IPA, and the answer sequences available audio from the word to the cited sentence and the example.

Personal deployment requires sign-in on every device, no self-registration, owner-scoped media and API access, and logout that revokes the session. A learner can compare US pronunciations independently of a translation and play individual variants from the reader.
