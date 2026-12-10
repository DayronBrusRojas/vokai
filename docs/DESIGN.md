# Design direction

## Identity

- **Commercial name:** Lemavela
- **Repository:** `lemavela`
- **English tagline:** From reading to study-ready decks.
- **Spanish tagline:** De la lectura a tarjetas listas para estudiar.
- **GitHub description:** Turn English reading into contextual, editable vocabulary decks for Spanish speakers.
- **Value proposition:** Bring a passage and start studying a deck built from words and meanings found in it.
- **Voice:** Calm, direct and encouraging. Use familiar study terms. Explain uncertain content and recovery actions in plain language.
- **Visual direction:** Quiet editorial typography for passages, readable interface labels, warm neutral surfaces with a restrained ink-blue accent, and clear focus and status states. Give the word, original sentence and playback controls the most space. Use a single responsive column on small screens and an optional evidence pane on wider screens. Support reduced motion, strong contrast and repeated sessions with stable keyboard and touch controls.

## Naming evaluation

These twelve candidates were generated for the project. Judgments consider pronunciation in Spanish and English, connection to the experience, and fit as a repository slug.

| Candidate | Fit and trade-off |
| --- | --- |
| **Lemavela** | Lemma plus a sail guiding the reader through a passage. Clear vowels and distinctive enough to introduce with a tagline. |
| Lemafolio | Headwords and pages are immediately legible, but the name reads more like a notebook. |
| Glosavela | Links a gloss to reading progress, but the opening cluster is less approachable. |
| Frasolio | Suggests a folio of phrases. Understates single-word vocabulary. |
| Vogaluz | Suggests vowels and clarity. The multilingual wordplay takes explaining. |
| Trazalema | Suggests tracing vocabulary back to its source. More technical to say and spell. |
| Releora | Suggests rereading. English vowel stress is ambiguous. |
| Paginexo | Links a page and its context. The consonant sequence is less fluid. |
| Leetinta | Brings together reading and ink. An English reader might say “leet.” |
| Lemoruta | Connects vocabulary with a learning path. The name feels more like a course. |
| Nidalema | Suggests a home for vocabulary. The reading connection is subtle. |
| Sonafolio | Connects audio and pages. Emphasizes sound over the complete study loop. |

Public checks on 2026-12-10 for Lemavela, Lemafolio and Glosavela found no exact-name product in the searches reviewed. GitHub's public repository search returned zero matches for [Lemavela](https://github.com/search?q=lemavela+in%3Aname&type=repositories), [Lemafolio](https://github.com/search?q=lemafolio+in%3Aname&type=repositories) and [Glosavela](https://github.com/search?q=glosavela+in%3Aname&type=repositories). Unauthenticated lookups in the expected owner namespace returned HTTP 404. This check is limited to public visibility. Trademark and domain availability remain unverified.

## Screens

| Screen | Purpose and essential controls |
| --- | --- |
| Dashboard | Start a deck or resume the most recent review. Surface pending jobs and current due count. |
| Create deck | Choose paste or URL, set learner level and submit. Show the initial language pair plainly. |
| Generation progress | Show the current stage, retained progress, usable warnings and retry if appropriate. |
| Library | Find recent decks, see the source and review count, and open or rename a deck. |
| Card editor | Compare a generated meaning with its source, edit fields, delete or reorder, and replay audio. |
| Study session | Present one prompt, reveal context and translation, then rate recall. Keep playback and keyboard shortcuts easy to discover. |
| Statistics | Later show reviewed and due counts and recent study activity without interfering with the session. |
| Settings | Later configure languages, voice, accessibility and review preferences. Keep sensible defaults on the main flow. |
