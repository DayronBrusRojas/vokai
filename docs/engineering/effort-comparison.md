# Reasoning effort across three Vokai modes

Exploratory dev-only pilot on 2026-12-20 UTC. The live study did not read the holdout. Its three manifests were `provider-compare-v1` (fast baseline), `effort-balanced-v1`, `effort-advanced-v1`. This report contains operational metadata and aggregate rubric outputs only; it omits raw model responses, private passages, credentials, and human ratings. Dataset labels are not human ground truth.

## Method

All three frozen manifests use `combined@v2`, rubric `v1`, level B2, the same eight dev IDs (`dev-poly-01..03`, `dev-phr-01..02`, `dev-het-01..03`), batches of four, and provider order rotation. Each available arm made one call per batch, without automatic retries. Each arm's effort preference was fast, balanced, or advanced. The total is four requests per experiment and 12 across this report. Traces and schema were checked after capture. Offline scoring uses deterministic structure checks and heuristic sense triage against synonym lists attached to `ai_proposed` labels.

The request included lemma, inflected form, source sentence, and CMUdict phonetic options for heteronyms. It did not provide an occurrence identifier or expected sense. The Vokai generator constructs citation text and offsets; those are not model outputs. Model-generated glosses, examples, translations and pronunciation selections remain unverified proposals.

## Dates, versions and fingerprints

Every captured call completed on 2026-12-20 UTC. Start times are in the attempt table. The run metadata identifies runner commit `354f55a` for fast and balanced and `f6e2dfc` for advanced (operator-supplied clean-build flags). The runs used Node `v24.24.0`, prompt `combined@v2`, template SHA-256 `4b34e833e6aae8cf30b1ac48ceaed54b4a4f270e6fb25a6c66b115844f76fc92`, assembled prompt SHA-256 `648fcd4f7de71de57d9bcb50b0aebd8d71bbcea426604c639a75c647fee7d739`, and dev-subset SHA-256 `024b9b4b010e310bb649d92c9a568643781fdb56dc4ee3108b819d13835e413c`. Antigravity reports `Gemini Helium` at low/medium/high and ACP version `1.6.0` for advanced only; earlier runs have no harness version. Codex CLI is `0.177.3`; effective model is not reported. The requested model alias is null for all attempts. Requested preference is the configured Vokai mode, not proof of vendor effort. Codex CLI echoed its requested low/medium/high parameter. The model's actual internal effort is unknown. Antigravity's reported-effort field is null.

SHA-256 fingerprints below cover the exact private evidence files used. `attempts.jsonl` contains raw outputs and must remain private. Hashes permit later integrity checks without copying those answers into this report.

| Experiment | attempts.jsonl | summary.json | budget.json | run metadata JSON |
|---|---|---|---|---|
| provider-compare-v1 | `8b35b619e06700edff5076b0d33a6a8cd111f5758491c9333e5440dc7c98aa09` | `6624a94eb170cd13e714283cab7defc8ef6487f2d377e487f54d0a8195447569` | `14f1192cf55972d630f4b31ddc3c281433ef79fd71f6d4592c3348148e9c1e1c` | `5cd0a1a867d4ffc8a3855926e16090fc1c999422467ad05dee19c4d8d3eb0630` |
| effort-balanced-v1 | `960c0e0cfc201eb45169424f0e25a8e51726d5e22bf2390a76b500be622e588c` | `00de335fd97d637d55d207c745439fb39361578d49f31567e63e0353382cf966` | `d4377f4b731694650c204fb9bc5fcef0307769462336330c55e9331be3ba74fe` | `1e9fefdc835155ce69f197c0c0856d12c410ec28300e54880a8790e740678ce7` |
| effort-advanced-v1 | `e3223e8b301deb3eafad03c6982ede5b33d9a6e6ee0bbe360f5f0cad218b74c5` | `5400b72f6ba77e3b5f3a51d9d2200e452c6a7db5ca1af90c70ad6871fd585ed5` | `08933897bd4591a8680bf97bc1b5b135f036f7018564544a2089f73956691d27` | `6ba787632fffb46eb25cfa7d146ac4a978b477bfad7bc8a41ee8014d01dca32b` |

## Per-attempt operational table

These calls measured the service contract. No cards were saved in a study deck. Time to first card, deck publication time and actual cards published are null. No repair or retry was needed. Each request asked for four entries and rejected zero. All 12 requests returned HTTP 200, matched the expected trace, passed schema validation, and produced eight entries per arm across two attempts. Null means the provider did not report that value. Latency is end-to-end through response body completion. Token counts are provider-reported; Antigravity reports none. `model` is the effective reported model, with null where absent.

| Experiment | Attempt | UTC start | Batch | Preference | Provider (pilot label) | Harness/version | Model | Reported effort | Latency ms | Input tokens | Output tokens | Total tokens | Trace/schema | Entries |
|---|---:|---|---:|---|---|---|---|---|---:|---:|---:|---:|---|---:|
| provider-compare-v1 | 1 | 04:46:26.686 | 1 | fast | Antigravity | null | Gemini Helium · low | null | 6986 | null | null | null | match/pass | 4 |
| provider-compare-v1 | 2 | 04:46:33.678 | 1 | fast | Codex | codex-cli / 0.177.3 | null | low | 15279 | 8599 | 646 | 9245 | match/pass | 4 |
| provider-compare-v1 | 3 | 04:46:48.960 | 2 | fast | Codex | codex-cli / 0.177.3 | null | low | 14046 | 8721 | 665 | 9386 | match/pass | 4 |
| provider-compare-v1 | 4 | 04:47:03.008 | 2 | fast | Antigravity | null | Gemini Helium · low | null | 6790 | null | null | null | match/pass | 4 |
| effort-balanced-v1 | 1 | 04:48:23.385 | 1 | balanced | Antigravity | null | Gemini Helium · medium | null | 8740 | null | null | null | match/pass | 4 |
| effort-balanced-v1 | 2 | 04:48:32.127 | 1 | balanced | Codex | codex-cli / 0.177.3 | null | medium | 13673 | 8599 | 637 | 9236 | match/pass | 4 |
| effort-balanced-v1 | 3 | 04:48:45.803 | 2 | balanced | Codex | codex-cli / 0.177.3 | null | medium | 13869 | 8721 | 655 | 9376 | match/pass | 4 |
| effort-balanced-v1 | 4 | 04:48:59.675 | 2 | balanced | Antigravity | null | Gemini Helium · medium | null | 10514 | null | null | null | match/pass | 4 |
| effort-advanced-v1 | 1 | 05:31:28.983 | 1 | advanced | Antigravity | antigravity-acp / 1.6.0 | Gemini Helium · high | null | 15977 | null | null | null | match/pass | 4 |
| effort-advanced-v1 | 2 | 05:31:44.965 | 1 | advanced | Codex | codex-cli / 0.177.3 | null | high | 16940 | 8599 | 830 | 9429 | match/pass | 4 |
| effort-advanced-v1 | 3 | 05:32:01.910 | 2 | advanced | Codex | codex-cli / 0.177.3 | null | high | 26045 | 8721 | 1337 | 10058 | match/pass | 4 |
| effort-advanced-v1 | 4 | 05:32:27.959 | 2 | advanced | Antigravity | antigravity-acp / 1.6.0 | Gemini Helium · high | null | 26281 | null | null | null | match/pass | 4 |

## Aggregate first-pass results

| Preference | Arm | Requests | Entries | Structural validity | Candidate identity | Phrasal particles | Heuristic sense triage | Heuristic known-bad | Pronunciation | Mean latency / range | Reported total tokens |
|---|---|---:|---:|---|---|---|---|---|---|---|---|
| fast | Antigravity | 2 | 8 | 8/8 | 8/8 | 2/2 | 6/8 | 2/8 | 0/3 | 6.89 s / 6.79–6.99 | null |
| fast | Codex | 2 | 8 | 8/8 | 8/8 | 2/2 | 5/8 | 1/8 | 1/3 | 14.66 s / 14.05–15.28 | 18,631 |
| balanced | Antigravity | 2 | 8 | 8/8 | 8/8 | 2/2 | 8/8 | 0/8 | 2/3 | 9.63 s / 8.74–10.51 | null |
| balanced | Codex | 2 | 8 | 8/8 | 8/8 | 2/2 | 6/8 | 1/8 | 2/3 | 13.77 s / 13.67–13.87 | 18,612 |
| advanced | Antigravity | 2 | 8 | 8/8 | 8/8 | 2/2 | 6/8 | 2/8 | 0/3 | 21.13 s / 15.98–26.28 | null |
| advanced | Codex | 2 | 8 | 8/8 | 8/8 | 2/2 | 6/8 | 1/8 | 1/3 | 21.49 s / 16.94–26.05 | 19,487 |

### Latency chart

Mean end-to-end seconds per batch (two observations each). Bars are scaled to the slowest mean in this pilot.

```text
Fast      Antigravity  ██████████             6.89 s
          Codex        █████████████████████ 14.66 s
Balanced  Antigravity  ██████████████         9.63 s
          Codex        █████████████          13.77 s
Advanced  Antigravity  █████████████████████ 21.13 s
          Codex        ██████████████████████ 21.49 s
```

### H03: semantic errors that pass structural checks

H03 asks whether semantically wrong translations can pass structural checks. In this pilot every response passed trace and schema checks and all 48 entries were structurally valid with candidate identity preserved. Yet heuristic known-bad triage flagged 3/16 fast entries (1/16 balanced, 3/16 advanced); the flag counts are not human-confirmed and overlap cannot be interpreted as accuracy. This is a concrete warning that structural validity does not establish semantic correctness. Some detected heteronym errors are confounded by the request contract: the sentence contains two occurrences but the prompt does not identify which occurrence is the target. Pronunciation evaluation is also strict and may flag equivalent variants. Human blind review is required before treating semantic differences as evidence. The private blind form combines these 48 proposals with six from the [H03 comparison](occurrence-ablation.md). Its key is stored separately. No human labels are attributed or included here.

Across fast → balanced → advanced, the heuristic scores do not improve monotonically. Antigravity rises from 6/8 to 8/8 then falls to 6/8; Codex moves 5/8 → 6/8 → 6/8. Advanced latency increases substantially for both arms. Codex tokens increase at advanced; Antigravity token counts are unavailable. These observations are descriptive only: two batch observations per arm, eight cases, no replicated randomization and no independent human gold labels cannot support an effort-quality or provider ranking.

## Limitations and provenance

This dev pilot ran on authorized idle services on the deployment host. It measures the Vokai provider boundary. See [functional results](functional-validation.md) for the full application path. Provider preference presets may map to different proprietary effort controls and model versions. Antigravity has no token telemetry here; null is not zero. Codex's effective model is null. One shared host and small sequential batches confound latency with runtime contention and warm state. Heuristic triage uses synonym matching against AI-proposed labels, not human adjudication. Pronunciation scoring can reject equivalent variants. There are only eight dev cases, with ambiguous heteronyms, two batches per arm, and no randomized repeated runs. Only the listed attempts were read. No holdout was accessed. No human labels are asserted.

## Reproduction

Reproduction requires the same repository revision/configuration and locally authorized provider services. Review `evals/README.md` and `docs/engineering/live-evaluation.md` first. These commands can make live calls if `--execute` is used; do not run that flag unless explicitly intended. To rescore one captured run offline (no provider call), run `npm run eval:score -- evals/experiments/provider-compare-v1.json`, then repeat with `effort-balanced-v1.json` and `effort-advanced-v1.json`. The CLI reads that experiment's existing `attempts.jsonl` and rewrites its summary, per-arm eval files, review sheet, and private key; preserve or back up the current local results first if they must remain byte-identical. This command is local-only. To make a fresh pilot, run dry plans first and then each manifest with its explicit ceiling; the first manifest permits 12 attempts and dispatched four, and each effort follow-up was capped at four and the global pilot ledger at 52. Score after capture. Preserve raw result directories privately, verify SHA-256 fingerprints with `Get-FileHash -Algorithm SHA256`, and never publish raw attempts or the separate blind key. Historical commands and arm definitions are in [the evaluation guide](../../evals/README.md). Keep the default mode unchanged until replicated trials and independent review support a change.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call study metadata](../benchmark/2026/captures.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
