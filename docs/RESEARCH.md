# Research

Sources reviewed 2026-12-10. [AI providers](AI_PROVIDERS.md), [Deska](DESKA_INTEGRATION.md), [media](MULTIMEDIA.md), and [infrastructure](COST_MODEL.md) have separate evidence notes.

| Topic | Evidence and next check |
| --- | --- |
| Web extraction | [Mozilla Readability](https://github.com/mozilla/readability) parses article DOMs. Test noisy sites, exact normalized evidence, and access failures without bypassing controls. [PDF.js](https://mozilla.github.io/pdf.js/) and [EPUB 3.3](https://www.w3.org/TR/epub-33/) are later paths. |
| Frequency | [wordfreq](https://github.com/rspeer/wordfreq) publishes code and dataset-specific rights. Check release and attribution before redistribution. A form's frequency does not establish sense-specific frequency. |
| Dictionary, idioms and phrasal verbs | [Wiktionary data rights](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) warrant attribution, share-alike and individual entry review. Keep granular citations and verify rights prior to reuse for expressions and phrasal verbs. |
| Pronunciation | [CMUdict](https://github.com/cmusphinx/cmudict) provides US pronunciations with its license. ARPAbet needs an explicit IPA mapping. Multiple variants need a sense- or grammar-specific choice. Wiktionary IPA can be sourced with matching dialect, sense and license after review. |
| CEFR | [English Vocabulary Profile research](https://www.cambridge.org/core/journals/english-profile-journal/article/completing-the-english-vocabulary-profile-c1-and-c2-vocabulary/418955FC7ED2455E98A499BC40C2C816) supports sense-level evidence. Verify access and reuse rights. A model band remains an estimate. |
| Export and review | [Anki packaging](https://docs.ankiweb.net/manual/exporting) and [deck options](https://docs.ankiweb.net/manual/deck-options) inform future media export and FSRS testing. Preserve review timestamps for migration. |
| Similar products | [Migaku](https://migaku.com/), [LingQ](https://www.lingq.com/en/), [Misu](https://misu.io/) and [AnkiDecks](https://www.anki-decks.com/) show overlap. Test whether whole-passage mining with precise meanings and editability saves time. No superiority has been verified. |

Use rights-cleared media and passages in Git and the demo. Explain outbound data use, especially on free provider tiers. Record publisher, source URL, license, version and scope for every source-backed lexical label and visual asset.
