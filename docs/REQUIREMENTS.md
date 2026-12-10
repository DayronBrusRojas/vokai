# Requirements

P0 is required for the hackathon MVP. P1 follows the first stable end-to-end run. P2 is post-hackathon scope.

| ID | Priority | Story and acceptance |
| --- | --- | --- |
| F1 | P0 | As a reader, submit English text or a public article URL and select a level. A supported source yields its title where available, cleaned text and stable sentence references. Missing text, an unsupported URL, blocked access or wrong language produces an actionable message. A failed URL offers paste for material the learner can use. |
| F2 | P0 | As a learner, start generation and leave progress open or reload it. The same job reports its current stage, and retries after a recoverable failure resume without duplicating cards. Empty results explain why and suggest a different passage or level. |
| F3 | P0 | Receive a usable deck. Each card has the original form, lemma, part of speech where applicable, an evidenced sense, original sentence, Spanish translation of the sense and sentence, and one translated English example. Two meanings of the same lemma can appear as distinct cards. Unsupported metadata is omitted or labeled as an estimate. |
| F4 | P0 | Play the English word, original sentence and example from the card when speech is available. Intact text and a visible unavailable state remain usable when the device lacks a suitable voice. |
| F5 | P0 | Open saved decks and edit, delete or reorder cards. Edits and order survive reload and job retries. Manual text retains a clear reference to the original evidence. |
| F6 | P0 | Start a session, reveal answers, mark recall and resume later. Persist ratings and next-due timestamps. A repeated submission of one review updates the schedule once. |
| F7 | P1 | Export a deck and import the package into Anki Desktop. Confirm correct fields, stable note IDs, media playback when files exist, and no duplicate notes on reimport. |
| F8 | P1 | Import a text-based PDF or add licensed or generated visual assets where helpful. Preserve a page reference or image credit and provide a clear failure state. |
| F9 | P1 | Demonstrate a panel using the same workflow when time and eligibility permit. Installation and available agent-callable actions are documented and shown in the demo. |
| F10 | P2 | Add EPUB, more language pairs, review statistics and advanced settings. Preserve existing decks, language codes, and review history through migration. |

## Nonfunctional acceptance

- **Reliability:** A job has durable progress, bounded retries and a terminal outcome. A restart can resume a job from a saved checkpoint. Optionally degraded media never discards valid text.
- **Quality:** For a frozen demo passage, every source quote must match the extracted text. A bilingual reviewer checks every displayed sense and translation. Bad or unsupported cards are removed before publication.
- **Access and privacy:** Enforce input limits and private deck ownership per demo session. Treat source content as data. Show what will be sent to providers. Escape rendered text and keep content and credentials out of logs.
- **Accessibility:** Complete create, edit, and review using keyboard focus on desktop and touch on mobile. Label controls, keep progress readable with assistive technology, and provide text for all speech.
- **Latency and cost:** Start with a cap of 12 cards per deck. Measure a target of 60 seconds for the prepared demo fixture before promising it. Make longer or stalled work visible and record provider usage without raw prompts.

## MVP completion

Run public URL and paste independently from a fresh session, then generate, play speech on the demo device, edit, review, and reload. Verify a blocked URL, a transient generation failure and retry, and unavailable audio. Check two senses of one lemma, provenance on every card, API key handling, and the exact public demo commit.
