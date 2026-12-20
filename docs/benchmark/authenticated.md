# Authenticated comparison and release verification

20 December 2026 UTC · [Generated leaderboard](2026/README.md) · [Original review](../engineering/review-findings.md) · [Adapter contracts](providers.md)

## What the profiles offered

These are account-specific observations from that date. A menu entry establishes discoverability. A successful explicit turn establishes dispatch. Model and level confirmation depend on the response. The providers did not expose backend weights or comparable reasoning budgets.

| Provider and harness | IDs offered or resolved | Effort metadata | Explicit turn evidence |
| --- | --- | --- | --- |
| Google · Antigravity ACP 1.6.0 | Gemini `gemini-helium`, `gemini-4-hydrogen` on both profiles | low, medium, high, xhigh in the CLI menu | Both IDs and low/medium confirmed in ACP session configuration |
| OpenAI · Codex CLI 0.177.3 | GPT `gpt-6-luna`, `gpt-5.6-luna` on both profiles | low, medium, high, xhigh, max | Metadata only |
| OpenAI · same CLI, isolated profile only | GPT `gpt-6.3-astra` | Same five, plus ultra and persistent | CLI argument confirmed. No effective model or effort in exec JSONL |
| OpenAI · isolated profile only | GPT `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol` | Same five, plus ultra | Metadata only |
| Anthropic · Claude Code 2.1.318, isolated only | `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`, `opus` → `claude-opus-5-5` | CLI offers low, medium, high, xhigh, max. Per-model support unknown | modelUsage confirmed these three on successful turns. Fable returned unavailable and has no verified ID |

The Claude picker also displayed Fable 5.2, 5.1 and 5, Haiku 4.5, earlier Sonnet and Opus versions. No stable IDs or eligibility are inferred from those labels. Neither Neon nor Carbon appeared. Production has two linked profiles. Claude remains opt-in. Settings showed the two Gemini choices in Chromium. Authenticated service probes verified both production catalogues. No account default changed. The production Codex profile was active on reader work during follow-up UI inspection.

ACP exposes context occupancy and account quota, with no comparable request token totals here. Codex exposes usage events and rate-limit windows through app-server. Claude reports token counters and has a separate interactive usage screen. Its additional credits were off during verification. The measured token ratios include cache reads once. Different tokenizers, prompts and caching prevent a monetary comparison. No extra billing was activated. Billed amounts, theoretical API prices and per-request subscription deltas remain unknown.

## Design and interpretation

The same deployed adapter code from `e81a729` ran in isolated containers. The runner used pinned release prompts, no user text, no holdout and the original 20 reviews and 13 notes unchanged. Hashes over input, schema and template serve different purposes. Private captures stay outside Git. The CLI build inventory was checked separately. The experiment server supplied the installed Claude and ACP versions at startup.

- **Cards.** [Matched data](2026/matched-2026-v1.json), `808eb85` and `18725cb`, combined v2, B2, dev only. Four explicit configurations in alternating order. Each received four low and two medium batches, four targets each. Only the repeated block was run twice per effort. Two further translations v2 batches per configuration used identical two-item inputs. The second Sonnet medium response supplied null verb forms for *lead*. The strict benchmark rejects the entire envelope. The product can recover individual entries. The failed slot stayed counted when the study resumed.
- **Repeated forms.** All 45 scoreable instances of *record*, *wind* and *lead* had target gloss cues and no known alternate cues. Three were unscored after the rejection. Candidate identity, source citation and target offsets survived offline generation for all 92 accepted cards. No alternate assignment was detected in those 45 instances. This is a small repeated diagnostic. The cues are fallible. No new human judgments were inferred. CMUdict lists both /rə.ˈkɔrd/ and /rɪ.ˈkɔrd/ with final stress. The strict single-key IPA metric penalized the latter. Preserve the historical score and distinguish pronunciation variation from a wrong noun sense.
- **Reader.** [Sentence data](2026/reader-2026-v1.json), `72235fb` and `6a13ece`, readerSentences v2, plain mode, two blocks of eight from language-2026.1. Sonnet's second call failed at the adapter. The cause is unknown. Other slots resumed without repeating it. The 16 literal cues occur across five cases. A valid synonym such as *ferri* for *transbordador* loses a literal hit. The separate sheath test checks explicit wording. The verb *desenvainar* can carry the detail implicitly.
- **Literature.** [Probe](2026/literary-2026-v1.json), `9ed7fff`, readerChapter v2, one original scene following 100 sentences of deliberately repetitive context. Elena is named only at the start. All four successful configurations kept the key material, bench color and ordinal, dialogue and thought marks. Sonnet used *a solas* and named Elena, so its false literal feminine flag does not show a reference error. Opus returned invalid, ending the arm. The separate [short alias checks](2026/aliases-2026-v1.json) at `443ad06` confirmed Opus and Haiku. A Fable failure cannot establish the cause or plan entitlement.
- **Media.** A nonempty description or query measures presence. Models often chose generation or omission instead of search. No new assets were licensed or graded. Prior [retrieval, provenance, IPA and Kokoro controls](media.md) are separate. No visual or listening winner.
- **Efficiency.** Hydrogen had the shortest median for low-effort card batches. Helium led the complete reader configurations by median. Sonnet used fewer reported tokens per exact replayed card than Codex. This is a structural denominator. The data cannot rank cost per useful card. No default changed.

## Release 50a070c

[PR 4](https://github.com/DayronBrusRojas/vokai/pull/4) passed [CI](https://github.com/DayronBrusRojas/vokai/actions/runs/50652059906). Before merging, the operator took a PostgreSQL custom dump and a media archive. Both passed SHA-256 verification. The dump restored in a network-isolated PostgreSQL 16 container with matching counts across 26 tables. The media archive was listed and checksummed. The media files were not restored over production.

Dokploy checked out the merge. Migration exited zero, 28 migrations remained applied, and web, worker and database were healthy. No table lost rows in the post-deploy comparison. Reader translations and execution rows increased during normal use. Public health returned 200, protected pages redirected and anonymous agent access returned 401. Authenticated Chromium showed retained study activity and Settings. Both production providers passed private checks. No review was submitted for this check.

[Seeded timing](2026/release-pr4.json) ran in one-off Compose workers on the released image through the production Codex route. The app used fixed common nouns and no search, audio, queue or deck persistence. The first trial stopped on a failed dispatch with unknown cause. A separate measured trial allowed the released bounded recovery path. Ten cards needed six repairs. The 25-card case hit the shared sub-study cap after eight more calls, without a final measurement. The original 60.8 s automatic first-card time includes different work. No speedup percentage follows from this comparison. The 10/25/50/100 scale comparison remains [controlled](decks.md).

Rollback readiness includes the prior `f6e2dfc` images tagged on the server and the verified backup. No schema change was needed. If health or data regress, suspend new jobs, redeploy the previous code with the same volumes and repeat readiness and data checks. Review later writes before any separately authorized database restore. Rollback was not exercised.

## Reproduce

Use Node 24 and npm ci. Run `npm run benchmark:check` and `npm test`. Maintainers with the original private packets can regenerate the two matched exports via `node evals/benchmark/matched-export.ts`. The reader and card checks use dev cases only. The live CLI checkpoints are closed. Future editions need their own plan, verified profile, dates and ledger checkpoint. Keep the 2026 files unchanged.
