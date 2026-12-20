# Offline Visual and Pronunciation Benchmark

Run `node evals/benchmark/media-cli.ts`. It writes a JSON report to stdout and
does not call a search provider, language model, or external service. When the
local Kokoro model, tokenizer, and `af_heart` voice asset are already present,
the command also runs two real synthesis samples with Transformers remote model
access disabled. Otherwise, real synthesis is reported as skipped. No model or
voice is downloaded.

## Reproduction and evidence

The fixtures and runner live in `evals/benchmark/media-fixtures.ts` and
`evals/benchmark/media.ts`. They call production visual classification,
candidate scoring and selection, the image contract, CMUdict phonetics,
Kokoro speech planning, and media recovery helpers. No live visual provider is
configured. Synthetic assets use reserved `.invalid` URLs and fixture
attribution labels; they are test data, not claims that a real work exists or
is licensed.

The runner separates `synthetic_offline_fixture` from
`real_offline_synthesis`. Timing is observational and depends on host load and
warm model state. Real sample records distinguish an actual synthesis from a
production WAV cache hit. The dated snapshot in
`docs/benchmark/2026/media.json` records one cache-miss run from 2026-12-20 on
this checkout.

## Criteria

- **Visual strategy:** known physical *lantern* routes to search, abstract
  *hesitate* routes to generation, and grammatical *although* is omitted.
- **Sense relevance:** a building crane is rejected for the bird sense. A weak
  alley-only result stays unattached under the optional visual threshold.
- **Query and selection boundaries:** production query construction is capped
  at four unique queries. Selection must pass the production score and title
  match thresholds; the optional case also needs two matched tokens and score
  5.0. Candidate fixtures are checked against the production image schema
  before selection.
- **Licence and provenance:** retrieved candidates must satisfy the production
  image contract, including source and image URLs, creator, licence, and
  retrieval timestamp. A relevant candidate with missing attribution is
  discarded before selection.
- **Heteronym IPA:** contextual `read` and `record` senses must resolve to the
  expected verified CMUdict IPA and identify dictionary provenance. An
  uncontextualized heteronym is marked ambiguous, and Kokoro speech planning
  refuses to synthesize it. A contextual sentence must produce a phoneme speech
  plan.
- **Audio recovery:** the production merge helper preserves existing clips and
  avoids duplicate roles; transient and permanent errors are classified
  separately; retry eligibility changes only at the scheduled backoff time.
- **Real synthesis:** if offline assets exist, one context-resolved heteronym
  sentence and one ordinary sentence must each return a Kokoro WAV key. Timing
  is measured around the production `renderSpeech` calls.

## Snapshot results

Synthetic fixtures passed 7/7 visual checks and 6/6 pronunciation checks.
Visual cases observed scores of 19.75 for the relevant lantern, -100 for the
wrong crane sense (blocked association), and 4.0 for the weak alley result.
The missing-attribution candidate failed image-contract validation. All
visual cases used between one and four production-built fixture queries.
Recovery retained the existing clip, classified the transient error as
temporary and the `TypeError` as permanent, and returned not-due / due on either
side of the 1,000 ms first retry delay.

The local cache was available: the quantized ONNX model was 92,361,116 bytes,
with tokenizer and configuration files present, and the `af_heart` voice was
bundled in `node_modules`. Real offline synthesis completed both samples in
4,672 ms elapsed: 2,848 ms for “I read the letter yesterday.” using contextual
phonemes and 1,823 ms for “The brass lantern lit the alley.” The measured
elapsed total includes setup and sequential rendering. WAV outputs were stored
by the production media writer in local application data, outside this
benchmark snapshot.

## Limitations

This is a compact deterministic regression benchmark, not a quality study.
Fixture metadata is synthetic; there is no external licence audit, image
download, or human relevance judgement. Query-bound tests exercise the
production builder with fixture providers, not live search ranking or provider
failure rates. IPA checks validate the production resolver against explicit
expected strings, not a human listening panel. Real synthesis verifies that
offline inference returns WAV assets; it does not rate intelligibility, prosody,
pronunciation acoustics, or compare voices. Reported timings are from one local
run and must not be generalized to other hardware.
