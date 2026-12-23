# Engineering Evidence

This directory documents verifiable engineering improvements to Vokai's reading-to-flashcard pipeline, starting from baseline commit `3ee1ccc`.

Every report separates **verified behavior**, **synthetic offline validation**, and **pending live experiments** so developers, reviewers, and researchers can reproduce claims without guessing.

[Vokai Language Benchmark · 2026 Edition](../benchmark/2026/README.md) publishes all verified tables, **11 reproducible SVG charts**, per-call metadata, token counters (`counters.json`), controlled deck runs, and request accounting. See the [complete experimental evidence matrix and protocol](../benchmark/README.md).

Start with the [offline walkthrough, native database check and evidence matrix](release-replay.md).

## Maintainability and modularization · 2026-12-20

- [Maintainability audit and modularization (D69)](maintainability-refactoring.md): before/after metrics, cohesive decomposition of `src/workflow/generate.ts`, `src/storage/decks.ts`, `src/domain/visuals.ts`, `src/domain/phonetics.ts`, elimination of all three backend circular dependencies, thinned vocabulary route handler, native PostgreSQL 17.9 verification, and characterization tests (PR #6 merged into `main`).

## Live results and release · 2026-12-20

- [Functional validation](functional-validation.md) covers the deployed reading, deck, review, pause and resume paths, 17 app attempts and the conservative global ledger.
- [Effort comparison](effort-comparison.md) includes all three modes, 12 real requests and 48 entries, including the eight earlier requests below.
- [H03 occurrence ablation](occurrence-ablation.md) compares two new live batches on the same reported model, replays duplicate repair and tests the draft mining contract offline.

- [Live provider comparison and reasoning-effort ablation](provider-comparison.md): 8 real requests on Antigravity and Codex, offline validator ablation, the heteronym contract limitation and the blind review sheet.
- [Release and deployment](release-deployment.md): backup and isolated restore, migrations rehearsed on real data, ARM64 container checks and post-deploy verification.

## Multi-provider agents · 2026-12-19

- [Agent connections, routing and job snapshots](agent-connections.md): connection identity, single primary, per-task routes, pinned jobs, execution telemetry and the Agent Manager browser check.
- [Claude Code adapter](claude-code-adapter.md): operator sign-in, subscription-only sessions, text-only turns and the pending real verification.
- [Live evaluation guard and provider comparison](live-evaluation.md): exact trace checks, the shared request ledger, the three-provider plan and the experiment register. See the later results above for executed arms.

## Shared preferences · 2026-12-19

[Preference resolution, consistency and audio compatibility](shared-preferences.md) records the first implementation after the audit, including the browser exercise, concurrent PostgreSQL writes and the limits of the media simulation.

## Reader audit · 2026-12-19

The [founder review and implementation matrix in Spanish](reader-audit/plan.md) covers `69a9c57`. It separates offline findings from proposed changes. No live inference or deployment was performed.

- [Preference ownership and offline voice reproduction](reader-audit/preferences.md)
- [Connection limits, authorization, routing and recovery](reader-audit/connections.md)
- [Claude Code feasibility and official authentication boundaries](reader-audit/claude.md)
- [Experiment history, capture gaps and proposed comparison](reader-audit/experiments.md)

## Index

| Report | Scope | Status |
| --- | --- | --- |
| [Prompt Traceability (H04)](prompt-traceability.md) | Authoritative prompt registry, SHA-256 template/assembled hashes, per-attempt concurrency isolation, and offline server testing | Implemented & regression-tested |
| [Atomic Candidate Association (H01)](atomic-candidate-association.md) | Atomic pairing of meanings and translations, duplicate/unknown ID rejection, and cache-vs-fresh isolation | Implemented & regression-tested |
| [Contextual Occurrence Identity (H02)](contextual-occurrence-identity.md) | Sentence-local vs document-absolute UTF-16 coordinates, Unicode/emoji/apostrophe handling, sibling-masked heteronym disambiguation, and pedagogical deduplication | Implemented & regression-tested |
| [Semantic Evaluation (Vokai Evals)](semantic-evaluation.md) | Offline-first TypeScript eval framework, 40-case `pilot-v1` corpus (20 dev / 20 holdout), rubric `v1`, formal metrics, and synthetic fixture results | Implemented (synthetic fixtures verified) |
| [Partial Media Recovery (H05)](partial-media-recovery.md) | Honest 7-state recovery metadata inside `mediaCheckpoint`, clip-only audio resume, bounded backoff, optional/no-match image distinction, and PGlite lease/edit safety | Implemented & regression-tested (PGlite) |
| [Native worker coordination](../../scripts/test-postgres.ts) | Competing claims with a locked row, lease expiry, stale-worker rejection, checkpoint recovery and delayed append publication | Isolated PostgreSQL 17.9 |
| [Offline passage-to-review replay](release-replay.md) | Reference provider, grounded card, dictionary lookup and persisted review event | Scripted CLI with PGlite |
| [Typed Error Propagation and Retry Policies (H06)](error-propagation-and-retries.md) | 11-category taxonomy, cause-preserving errors, HTML 502 vs invalid JSON, timeout vs cancel, provider vs Vokai session boundary, `db/025_error_kind.sql`, and API status mapping | Implemented & regression-tested (PGlite) |
| [Experimental Pilot & Next Steps](experimental-pilot.md) | Budget-capped live capture runner (`12/52` cap, real `combinedOutputSchema`, persistent ledger), `vocabulary@v2` vs `v3` draft design, repair strategy analysis (A/B/C), and current live-pilot blocker | Historical design, superseded by [live runs](live-evaluation.md#experiment-register) |

## Release candidate · 2026-12-20

| Question | Inspect | Reproduce |
| --- | --- | --- |
| How does a word become a card? | [Architecture](../ARCHITECTURE.md) · [generator](../../src/workflow/generate.ts) · [reader paths](product-paths.md) | `npm run demo` |
| Which agent wins a race? | [Provider contracts](provider-contracts.md) · [routing](../../src/modules/agent-connections/services/routing.service.ts) | `node --test tests/agent-connections.test.ts` |
| Can valid output still be wrong? | [H03 ablation](occurrence-ablation.md) · [human rubric import](human-review.md) | `node --test tests/occurrence-ablation.test.ts tests/human-review.test.ts` |
| Do indices recover missing spans? | [Mining comparison](mining-comparison.md) · [scorer](../../evals/runners/mining-comparison.ts) | `node evals/runners/mining-comparison-cli.ts` |
| Why did the first card take a minute? | [Latency and grouped repairs](generation-performance.md) | `node scripts/benchmark-generation.ts` |
| What survives an interrupted worker? | [Media recovery](partial-media-recovery.md) · [native upgrade and claims](../../scripts/test-postgres.ts) | `npm run test:postgres` |

## Remaining semantic work

The [original H03 reproduction](../../tests/repro/baseline-h01-h06.test.ts) showed why a valid translation shape can still express the wrong sense.

The [selector change](occurrence-ablation.md) closes one source of ambiguity. A [partial blind review](review-findings.md) traced four wrong-occurrence proposals to ambiguous legacy inputs. General contextual accuracy remains unknown. The full v3 instructions still need live evaluation.

The [mining checkpoint](mining-comparison.md#cumulative-request-register) accounted for 41/52 slots including application reservations. The [translation study](../benchmark/2026/README.md#experimental-budget) brings the ledger to 47/52.

## Related Existing Docs

- [Architecture](../ARCHITECTURE.md) · [Workflow](../WORKFLOW.md) · [Decisions](../DECISIONS.md) · [Execution Telemetry](../AGENT_USAGE.md)
