# Language benchmark 2026.1

This offline benchmark supplements `pilot-v1` with passage-level translation and study-card checks. Its versioned cases live in `evals/datasets/language-2026.1.jsonl`. Eleven cases are original and five reuse text from the `pilot-dev` split. The runner opens only `pilot-dev.jsonl` to verify those references; it does not load or inspect holdout data.

## Coverage and decisions

The cases cover simple and complex translation, dialogue turns and punctuation, literary personification and underspecified ambiguity, idioms, repeated forms, polysemy, phrasal verbs, A2/B2 vocabulary labels, context-sensitive meaning, detail preservation and omission, and flashcard example quality. Each case has one or more human review questions.

The report separates three decision classes:

- **Deterministic** checks validate the benchmark record, response coverage, exact source spans, declared required translated details, forbidden additions, and explicit level labels. These checks establish only whether a response satisfies the encoded contract. Required detail phrases are authored Spanish strings, so paraphrases can fail this literal check.
- **Heuristic** checks flag meaning strings that do not contain an authored cue, missing translation text, and suspect occurrence meaning associations. They are triage signals, not semantic judgments or ground truth.
- **Human** review is required for every case. Reviewers judge semantic fidelity, fluency, ambiguity preservation, register, learner level, example usefulness, and whether authored cues accept natural alternatives. The pilot references retain their pilot provenance and are not upgraded to human labels here.

## Repeated occurrence metric

The denominator is the number of expected target occurrences across cases with an occurrence annotation. For each expected occurrence:

- **Omission** means the expected span has no prediction and there is no extra same-form prediction to explain it. A single prediction for one of two correct spans leaves one omission.
- **Wrong input association** means an extra or duplicated span contains the same form while the expected source span is absent. Reusing one span for two expected occurrences counts as one correctly matched occurrence and one wrong input association.
- **Meaning association error** means the exact expected source span is returned, but its required sense cue is absent or does not match. It is not an input-location error.

`omissionRate = omissions / expected occurrences`.
`inputAssociationErrorRate = (omissions + wrong input associations) / expected occurrences`.
`meaningAssociationErrorRate = meaning association errors / expected occurrences`.

The rates are separate and may overlap in interpretation only through the input rate including omissions; the meaning rate is counted only at correctly located spans. A missing annotation set has `null` rates rather than a zero score.

## Offline commands

Run from the repository root with Node 24:

```sh
node evals/benchmark/language-cli.ts --validate
node evals/benchmark/language-cli.ts
node evals/benchmark/language-cli.ts path/to/responses.jsonl
node --test tests/benchmark-language.test.ts
```

Response JSONL has one object per case, keyed by `caseId`; supported fields are `translation`, `targetMeaning`, `targetOccurrences` (`start`, `end`, optional `meaning`), `vocabularyLevel`, `example`, and `note`. The CLI writes JSON to stdout and creates no run artifact. Without a response path it replays the embedded controlled fixtures. It performs no inference or network access.

## Fixture replay result

Measured locally on the embedded fixtures: **16/16 responses**, with 11 original cases and 5 pilot dev references. Deterministic fixture checks pass **28/28 (100%)**; heuristic checks pass **18/18 (100%)**. The repeated-occurrence denominator is 4: **4 matched, 0 omitted, 0 wrong input associations, and 0 meaning association errors**. All **16 cases still require human review**.

These are evaluator and fixture results, not translation quality measurements. Fixtures are authored controlled examples and the cue-based scorer is intentionally limited; no model was run. Fixture counts are excluded from model standings.

## Replay boundary

All new reference labels are AI proposals. The pilot text references preserve source provenance only. A dictionary-backed IPA check or a historical rating does not promote a new label. Send only the allowlisted fields from `languageInput` for a future study. This excludes expected meanings, fixture responses and review questions. Holdout cases are outside this loader.

Each submitted row requires an ID. Submit just the ID to log an omitted response or set `rejected` to true to record a refusal. Missing records invalidate replay. Rejected content is ignored. Coverage counts rows with at least one substantive field, while each task still faces its own checks. Rejection and omission fractions use all scheduled cases. Order does not control occurrence matching. Each annotated repeated case currently has two spans. An exact span with a missing meaning raises a sense flag. Literal string tests do not adjudicate translation quality.
