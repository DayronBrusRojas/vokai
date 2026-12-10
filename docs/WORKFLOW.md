# Generation workflow

```mermaid
flowchart LR
  QUEUE[Save queued job] --> EX[Extract and normalize]
  EX --> VM[Select contextual vocabulary]
  VM --> EN[Resolve meaning, then translate in groups of four]
  EN --> QA[Validate evidence and bilingual fields]
  QA --> IMG[Search licensed images]
  IMG --> TTS[Render contextual audio]
  TTS --> DE[Publish deck]
  DE --> REV[Save review and next date]
```

- **Input** Pasted text or an operator-approved public HTTPS article. Normalize with stable sentence IDs and UTF-16 offsets. Keep the 12-card trial limit in the app input. The worker uses up to four candidates per enrichment call.
- **LLM stage one** Mine, rank, and select candidate expressions against exact source occurrences. Keep a distinct sense possible across sentences. The model cannot select the provider, the tools or the network target.
- **LLM stage two** Disambiguate the candidate, produce an English gloss and example, estimated difficulty and CEFR, and a visual query. A separate structured pass translates the meaning, source sentence and example into Spanish, so the model does not mix the output languages. Use the [versioned prompts](../prompts/README.md) and local JSON-schema response formats. The model may retry a malformed result once. Reject repeated examples, non-translations and missing evidence. Human review is required for broad language quality validation.
- **Media** Search Wikimedia using the contextual query and conservative metadata matching. The vocabulary noun must appear in both the query and candidate title. Download only eligible matching thumbnails into persistent storage. Kokoro serializes synthesis, saves cached WAVs and marks unavailable roles. Device speech is an explicit playback fallback.
- **Publication** Persist the completed card array in one transaction boundary and expose real progress by stage and card count. Failed jobs are retryable. The worker renews its lease while running and can resume by replay. PostgreSQL serializes edits and immutable review events under the owning deck.

Phase 2 uses separate model requests for mining, contextual enrichment and translation. Generation accepts a limited passage, and source citations store exact normalized slices. Frequency and IPA remain unknown without independently verified lexical evidence. A generated CEFR label remains an estimate.

## Verified Phase 2 run

A real submission in Vokai generated the telescope card from "We used the telescope to see the moon." The browser revealed "Usamos el telescopio para ver la luna." and the new example was independently checked in the displayed result. The browser fetched and decoded the word (1.48 s), source (2.68 s), and example (4.53 s) WAVs from the owned deck. The user flow saved a "Bien" review in the native local PostgreSQL database. Run the [live smoke script](https://github.com/DayronBrusRojas/vokai/blob/main/scripts/smoke-live.ts) against a running local app, worker, PostgreSQL and llama.cpp to repeat the API exercise with new data.

The browser telescope deck had no accepted image. A later quality check caught an unrelated lantern in a trial and the image policy now rejects this mismatch by checking the vocabulary noun in both the query and image title. A separate live Wikimedia retrieval and cache test downloaded the CC BY 4.0 photo [Red Fox drinking from a lake in Gennevilliers](https://commons.wikimedia.org/wiki/File:Red_Fox_drinking_from_a_lake_in_Gennevilliers,_France.jpg). The URL branch separately extracted and bounded the public Wikipedia article about gravel. No live Deska MCP integration ran. No Oracle VPS resource check or deployment took place.
