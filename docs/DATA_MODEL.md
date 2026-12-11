# Conceptual data model

Use stable IDs, UTC timestamps, and BCP 47 language tags. Models below describe logical records. Phase 1 can merge related storage fields until there is a second source type or a need for distinct tables.

| Entity | Core fields and relationships |
| --- | --- |
| User | `id, nativeLanguage, targetLanguage, learnerLevel, locale`. Owns sources, decks and jobs. P0 can represent an anonymous session. |
| Language | `tag, displayName, script`. Configures segmentation, text direction and speech locale. |
| Source | `id, userId, kind, canonicalUrl?, title?, createdAt`. One source has one or more document versions. |
| Document | `id, sourceId, contentHash, targetLanguage, extractionVersion`. One document contains chapters or a single default section. |
| Chapter | `id, documentId, ordinal, title?, sentences[]`. A sentence stores stable ID, normalized text, offsets and optional page or locator. |
| Deck | `id, userId, documentId, targetLanguage, nativeLanguage, learnerLevel, title, revision`. Has many flashcards. |
| VocabularyItem | `id, language, lemma, normalizedLemma, partOfSpeech, type`. Has multiple senses, including idiomatic uses. |
| WordSense | `id, vocabularyItemId, senseKey, gloss, labels, provenance`. Many cards can link the same sense. |
| Flashcard | `id, deckId, wordSenseId, ordinal, surfaceForm, evidenceRefs, localizedFields, ipa?, tags, revision, archivedAt?`. Has examples, role-based media links and review history. |
| ExampleSentence | `id, flashcardId, targetText, translation, origin, mediaAssetId?`. Generated or user-authored. |
| MediaAsset | `id, kind, contentHash, cacheKey, mimeType, storageKey, provenance, license?, attribution?`. A card attachment records role and optional example ID. |
| Review | `id, userId, flashcardId, ratedAt, rating, dueBefore, dueAfter, schedulerVersion`. Unique event ID supports retry. Keep current due time with per-user card review state. |
| GenerationJob | `id, userId, documentId?, deckId?, status, stage, attempts, leaseUntil?, checkpointVersion, idempotencyKey, warnings, errorCode?`. Owns checkpoints and links the published result. |
| Agent connection | `provider, ownerId, name, attached, verified, lastChecked`. The private pilot has one installed profile. PostgreSQL stores the connection status. The official runtime stores its own session in the isolated account volume. |

Phase 4.2 adds optional `verbForms.past` and `verbForms.participle` to generated study cards. Old cards remain readable through the same schema. Presentation and default audio preferences are stored in the user's browser. The server continues to store the contextual evidence, attached media and dated review events.

## Invariants

- Use language, normalized lemma, and part of speech to find vocabulary candidates. Use a versioned semantic key or manually confirmed equivalence for senses. Keep uncertain matches distinct. Prevent duplicate senses within one deck while retaining supporting evidence references.
- Keep immutable extracted text per document version. Save chapter and sentence IDs plus offsets, page or locator, and a short quote snapshot on the card. Proof survives display changes and manual edits.
- Store generated fields and a user override layer with optimistic card revisions. Archive removed cards so prior reviews remain valid. Keep manual overrides during job retry.
- Reuse media by content hash or scoped cache key. Include locale, provider, voice, model, normalized input and pronunciation configuration in audio keys. Use a stable image fingerprint plus rights metadata and check access before cross-user reuse.
- Job states are `queued`, `running`, `completed`, `completed_with_warnings`, and `failed`. Persist a terminal reason for a deck with zero usable results. A unique user/idempotency key and atomic publication prevent duplicate decks.
- Store immutable review events and a versioned scheduling state with the next due time. A later FSRS adapter can evolve scheduling without rewriting events. Export versioned content with stable note IDs and a media manifest when export is enabled. Review history is optional in an export.

## Example records

```json
{
  "id": "card-01",
  "deckId": "deck-01",
  "wordSenseId": "bank-n-river-edge",
  "ordinal": 1,
  "surfaceForm": "bank",
  "lemma": "bank",
  "partOfSpeech": "noun",
  "languages": { "target": "en", "native": "es" },
  "meaning": { "gloss": "land beside a river", "translation": "orilla" },
  "evidence": {
    "documentId": "doc-01",
    "chapterId": "ch-01",
    "sentenceId": "s-04",
    "quote": "They sat on the bank and watched the river.",
    "translation": "Se sentaron en la orilla y miraron el río."
  },
  "examples": [
    { "targetText": "A heron stood on the muddy bank.", "translation": "Una garza estaba de pie en la orilla fangosa." }
  ],
  "labels": {
    "difficulty": { "value": "medium", "origin": "model_estimate", "methodVersion": "v1" },
    "cefr": { "value": null, "origin": "unknown" },
    "frequency": { "value": null, "origin": "unknown" },
    "priority": { "value": "high", "origin": "model_estimate", "methodVersion": "v1" }
  },
  "revision": 1
}
```

```json
{
  "generationJob": {
    "id": "job-01",
    "status": "completed_with_warnings",
    "stage": "assembly",
    "attempts": 2,
    "deckId": "deck-01",
    "warnings": ["IMAGE_SKIPPED"]
  },
  "review": {
    "id": "review-01",
    "flashcardId": "card-01",
    "rating": "remembered",
    "ratedAt": "2026-12-11T19:00:00Z",
    "dueAfter": "2026-12-12T19:00:00Z",
    "schedulerVersion": "fixed-demo-v1"
  }
}
```

A source-backed label carries such fields as dataset, release/version, matching lemma or sense, and reference. A model estimate carries the method and version. Word-form frequency and sense-level CEFR are different claims and should be stored and displayed accordingly.

## Phase 1 physical slice

The migration in `db/001_contextual_card.sql` stores a validated card as PostgreSQL JSONB. The primary key combines owner and card ID. The first write wins on retry, and reads validate the stored schema again. The physical slice keeps asset references rather than byte payloads. It includes visual direction, selected asset rights, audio role, voice, source offset and classification provenance. A scoped test reopens a disk-backed PostgreSQL engine and confirms a complete card and owner separation in 4.7–7.0 seconds across the final local runs. The native server, deck grouping, mutable revision history, jobs and review events still need integration.

The Deska probe keeps a narrow request/result document in `deska.storage`. A full panel should keep compatible IDs, use per-deck storage and store authorized assets in `deska.files`. Preserve provenance and versions for a later import or export.

## Phase 2 physical workflow

The second migration (`db/002_deck_workflow.sql`) adds `vokai_deck`, `vokai_review_state` and `vokai_review_event`. A deck row owns input, stage and a lease, exact passage evidence within the published card array, and the source URL where applicable. Card edits increment revisions and invalidate changed audio. Owner, deck and card identify the schedule. A review event's UUID makes retry idempotent. Clips and thumbnails are files on the shared volume, referenced by opaque asset keys and served only after verifying ownership through the deck.

## Phase 3 extensions

The third migration (`db/003_phase3_features.sql`) adds `vokai_approved_visual (owner_id, sense_id, asset, updated_at)` to reuse user-selected or approved images per linguistic sense across cards cleanly. PostgreSQL databases must use `UTF8` server encoding (verified in `scripts/migrate.ts`) so Unicode IPA glyphs (such as stress mark `ˈ`) store directly inside JSONB.

Phase 3 / 3.1 cards add:
- `phonetics`: `{ ipa, accent, spanishApprox?, syllables?, stressedSyllable?, origin, verification, variants[] }`
- `examples`: array of examples (`{ text, translation, origin }`)
- `visual`: semantic visual plan (`visualStrategy: search | generate | none`, `targetConcept`, `visualDescription`, `searchQueries[]`, `generationPrompt`, `requiredVisualElements[]`, `forbiddenAssociations[]`, `reasoning`, `confidence`)
- `imageStatus` & `imageResolution`: `attached | pending | unavailable | omitted`, plus outcome provenance (`retrieved | generated | reused | fallback_retrieved | pending | rejected | omitted`), distinguishing retrieved/fallback internet images strictly from AI-generated assets
- `visualCandidates`: up to 6 scored candidate thumbnails (`source, imageUrl, pageUrl, title, license, attribution, score`) for quick re-selection inside the editor
- `metrics` and `newCount`/`newIds` on `DeckSummary` and `DeckDetail` so progressive batch publication (`cardsCompleted`, `extractMs`, `miningMs`, `llmEnrichMs`, `translationMs`, `phoneticsMs`, `imageMs`, `audioMs`, `timeToFirstCardMs`, and `visualMetrics`: `imagesRetrieved`, `imagesGenerated`, `imagesReused`, `imagesPending`, `imagesRejected`, `visualCoverage`, `searchMs`, `generateMs`, `cacheMs`, `cacheAvoidedGenerations`, `additionalCostUsd`) and `Nuevas` vs `Por repasar` filters stay accurate across reloads.

## Phase 3.2 storage

- Migration `004_learning_activity.sql` adds deck descriptions, optional generation destinations, nullable measured review duration, and review activity indexes. Existing reviews contribute to counts, but their unrecorded duration remains unknown.
- A generation request for an existing deck keeps its own lease, source and checkpoints. Completion appends validated cards to the destination atomically, keeps cards already present for the same sense, and retains the source URL per appended card when available.
- Moving a card transfers its scheduling state and keeps prior review events attributed to their original deck. New cards lack review state. A zero-day interval represents learning or relearning. A positive interval counts as due once its due time is reached.
- Scheduling preview and persistence share `nextReview`. Current clients provide the interval they saw. The store rejects a stale preview or a card already scheduled by another session and recognizes a retry by event ID before checking the current state.
