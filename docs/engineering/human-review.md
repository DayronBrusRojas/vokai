# Blind human review import

The v2 browser export is `vokai-blind-review-v2`. Its `blindId` values are checked against the private `vokai-blind-review-key-v2` generated for the review. Import accepts a subset so an unfinished review remains useful; it rejects unknown or duplicate IDs, malformed notes, unknown criteria, and ratings outside `Correcto`, `Incorrecto`, and `Incierto`. A review marked complete must contain its four required non-IPA ratings. IPA is optional because the review page only asks for it when a card has a pronunciation.

See the [20-proposal review and occurrence investigation](review-findings.md) for the distinction between lexical validity, contextual fit, internal coherence and presentation integrity. Keep the original export with its notes unchanged and store derived findings separately.

The importer keeps blind IDs linked to experiment and provider only in its private output. The summary groups human counts by those arms and reports `Correcto / (Correcto + Incorrecto)` where decisive ratings exist. `Incierto` and unrated counts remain visible. Reviewer note text is never copied; only a note count is retained. In summary v2, `shareMarkedCorrectAmongDecisive` replaces the misleading `accuracyAmongDecisive` field. It reports a choice frequency. `contextualAccuracy` is null. Import v2 and summary v2 distinguish untouched form rows, partial reviews including note-only responses, completed rows and IDs absent from a subset. The browser export remains v2. Human results have their own `sourceKind` and are not combined with deterministic or heuristic results.

## Example

After exporting the browser review to a private file, run:

```sh
node --experimental-strip-types --disable-warning=ExperimentalWarning evals/runners/human-review-cli.ts \
  .private/review/vokai-revision.json \
  .private/review/answer-key.json \
  .private/review/import-summary.json
```

The output path must be new. The CLI refuses to replace an existing file. The input export and key are read only. `.private/` is ignored by Git; keep both inputs and the output there. The CLI prints only counts and the output path.

## Offline verification

```sh
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/human-review.test.ts
npx prettier --check evals/runners/human-review.ts evals/runners/human-review-cli.ts tests/human-review.test.ts docs/engineering/human-review.md
npx tsc --noEmit
```

These checks use synthetic in-memory ratings and do not read review exports, answer keys, evaluation corpora, or holdout data. The import and summary are offline and do not invoke a model or alter existing evaluations or corpus files.
