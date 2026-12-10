# Research notes

Sources consulted on **2026-12-10**. Product sites establish what vendors advertise. Comparative timings, language quality, and learner benefit still need tests.

## Technical research

| Topic | Evidence and open work |
| --- | --- |
| Web and document extraction | [Mozilla Readability](https://github.com/mozilla/readability) extracts article content from a DOM. Test clean text, source offsets, navigation noise and rejection cases. [PDF.js](https://mozilla.github.io/pdf.js/) is a PDF parser candidate. Check selectable text and reading order. [EPUB 3.3](https://www.w3.org/TR/epub-33/) defines a reading order for future chapter extraction. |
| Contextual meaning | [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) are provider candidates. Test polysemy, word forms and phrases across short and long contexts. Schema validity alone cannot establish correctness. Use hand-reviewed English/Spanish examples and require source evidence. |
| Frequency | [wordfreq](https://github.com/rspeer/wordfreq) provides multilingual frequency estimates from corpora. Verify redistribution terms, release age, normalization and phrasal coverage. Record the dataset, version and match granularity. Avoid inferring sense-specific frequency from a token score. |
| CEFR | The [English Vocabulary Profile research](https://www.cambridge.org/core/journals/english-profile-journal/article/completing-the-english-vocabulary-profile-c1-and-c2-vocabulary/418955FC7ED2455E98A499BC40C2C816) supports investigating meaning-specific levels. Verify permitted reuse and access. A model label remains an estimate unless matched to a cited source. |
| Speech | [MDN SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis) documents browser speech and voice discovery. [Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/text-to-speech) is an optional TTS candidate. Compare voice availability, intelligibility, heteronyms in context, playback latency, usage terms and exported media. |
| Images | [Wikimedia Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) describes file-specific rights and attribution. Compare licensed search with generation on concrete and abstract senses. Check relevance, rights, latency and cost. |
| Anki and scheduling | [Anki export documentation](https://docs.ankiweb.net/manual/exporting) describes packaged decks with media. The [text import guide](https://docs.ankiweb.net/manual/importing/text-files) covers UTF-8 and field mapping. Test candidate writers by importing and reimporting actual cards. [Anki deck options](https://docs.ankiweb.net/manual/deck-options) documents FSRS. Measure the benefit before switching from a simple demo scheduler. |
| Persistence | [SQLite deployment guidance](https://sqlite.org/whentouse.html) supports evaluating a single-host demo. Check host volume, concurrent claims, process restarts and backups before selecting deployment. |
| Deska | [Community panel documentation](https://www.deska.dev/docs/community-panels) covers permissions and review. [MCP for panels](https://www.deska.dev/docs/panel-mcp) covers agent-facing actions. Verify current submission and installation instructions and test the same app flow from the desktop panel. |

## Competitor observations

| Reference | Observed overlap |
| --- | --- |
| [Anki](https://docs.ankiweb.net/manual/deck-options) | Configurable reviews and scheduling. Its media packages set an interoperability target. |
| [Migaku](https://migaku.com/) | Learners use real content for sentence mining and card creation. |
| [LingQ](https://www.lingq.com/en/) | Learners import content and learn vocabulary while reading and listening. |
| [Misu](https://misu.io/) | Advertises automatic artwork, examples, meaning and audio, plus text scanning, retention of an original sentence, editing and spaced review. |
| [AnkiDecks](https://www.anki-decks.com/) | Advertises automated card generation from materials including documents and notes, with export to Anki. |

Test whether passage-level vocabulary selection with source evidence saves effort after edits, yields relevant words for the learner level, and delivers trustworthy bilingual cards. Individual features in this combination already have precedents.

## Rights, privacy and extraction

Prefer team-written, appropriately licensed, or verified public-domain demo materials. Public access alone does not grant republication rights. Record source permission and attribution, keep source quotes relevant to study, and avoid publicly redistributing learner documents by default. Respect site access rules, robots policies and rate limits. When extraction fails, accept only paste or upload from material the user is allowed to use. Document retention and deletion for source text and media. Show when excerpts go to third-party services and scope network input, provider payloads, and logs to the minimum needed.
