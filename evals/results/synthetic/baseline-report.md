# Vokai Evals Report — `synthetic-offline-baseline-v1`

> **Notice:** SYNTHETIC OFFLINE FIXTURE: validates evaluator metrics and rejection logic only; does NOT measure real Antigravity or model accuracy.

## Run Trace

- **Source kind:** `synthetic_offline_fixture`
- **Date:** `2026-12-18T22:07:35.827Z`
- **Git commit:** `3ee1ccc2d6909e0049a2502764353b8e3c23c6a2` (dirty: `true`)
- **Dataset:** `pilot-v1` (`f0b58ad319a84b0c…`, 40 cases)
- **Rubric version:** `v1`
- **Provider / Model:** `synthetic-offline-fixture` / `unavailable`
- **Prompt:** `combined` @ `v2`
- **Template hash:** `4b34e833e6aae8cf…`
- **Assembled hash:** `23838f4d10559b94…`

## Label Review Status Breakdown

- `ai_proposed`: **31**
- `source_verified`: **6**
- `pending_review`: **3**
- Unpublished / rejected candidates: **4** / 40
- Cases still requiring human judgment: **40** / 40

## Deterministic Integrity Metrics

- **structuralValidity:** `0.9250` (37/40, missing: 1, deterministic) — Structurally valid responses over all requested cases (unpublished count in denominator).
- **citationIntegrity:** `0.9744` (38/39, missing: 1, deterministic) — Exact source-excerpt matches over cases providing citedEvidence.
- **offsetAccuracy:** `0.9744` (38/39, missing: 1, deterministic) — Exact UTF-16 target offsets over cases providing targetOffset.
- **candidateIdentityIntegrity:** `0.5000` (1/2, missing: 38, deterministic) — Unique authorized candidate associations over batched raw responses.
- **duplicateRate:** `0.0250` (1/40, missing: 0, deterministic) — Cases impacted by duplicate candidate IDs over all evaluated cases.
- **rejectionRate:** `0.1000` (4/40, missing: 0, deterministic) — Unpublished or rejected candidates over all requested cases.
- **phrasalParticleRetention:** `0.8333` (5/6, missing: 34, deterministic) — Phrasal-verb examples preserving required particle(s).

## Linguistic Quality Metrics

- **contextualSenseMatchTriage:** `0.9250` (37/40, missing: 2, heuristic_triage) — Synonym/stem list match only; NOT proof of semantic fidelity without human review.
- **knownBadTranslationRate:** `0.0250` (1/40, missing: 2, heuristic_triage) — Known incorrect senses or untranslated echoes detected deterministically.
- **translationFidelityRubric:** `1.0000` (3/3, missing: 37, rubric) — Mean rubric score (0-2) across rated cases only; null when unrated.
- **exampleCoherenceRubric:** `0.6667` (2/3, missing: 37, rubric) — Mean rubric score (0-2) for gloss-to-example coherence; null when unrated.
- **naturalnessRubric:** `1.3333` (4/3, missing: 37, rubric) — Mean rubric score (0-2) for Spanish naturalness; null when unrated.
- **contextualPronunciationAccuracy:** `0.8333` (5/6, missing: 0, deterministic) — Exact CMUdict entryKey/IPA match across cases with expectedPronunciation.
- **ambiguityHandlingRate:** `0.3333` (1/3, missing: 0, heuristic_triage) — Ambiguous cases explicitly flagged cautious instead of overconfident.

## Operational Metrics

- **requestsPerJob:** `39.0000` (39/1, missing: 1, operational) — Total reported provider requests across the evaluated run.
- **usefulCardsPerRequest:** `0.8718` (34/39, missing: 1, operational) — Published non-rejected cards passing automated triage per provider request.
- **repairStructuralSuccessRate:** `0.0000` (0/1, missing: 1, operational) — Repairs passing structural checks over repairs attempted.
- **repairSemanticSuccessRate:** `n/a` (0/0, missing: 40, operational) — Semantically verified successful repairs; null when semantic repair review is absent.
- **meanLatencyMs:** `1230.7692` (48000/39, missing: 1, operational) — Mean latency (ms) over cases with measured duration.
- **verifiedTotalTokens:** `n/a` (0/0, missing: 40, operational) — Provider-reported total tokens only; stays null when tokenSource is unavailable (e.g. ACP).

## Rejection Reasons

- `schema_invalid`: **2**
- `unhandled_ambiguity`: **2**
- `known_bad_translation`: **1**
- `missing_phrasal_particle`: **1**
- `citation_mismatch`: **1**
- `offset_mismatch`: **1**
- `duplicate_candidate_id`: **1**
- `missing_response`: **1**
- `wrong_pronunciation`: **1**

## Failing or Flagged Cases

| Case | Split | Category | Published | Reasons | Sense |
| --- | --- | --- | --- | --- | --- |
| `dev-poly-02` | dev | polysemy | true | known_bad_translation | known_bad |
| `dev-phr-01` | dev | phrasal_verb | true | missing_phrasal_particle | acceptable |
| `dev-hom-02` | dev | homograph | false | citation_mismatch, offset_mismatch | acceptable |
| `dev-het-01` | dev | heteronym | false | duplicate_candidate_id, schema_invalid | missing |
| `dev-ctx-01` | dev | contextual_vocabulary | false | schema_invalid | acceptable |
| `dev-amb-01` | dev | ambiguous | true | unhandled_ambiguity | acceptable |
| `hold-poly-03` | holdout | polysemy | false | missing_response | missing |
| `hold-het-01` | holdout | heteronym | true | wrong_pronunciation | acceptable |
| `hold-amb-01` | holdout | ambiguous | true | unhandled_ambiguity | acceptable |
