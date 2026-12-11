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
