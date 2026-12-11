# Performance and recovery

| Measurement | Baseline or target |
| --- | --- |
| Local analysis of 901 selected words | 212 s in Phase 3.3 |
| Local benchmark of ten complete cards | About 11 min in Phase 3 |
| Design targets | 5–20 s for analysis, 5–15 s for a linguistic card, 30–90 s for ten complete cards, 2–5 min for fifty |

Availability of a linguistic card is measured before its image and audio. The two media queues can run alongside each other and reuse the same cache. Set `VOKAI_MEDIA_PARALLEL=0` if the host needs serialized work. Durations for parallel media stages can overlap and should not be added to estimate elapsed time.

`node --test tests/generation-runtime.test.ts` exercises 10, 25, 50 and 100 grounded cards with a controlled model response and injected media failures. These runs measure batching and recovery correctness. They do not establish model, Kokoro, image or network latency. The quota scenario reproduces a stop after two cards and verifies stable IDs after resume. The recorded founder job was unavailable for root-cause analysis.

For a real local run with an original passage, use `scripts/probe-chapter.ts` and a running web server, PostgreSQL, worker and configured model. Record elapsed time, first card, counts and WAV/image fetch results, plus peak resource measurements where available. Local results depend heavily on passage, model and device.

## Phase 4.1 private pilot

Antigravity validated two grounded items in 8.2 seconds through ACP with no tool calls. A separate web job requested ten B2 cards from the original chapter *The Bell at Low Tide*. It saved the first two cards in 49.2 seconds, then stopped during media processing. Retrying reused the checkpoint, retained those cards and completed the ten-card deck in another 233.0 seconds. PostgreSQL stored all ten cards with example translations. The media route served 29 valid Kokoro WAVs and two images from hybrid search. Antigravity provided structured text and visual cues. The hybrid resolver retained pending states where it did not find appropriate reusable stock.

The first-card and resume times measure separate attempts. They include network, validation and local media work and do not state a production latency or subscription quota.

## Phase 4.2 connected-agent run

A new ten-card B2 job used Antigravity for every reasoning call and completed in 317.3 seconds. The first card was available in 62.1 seconds. Mining, contextual enrichment and translation took 27.1, 79.8 and 50.6 seconds respectively. Kokoro produced 30 clips in 146.8 seconds of measured audio work. Hybrid image work took 147.4 seconds and attached four retrieved assets in this run. Media queues overlap, so these measurements should not be added to infer elapsed time.

All ten original quotes matched the authorized test chapter and all ten examples had Spanish translations. The chapter included verbal phrases such as *make out* and *catch sight of*, whose past and participle were checked in the saved results. Review of the retrieved assets identified a weak fallback for *subside*. Automatic fallback for abstract meanings now requires a visual assessment or explicit approval. The change applies to new resolution and preserves existing assets.

The browser fetched and verified all 30 WAV headers and played all three audio roles on a selected card. Selecting **Bien** wrote a one-day interval to the PostgreSQL review state. The four rating controls remained visible in the mobile layout test at 389 CSS pixels. A 25-card job resumed from five saved cards and finished with 25 cards and 75 clips in 507.8 seconds for the resume attempt.

## Phase 4.3 checkpoint and fast run

The live Wikisource excerpt for *Alice's Adventures in Wonderland*, Chapter 1, produced 60 grounded candidates in 8 agent executions. The 50-card job was manually paused at 14 cards to test recovery. It kept the card IDs, reused the plan and reached 23 valid cards, 68 Kokoro clips and one image in 596.1 seconds of recorded processing before a second manual pause to limit quota use. Antigravity made 18 generation executions for that job.

The fast five-card test reused the analysis. The isolated account advertised Gemini 4 Hydrogen, so Vokai selected its supported low effort. A single combined generation execution used 15.9 seconds. First publication took 16.0 seconds and processing completed in 30.8 seconds, or 6.2 seconds per card. Kokoro work accounted for 14.8 seconds and image work for 3.4 seconds. The five cards carried their exact source quotes, Spanish translations, examples and IPA. All 15 WAVs were served successfully. The resolver attached no images for that selection. ACP did not report token counts. The fast run was shorter and reused the analysis, so its rate is a measured sample and does not establish large-deck performance.

For the next session, the 50-card job is paused with its checkpoint in local PostgreSQL. Resume from **Mazos** after bringing up the local worker and updated Antigravity image. Hosted Codex still requires a reviewed Vokai client and an eligible authorized execution. Further 25-, 50- and 100-card live benchmarks were deferred to conserve quota.

## Phase 4.4 · One live chapter run

Source: [Chapter 16, Indra Translations](https://indratranslations.com/a-space-marine-got-a-status-window/a-space-marine-got-a-status-window-chapter-16-vs-psyker-1/). A fresh analysis recovered 4,137 words, retained 2,941 words, reviewed 259 of 259 marked paragraphs and excluded 79 blocks. Access, extraction and cleanup took 1.274 s, 0.102 s and 0.017 s respectively. Candidate selection took 101.874 s across 11 requests and produced 100 candidates. The generation reused that analysis. Model: Gemini 4 Hydrogen at low effort.

| Publication milestone | Seconds from generation start |
| --- | ---: |
| First card | 9.083 |
| 30 cards | 145.390 |
| 50 cards | 208.133 |
| 70 cards | 290.954 |
| 100 cards | Unreached |
| Linguistic completion, 96 valid cards | 398.174 |
| End of multimedia queues | 891.723 |

The first card met the 10–15 s goal. The other milestones exceeded their targets. Of the 100 requested candidates, the run published 96 cards and recorded two repairable candidates. The 15 recorded generation requests included two targeted translation repairs and one execution whose completion could not be recorded. Exact token counts were unavailable. Recorded linguistic model work was 231.0 s, phonetics 98.0 s, Kokoro 880.5 s and image work 200.3 s. These overlap. Kokoro was the dominant completion cost. The native worker peaked at about 645 MiB RSS and used 5,243 CPU-seconds over its observed service lifetime on a 12-logical-CPU host. The ACP container used 183 MiB at an in-flight sample.

All 96 citations matched the recovered reading at their stored offsets. Nine were shortened, and the longest card excerpt had 25 words. The published set included 37 verbs and 15 phrases. A sample correctly resolved the contextual senses of *take down*, *break into* and *warehouse*. Two results for *supply* differed only in punctuation in the Spanish gloss, so new batches now deduplicate that case. All 285 WAV files passed a RIFF/WAVE header check, with three cards having partial audio. Chromium measured 415 ms between the word's `ended` and the source sentence's `play`. A **Bien** review persisted a one-day interval.

The timed run attached zero images and left 59 illustrations pending. A follow-up check discarded two abstract-sense mismatches and successfully retrieved and served one CC BY-SA 4.0 photograph for the concrete warehouse sense. The visual resolver now tries another qualifying candidate if the download fails. The ACP pilot has no authorized image generator, so pending illustrations remain visible as such. The five-card Phase 4.3 run took 30.8 s with a 16.0 s first card. Its shorter workload and warm assets make it unsuitable for extrapolating the chapter timings.

The subsequent targeted retry of two invalid candidates preserved all 96 published card IDs. Both candidates remained unresolved.
