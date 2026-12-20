# Offline product path QA

20 December 2026 · Synthetic integration fixtures

## Scope

`tests/product-paths.test.ts` runs a small offline path using synthetic pasted-file and public-web markup, an in-memory PGlite database with the repository migrations, reading-position writes, owner preferences and timezone-aware study activity. It does not call external services, start Next.js, open a browser, or access a personal workspace. The existing focused suites remain the detailed coverage for file identity and decoding, Gutenberg extraction, reader settings, activity streaks, shared preference conflict handling, and study scheduling.

## Regression fixed

The reader previously marked a position as sent even on HTTP failures. It now releases the last position for the next scroll or page-hide event after a network or HTTP failure. A late failure cannot invalidate a newer save. There is no background retry loop. The SQL test also replays the same position and a delayed position from another tab. Both leave the newest citation and elapsed time unchanged. This prevents double counting retries but can omit activity from a stale tab. Exact cross-tab duration would require distinct interval identifiers.

## Verification

Run the offline path and directly related suites with:

```powershell
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/product-paths.test.ts tests/import-experience.test.ts tests/reader-settings.test.ts tests/activity.test.ts tests/shared-preferences.test.ts
npx prettier --check src/storage/readings/view.ts tests/product-paths.test.ts docs/engineering/product-paths.md
npx tsc --noEmit
```

The integration fixture uses synthetic owner and reading IDs, synthetic prose, synthetic HTML, and PGlite. It checks document and web extraction, persisted resume position, monotonic position recovery with additive active time, preference persistence across snapshot reload, and a Bogota activity date/streak. It does not emulate browser tab scheduling, real HTTP import transport, deployed PostgreSQL concurrency, external translation or audio, or the complete visual study interaction. Existing suites supply separate focused checks; these results do not establish full end-to-end behavior.
