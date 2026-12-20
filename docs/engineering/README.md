# Engineering Evidence

This directory documents verifiable engineering improvements to Vokai's reading-to-flashcard pipeline, starting from baseline commit `3ee1ccc`.

Every report separates **verified behavior**, **synthetic offline validation**, and **pending live experiments** so developers, reviewers, and researchers can reproduce claims without guessing.

Start with the [offline walkthrough, native database check and evidence matrix](release-replay.md).

## Live results and release · 2026-12-20

- [Live provider comparison and reasoning-effort ablation](provider-comparison.md): 8 real requests on Antigravity and Codex, offline validator ablation, the heteronym contract limitation and the blind review sheet.
- [Release and deployment](release-deployment.md): backup and isolated restore, migrations rehearsed on real data, ARM64 container checks and post-deploy verification.

## Multi-provider agents · 2026-12-19

- [Agent connections, routing and job snapshots](agent-connections.md): connection identity, single primary, per-task routes, pinned jobs, execution telemetry and the Agent Manager browser check.
- [Claude Code adapter](claude-code-adapter.md): operator sign-in, subscription-only sessions, text-only turns and the pending real verification.
- [Live evaluation guard and provider comparison](live-evaluation.md): exact trace checks, the shared request ledger, the three-provider plan and the experiment register. Live comparison not executed.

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
| [Experimental Pilot & Next Steps](experimental-pilot.md) | Budget-capped live capture runner (`12/52` cap, real `combinedOutputSchema`, persistent ledger), `vocabulary@v2` vs `v3` draft design, repair strategy analysis (A/B/C), and current live-pilot blocker | Superseded by [live evaluation guard](live-evaluation.md); live run blocked (`0/12` consumed) |

## Open Items Tracked Outside These Reports

The following baseline finding reproduced in [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) remains intentionally unfixed pending live pilot evidence:

- **H03:** Semantically wrong translations passing structural checks (addressed first via Vokai Evals before adding any secondary LLM verifier).

The live provider comparison and the ablation study remain pending (`0/12` study and `0/52` global requests consumed).

## Related Existing Docs

- [Architecture](../ARCHITECTURE.md) · [Workflow](../WORKFLOW.md) · [Decisions](../DECISIONS.md) · [Execution Telemetry](../AGENT_USAGE.md)
