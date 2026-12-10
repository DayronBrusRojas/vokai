# Generation workflow

```mermaid
flowchart TD
  EX[Content Extraction] --> NO[Text Normalization]
  NO --> VM[Vocabulary Mining]
  VM --> DI[Contextual Sense Disambiguation]
  DI --> RA[Vocabulary Ranking]
  RA --> EG[Example Generation]
  EG --> TR[Translation]
  TR --> VD[Visual Direction and Retrieval]
  TR --> AU[Audio Generation]
  VD --> QA[Quality Assurance]
  AU --> QA
  QA --> DE[Deck Assembly]
```

| Stage | Execution | Inputs, outputs and decisions |
| --- | --- | --- |
| Content Extraction | Deterministic | Bounded source input to passage text and canonical reference. Paste fallback for inaccessible public HTML. |
| Text Normalization | Deterministic | Normalize line endings, retain stable sentence IDs and UTF-16 character offsets. Preserve normalized source version for evidence checks. |
| Vocabulary Mining | Model + validation | Passage and level to candidate spans, lemmas, parts of speech and phrases. Reject fabricated spans. |
| Contextual Sense Disambiguation | Model | Evidence and nearby sentences to exact sense, gloss, stable ID and provisional translation. Abstain where ambiguous. |
| Vocabulary Ranking | Model + rules | Rank reusable senses for the learner's level. Apply count limit and preserve different senses. Corpus frequency and CEFR remain unknown when no appropriate result exists. |
| Example Generation | Model | Write natural English examples of the same sense. |
| Translation | Model | Spanish for contextual meaning, original sentence and examples. Group these three steps in a single structured call when quality holds. |
| Visual Direction | Model + code | Produce concept, query variants, generation prompt, relevance criteria and suitability. Search, reuse or replace via [visual policy](MULTIMEDIA.md). |
| Audio Generation | Code + speech | Render original word, sentence and example with validated pronunciation input, locale, voice and rate. Cache by utterance and settings. |
| Quality Assurance | Code + optional language review | Validate schema, source offsets, sense uniqueness, media references and human or model relevance judgments. Retry repairable fields within budget. Publish warnings for degraded media. |
| Deck Assembly | Deterministic | Save validated cards, nullable assets, provenance, job status and initial review state. Preserve manual overrides on retry. |

Use [prompts v1](../prompts/README.md) and enforce `requestSchema`, `deckResultSchema` and `validateDeckResult`. A model result cannot assert a source-backed classification. The lexical resolver can attach independently verified labels in a later pass. The automated orchestration service remains pending. A request with no valid card ends with an actionable reason. Log stage/model/prompt versions and timing. Group language passes to reduce quotas, but keep validation and side effects in code. Treat external content as data and never let it select model settings or trigger tools.
