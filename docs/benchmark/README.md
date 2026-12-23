# Vokai Language Benchmark · Engineering Report

[2026 Edition Leaderboard & Charts](2026/README.md) · [Authenticated Comparison](authenticated.md) · [Provider Telemetry](providers.md) · [Language Suite](language.md) · [Deck Scaling](decks.md) · [Media](media.md) · [Repair Study](repair.md)

## Overview & Versioning

Vokai Language Benchmark extends Vokai Evals (`evals/benchmark/`) into a versioned, reproducible evaluation suite. Edition **2026.1** (merged via PR #5 at `919c574` and consolidated with recovered post-hoc occurrence screens and token counters) shares Vokai's production prompt registry (`prompts/registry.mjs`), UTF-16 source offset resolver, candidate-association validators, single-owner request ledger, and offline replay harness.

All public tables and all **11 SVG charts** under `docs/benchmark/2026/charts/` are generated deterministically from frozen, privacy-sanitized JSON artifacts in `docs/benchmark/2026/` via `npm run benchmark:report` and verified for drift in CI via `npm run benchmark:check`.

## Complete Experimental Evidence Matrix (2026.1)

Every study separates **live inference**, **controlled offline replay**, **heuristic screening**, and **human blind review**. Effective models are reported **only** when confirmed by the provider protocol; CLI arguments are labeled as requested-only.

| Study / Comparison | Date (UTC) | Commit | Requested → Effective Model | Provider & Harness | Effort | Sample Size | Dataset | Methodology & Evidence Kind | Key Verified Result | Main Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Matched explicit cards** | 2026-12-20 | `808eb85`, `18725cb` | `gemini-4-hydrogen` → confirmed; `gemini-helium` → confirmed; `sonnet` → `claude-sonnet-5-5`; `gpt-6.3-astra` → unconfirmed (CLI arg) | Antigravity ACP 1.6.0, Claude Code 2.1.318, Codex CLI 0.177.3 | `low` (4 calls), `medium` (2 paired calls) | 24 calls (96 target slots across 12 dev cases) | `pilot-v1` dev subset (`921fc56e`) | **Live inference** + deterministic offline card replay + heuristic cue/post-hoc screen | Low medians: Hydrogen 7,566 ms (16/16 cues), Helium 7,728.5 ms (16/16), Sonnet 10,724.5 ms (16/16, 1,151 tok/card), GPT 19,591 ms (14/16, 2,403 tok/card). Post-hoc: 0/45 alternate visual conflicts, 45/45 compatible IPA. | Small dev sample; Sonnet medium failed slot 25 on schema; ACP omits token totals; heuristic cues ≠ human accuracy. |
| **Reader sentence translation** | 2026-12-20 | `72235fb`, `6a13ece` | Same 4 explicit configs | Same 3 harnesses | `low` (plain mode) | 8 calls (2 batches × 8 cases / config) | `language-2026.1.jsonl` (16 dev cases) | **Live inference** + literal cue screen | Valid calls: GPT, Helium, Hydrogen 2/2 (16/16 covered); Sonnet 1/2 (8/16). Medians: Sonnet 3,675.5 ms (incl. failure), Helium 3,743 ms, Hydrogen 3,843 ms, GPT 7,016 ms. Literal cues: Hydrogen 13/16, Helium 12/16, GPT 11/16, Sonnet 7/16. | Synonym-sensitive literal cues (e.g. *ferri* vs *transbordador*); Sonnet call 2 adapter error; ungraded fluency. |
| **100-sentence literary probe** | 2026-12-20 | `9ed7fff` | `gemini-helium`, `gemini-4-hydrogen`, `gpt-6.3-astra`, `sonnet`, `opus` | Same 3 harnesses | `low` | 5 calls (1/config) | Original 100-sentence context + 3 paragraphs (`2ba2b06a`) | **Live inference** + string checks (dialogue, thought, brass/third/blue) | 4/5 valid (`opus` returned invalid at 3,088 ms). All 4 valid configs covered 3/3 paragraphs and passed dialogue, thought & detail checks (2,953–5,985 ms). | Single scene; string checks cannot grade literary style. |
| **Claude alias probes** | 2026-12-20 | `443ad06` | `haiku` → `claude-haiku-5-5`, `opus` → `claude-opus-5-5`, `fable` → unavailable | Claude Code 2.1.318 | `low` | 3 calls | Short translation check (`85491e44`) | **Live inference** alias resolution | Confirmed `haiku` (1,773 ms, 3,536 tok) & `opus` (2,623 ms, 2,784 tok); `fable` unavailable (761 ms). | Alias confirmation only; no effective effort field reported. |
| **Grouped vs serial translation repair** | 2026-12-20 | `2a9fa8e` | Default → `Gemini Helium · low` | Antigravity ACP 1.6.0 | `fast` (`low`) | 6 calls (2 counterbalanced rounds: A1, A2 vs B12) | 2-item `translations@v2` repair pair | **Live inference** preregistered crossover | Median serial 4,795 ms → grouped 2,463.5 ms (**−48.6%**); 0 retries; 4/4 IDs & sheath detail preserved. | Subtask service time only; 2 rounds on 1 profile; no token totals. |
| **Historical effort defaults** | 2026-12-20 | `354f55a`, `f6e2dfc` | Default → `Gemini Helium · low/med/high`; Codex → unconfirmed | Antigravity ACP, Codex CLI 0.177.3 | `fast`, `balanced`, `advanced` | 12 calls (2 × 4-item batches / arm) | 8 `pilot-v1` dev cases (`024b9b4b`) | **Live inference** + heuristic triage | AG balanced matched 8/8 cues (9,627 ms); higher effort (`advanced`, ~21.1–21.5 s) did not monotonically improve cue hits (6/8). | Tiny n=2 batches; no confirmed Codex model; legacy payload lacked occurrence offset. |
| **H03 repeated-word ablation** | 2026-12-20 | `0e985f8` | Default → `Gemini Helium · low` | Antigravity ACP 1.6.0 | `fast` (`low`) | 2 live calls + offline duplicate replay | `dev-het-01..03` (*record, wind, lead*) (`dc146176`) | **Live inference** intervention + offline replay | Passing UTF-16 offset + 1-based ordinal shifted heuristic sense cues **1/3 → 3/3** and model IPA **0/3 → 2/3** (and 0/45 alternate cues in matched follow-up). | Fixed order, n=3 repeated words; targeted arm lacks blind human ratings. |
| **Mining schema comparison** | 2026-12-20 | `4835529` | Default → `Gemini Helium · low` | Antigravity ACP 1.6.0 | `fast` (`low`) | 4 calls (2/arm) | `pilot-b-v1` (2 passages, 8 annotated spans) | **Live inference** (`v2` vs `indexed-schema`, same v2 prompt) | Both located **8/8** target spans (0 retries; median 4,757 ms v2 vs 3,871 ms indexed). | Same v2 instructions; extra candidates ungraded; full `vocabulary@v3` prompt untested live. |
| **Partial blind human review** | 2026-12-20 | `6578598`, `36b9cbf` | Blinded historical `combined@v2` proposals | — | — | 20 / 54 proposals (13 with notes) | `pilot-v1` dev subset | **Human review** + offline trace audit | Sentence translations: 16 correct, 3 incorrect, 1 uncertain. Audit traced 4 alternate-sense answers to missing offsets in legacy inputs. | Partial export (34 unrated), single reviewer; cannot estimate contextual accuracy or rank providers. |
| **Deployed PR #4 seeded worker** | 2026-12-20 | `50a070c` | Default Codex (`fast`) | Codex CLI 0.177.3 (one-off Compose worker) | `fast` | 20 claims (10-card completed; 25-card hit cap) | Seeded common nouns, no media | **Live inference** on production worker code | 10/10 exact cards published in 92,703 ms (first card 37,933 ms, 8 calls incl. 6 repairs, 0 duplicates). | 25-card run exhausted 16-call sub-study cap; no live scaling curve. |
| **Controlled deck scaling** | 2026-12-20 | `46a7dce` | Scripted deterministic provider | Offline `generateDeck` | — | 48 runs (4 sizes × 4 fault modes × 3 reps) | Synthetic 100-sentence passage | **Controlled offline simulation** (1 ms delay, no media) | Full recovery on `valid`, `missing`, `failed` up to 100 cards (0 duplicates, 100% exact evidence). Omissions triple calls (13 → 39 at 100 cards). | Simulated latency; measures pipeline correctness & repair scaling, not live model quality. |
| **Offline bounded repair replay** | 2026-12-20 | `4b9d6d1` vs `3727fd5` | Scripted provider (25 ms delay) | `scripts/benchmark-generation.ts` | — | 7 runs after warmup | 4 synthetic words (valid vs 4 missing) | **Controlled offline simulation** | 4 missing pairs: **9 → 3 calls**, first card **277 → 91 ms**, end **278 → 92 ms**. | Synthetic serial overhead only; real provider latency varies with batch size. |
| **Offline visual & TTS fixtures** | 2026-12-20 | `46a7dce` | Local CMUdict + Kokoro `af_heart` (q8 ONNX) | `evals/benchmark/media.ts` | — | 7 visual + 6 IPA fixtures + 2 real WAV renders | Synthetic visual metadata + 2 real sentences | **Deterministic fixtures** + **real offline CPU TTS** | 7/7 visual routing/license checks, 6/6 IPA/recovery checks, 2 real WAVs in 4,672 ms. | No live image search ranking or human listening panel. |
| **Maintainability refactoring (D69)** | 2026-12-20 | `21528f4` (PR #6) | — | Static codebase analysis + 208 tests + PG 17.9 | — | Backend hubs under `src/` & `app/api/` | Vokai codebase (`50a070c` → `21528f4`) | **Static audit** + characterization & PG 17.9 verification | `generate.ts` 1,311 → 540 lines (`generateDeck` 1,215 → 287), `decks.ts` max file 1,077 → 239, fan-in 7 → 0, backend circular chains 3 → 0. | 5 client-side circular chains in `app/components/reader/lookup/` remain documented debt. |

## Reproducible Charts & Data Artifacts

All 11 charts in `docs/benchmark/2026/charts/` are generated by `evals/benchmark/charts.ts` using pure, gradient-free SVG primitives:

| Chart | Source JSON | Evidence Regime |
| --- | --- | --- |
| `latency-by-model.svg` | `matched-2026-v1.json`, `reader-2026-v1.json`, `literary-2026-v1.json` | Live authenticated inference |
| `semantic-cues-by-config.svg` | `matched-2026-v1.json` | Live inference · Heuristic screening |
| `quality-vs-speed.svg` | `matched-2026-v1.json` | Live inference · Heuristic vs latency |
| `tokens-per-exact-card.svg` | `matched-2026-v1.json`, `counters.json` | Live inference · Structural denominator |
| `reasoning-effort-effect.svg` | `matched-2026-v1.json`, `captures.json` | Live inference (2 separate panels) |
| `grouped-vs-individual-translation.svg` | `captures.json` | Live counterbalanced crossover |
| `deck-scaling-controlled.svg` | `decks.json` | Controlled offline simulation |
| `repair-burden.svg` | `decks.json`, `release-pr4.json` | Controlled offline vs Live PR #4 (separated) |
| `repeated-occurrence-ablation.svg` | `captures.json`, `matched-2026-v1.json` | Live inference · H03 ablation & D66 |
| `optimizations-before-after.svg` | `optimizations.json` | Live subtask / Controlled / Local CPU (tagged) |
| `maintainability-evolution.svg` | `maintainability.json` | Static codebase audit (PR #6 / D69) |

## Earlier Evidence Outside the 2026 Request Ledger

[Performance history](../PERFORMANCE.md) remains the source of truth for earlier Phase 4–6 end-to-end runs (including the Phase 4.4 96/100 chapter run, Phase 5 100/100 saved-senses run, and Phase 5.1 Kokoro ONNX threading benchmark). Those workloads used different inputs and checkpoints and are never pooled with the 2026.1 matched comparison.

## Reproduce Everything Offline

Requires Node.js 24 and `npm ci`. No API keys, provider profiles, private passages, or review keys are required:

```sh
npm run eval:validate
npm run eval:offline
npm run benchmark:language
npm run benchmark:decks
npm run benchmark:media
npm run benchmark:plan
npm run benchmark:report        # regenerates README benchmark block, 2026/README.md & all 11 SVGs
npm run benchmark:check         # CI drift check across tables and all 11 SVGs
npm test
```

Maintainers holding the original private attempt packets can also run `npm run benchmark:inventory` to verify all 24 frozen study attempts against their SHA-256 digests and prompt traces. For future editions (e.g. 2027), create a new versioned directory rather than overwriting `docs/benchmark/2026/`.
