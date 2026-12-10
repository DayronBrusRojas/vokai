# Generation workflow

The orchestrator advances deterministic stages and calls language models for decisions that need context. Models propose typed content. The worker validates claims against evidence and owns job and deck writes. Agents cannot expand the allowed tool set based on text they read.

```mermaid
flowchart TD
  A[Content Extraction] --> B[Language Analysis]
  B --> C[Vocabulary Selection]
  C --> D[Contextual Disambiguation]
  D --> E[Example Generation]
  D --> F[Pedagogical Classification]
  E --> G[Visual Asset Retrieval]
  E --> H[Audio Generation]
  F --> I[Quality Assurance]
  G --> I
  H --> I
  I -->|Valid cards| J[Deck Assembly]
  I -->|Repair budget available| D
  I -->|No valid cards| N[Needs a new passage or level]
```

| Component and responsibility | Typed inputs → outputs | Tools and decisions | Failure and fallback |
| --- | --- | --- | --- |
| 1. Content Extraction | `SourceInput → Passage{documentId, title, languageHint, sentences[]}` | Deterministic text normalization or public HTML parser. Keep stable sentence IDs and offsets. Later parsers keep page or chapter references. | Timeout, access denied, oversized or empty extraction yields a typed error. Offer paste. |
| 2. Language Analysis | `Passage → Analysis{language, sentenceRefs[], candidates[]}` | Code segments sentences and detects language. A structured model proposes spans, lemmas, parts of speech, and multiword units. Reject out-of-range evidence. | If detection is uncertain, report unsupported or insufficient input. Retry malformed output once within the job budget. |
| 3. Vocabulary Selection | `Analysis + learnerLevel + cap → SelectedCandidate[]` | Agent ranks useful expressions by level, context, and reading value. Code enforces a cap, removes exact repeated spans, and preserves potentially distinct uses. | Drop invalid candidates. Return an empty outcome if the fixture cannot support useful selections. |
| 4. Contextual Disambiguation | `SelectedCandidate[] + surroundingSentences → ResolvedSense[]` | Agent compares plausible meanings, returns the contextual gloss, Spanish equivalent, part of speech and cited sentence IDs, and can abstain. Code confirms the quoted text. | Expand context within the allowed passage window once or omit unresolved senses. |
| 5. Example Generation | `ResolvedSense[] → ExampleSet[]` | Agent writes a natural English example at the learner's level, translates it and checks the original sentence translation. | Retry schema errors once. Omit a candidate that cannot meet core text requirements. |
| 6. Pedagogical Classification | `ResolvedSense[] + learnerLevel + optional lexicon → LabelSet[]` | Code resolves vetted source matches. Agent can estimate difficulty or CEFR and explain the evidence. Keep frequency null when unavailable. | Emit source-backed, estimated or unknown fields independently. |
| 7. Visual Asset Retrieval | `ResolvedSense[] + ExampleSet[] → VisualResult[]` | Optional agent decides whether an image clarifies the sense and proposes a query or prompt. Code searches or generates within a budget and validates media and attribution. | Skip abstract senses, ambiguous results, uncertain licensing and provider errors. |
| 8. Audio Generation | `ResolvedSense[] + ExampleSet[] + voiceProfile → SpeechResult[]` | Code prepares word, original sentence and examples for browser playback. Optional TTS adapter caches audio by locale, voice, normalized text and pronunciation settings. | For TTS failure use browser playback where available. Otherwise retain readable text and mark audio unavailable. |
| 9. Quality Assurance | `EnrichedCandidate[] → QAReport{valid, repairable, rejected, warnings}` | Code validates schemas, quote offsets, distinct senses and asset references. A bounded language check reviews ambiguity, Spanish naturalness and example fidelity. | Re-run only repairable candidates within a fixed budget. Publish only validated cards and report omitted counts. |
| 10. Deck Assembly | `QAReport + jobId → DeckResult{deckId, cardIds, warnings}` | Code deduplicates canonical senses, assigns source order, links refs and writes deck and job state atomically. | Retry an idempotent transaction. Never replace manual edits or reviews. |

Combine adjacent language steps into one provider call where schema quality and observability remain adequate. Validate shape at every boundary. A replay consumes the saved stage output unless its version is explicitly invalidated. Show a stage label and completed work where countable, and preserve warning details with the finished deck.
