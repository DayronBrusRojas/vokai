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

## Phase 5 · One deck from a reading

A fresh import of the [same chapter](https://indratranslations.com/a-space-marine-got-a-status-window/a-space-marine-got-a-status-window-chapter-16-vs-psyker-1/) opened the reader in 3.08 s, including import. It recovered 4,137 words and retained 2,941 across 259 paragraphs, with 844 distinct written forms and 79 excluded blocks. The deterministic import made zero agent requests. Network access took 1.535 s, extraction took 0.061 s and cleanup took 0.011 s. The first contextual lookup took 7.13 s. An immediate cached repeat took 81 ms. A later browser check took 176–256 ms for cached expression and word requests. Separate end-to-end import-only, vocabulary-save and first-image times were unavailable.

One deck was generated from 100 saved senses using Gemini 4 Hydrogen at low effort. These are milestones from that single run.

| Milestone | Phase 5 | Phase 4.4 |
| --- | ---: | ---: |
| First published card | 7.304 s | 9.083 s |
| First audio | 41.575 s | — |
| 10 cards | 95.651 s | — |
| 30 cards | 432.760 s | 145.390 s |
| 50 cards | 635.166 s | 208.133 s |
| 70 cards | 1,007.213 s | 290.954 s |
| 100 cards | 1,358.107 s | Unreached |
| End of linguistic work | 1,384.718 s, 100 cards | 398.174 s, 96 cards |
| End of multimedia queues | 3,213.733 s | 891.723 s |

Kokoro produced 299 audio clips, all with valid RIFF/WAVE headers. Of the 100 cards, 99 had all three clips and one had partial audio. There were zero images attached, generated or retrieved for this run. The resolver left 81 illustrations pending. The earlier licensed warehouse photograph belongs to the Phase 4.4 follow-up. The native image probe produced no tool events or image data on the authorized ACP runtime. [Visual probe](MULTIMEDIA.md#phase-5--native-antigravity-image-probe)

The generation recorded 13 successful ACP executions. Contextual lookups in the same workspace recorded 103 successful and four unavailable attempts. Those counters cover the reader validation session, including exploratory lookups. Exact tokens and the trial's incremental subscription quota were unavailable. During the first 806 s of process observation the worker reached about 611 MiB RSS and used about 1,885 CPU-seconds. This sample covers part of the job. Audio took 3,199.5 s of recorded work and remained the dominant multimedia cost. The first card arrived earlier than in Phase 4.4, while the later milestones regressed. These jobs used different vocabulary selection routes and workloads, so the elapsed times cannot isolate the effect of any individual code change.

Verified on the local app with PostgreSQL and the private ACP pilot. A saved word and expression returned from the contextual cache, and the reader served a valid Kokoro WAV. TXT, DOCX, EPUB, PDF and paste used original test text for adapter checks. A separate isolated fixture verified that resaving the same sense preserves the edited gloss, another sense of the same lemma stays independent and an older position update leaves the latest saved position intact.

All 100 card references matched the original form at the stored paragraph offset and kept their exact citations. Chromium measured 408 ms from the end of the word audio to the start of the source sentence. A **Bien** rating on the benchmark deck persisted a one-day interval. At 320 and 390 CSS pixels, the navigation stayed inside the viewport and the contextual panel opened as a bottom sheet.

## Phase 5.1 · Smart Reader

### Diagnosis

The worker already kept one Kokoro model promise in its process and synthesized clips serially. It did not start a process per clip. Phase 5's `audioMs` included the audio-stage database update, phonetic planning, queue waits and synthesis. Its `phoneticsMs` included a database update for each card. The 3,199.5 s cannot be attributed entirely to inference or isolated to one change from Phase 4.4. Kokoro measurements now split queue, phonetic planning, cache lookup, model load, synthesis and WAV writing. The worker publishes the linguistic stage per batch and checkpoints audio and images independently. The same CPU process serves queued reader audio and deck audio, with interactive requests ahead of queued background clips.

The recorded warm cue was a 2.9 s word clip, and the warm sentence was 8.15 s. The table compares the same real-chapter utterances, voice, q8 model and playback speed on the local machine in two separate Node processes. Sentence values are medians of two clips. Desktop load was present and no host-level contention trace was taken.

| Kokoro measurement | ONNX runtime default | Two intra-op threads, idle spinning off |
| --- | ---: | ---: |
| Model load from local cache | 4.01 s | 2.06 s |
| Warm word synthesis | 7.63 s | 3.95 s |
| Warm sentence synthesis | 16.50 s | 11.68 s |
| CPU time per warm sentence | 43.38 s | 14.80 s |
| RSS at end of the probe | 448 MiB | 398 MiB |

The warm-word result remained above the 3 s target. The worker defaults to two intra-op threads. Set `VOKAI_KOKORO_THREADS=0` to select the original defaults when profiling a different host. The CPU evidence supports reducing ONNX contention. It does not isolate the source of every historical delay. [ONNX thread settings](https://onnxruntime.ai/docs/performance/tune-performance/threading.html)

### Translation experiment

A fresh import of the [same Indra Translations chapter](https://indratranslations.com/a-space-marine-got-a-status-window/a-space-marine-got-a-status-window-chapter-16-vs-psyker-1/) opened in 3.46 s, preserving 2,941 words and 259 paragraphs. The deterministic import used zero agent requests. One controlled comparison sent the same ten sentences to Gemini 4 Hydrogen at low effort. The runtime delivered a validated batch atomically. Time to the first usable sentence therefore equals batch latency.

| Strategy | First available / batch | JSON bytes | Agent requests | Exact term hits on 20 sampled taps |
| --- | ---: | ---: | ---: | ---: |
| Sentences only | 7.79 s | 1,383 | 1 | 0 |
| Sentences plus compact alignments | 10.50 s | 5,297 | 1 | 4 |

The aligned batch produced 35 grounded alignments. The test sampled the first two written forms of at least five letters in each sentence. It estimates availability for that sample. Vokai ships one aligned pipeline, validates exact English spans and falls back to the translated sentence when it lacks a reliable term match. A deeper consultation requires an explicit action. Provider token counts and incremental quota were unavailable. The observed quota snapshot was approximately 59% weekly and 77% in the five-hour window.

### Progressive reading and five-card check

The browser moved through the opening paragraphs, saved five meanings, then jumped to paragraph 90 and requested an unprepared term. The scripted interaction spanned 209 s with pauses between steps. The five prepared requests took 32–110 ms (median 54 ms, nearest-rank p95 110 ms). Saving took 30–53 ms (median 37 ms, p95 53 ms). The cold request took 4.47 s and returned the sentence translation. A cached reader WAV returned valid bytes in 254 ms when the browser made two requests. The direct cache path took 32–106 ms over five requests (median 47 ms). That measures download completion. The snapshot at deck creation recorded 43 translated sentences, four prepared linguistic entries and five prepared word audios. The trial also recorded interrupted and unavailable speculative requests during position changes. The viewport now keeps its window across small scroll movements and lets a cached lookup finish without aborting the in-flight batch. The lookup sheet and navigation fit at 320 and 390 CSS pixels.

The five-card deck published its first card in 7.06 s, finished linguistic work in 7.20 s and finished multimedia in 49.17 s. Four entries were reused. Kokoro supplied all 15 valid WAVs, including 11 cache hits from this reading and earlier runs. First deck audio was available at 19.14 s in this run. Newly enqueued decks can now publish a compatible saved word WAV alongside the card. The five-card run had zero attached images and three pending illustrations. The historical 100-card deck and its 299 WAVs were retained. The mixed-cache trial is too small to project 30–100 card times or infer the quota needed for a fresh run. The cumulative large run remains unmeasured.

## Phase 6 · Consumer flow

The two small live samples used the same public chapter, the connected Antigravity pilot and the existing native PostgreSQL workspace on December 11, 2026. The reader recovered 259 paragraphs and 2,941 words. The worker reported 1.86 s across access, extraction and cleanup for that import. The import-to-first-open measurement also includes the time before the reader requested the finished chapter, so it is not comparable to extraction latency.

| Measurement | Automatic URL deck | Deck from saved reading vocabulary |
| --- | ---: | ---: |
| Published cards | 3 | 1 |
| First card from worker start | about 87 s | 25 ms |
| Full job from worker start | 105.99 s | 9.13 s |
| Valid WAVs served | 8 | 3 |
| Reused WAVs | 3 | 2 |
| Attached images | 0 | 1 |
| Pending illustrations | 3 | 0 |
| Saved review | Bien, 1 day | Bien, 1 day |

The first automatic sample was run before automatic source analysis time was included in the generator's milestone clock. The 87 s estimate adds approximately 80 s of extraction and vocabulary selection to the 6.85 s publication milestone. The worker's elapsed job measurement includes all phases. Antigravity recorded 11 vocabulary batches and one enrichment request for this automatic run, each successful. Token counters were unavailable. The browser showed the persisted day activity after review.

The reader's *warehouse* lookup took 9.70 s in the browser and requested Antigravity. After it was saved, the existing example and pronunciation preparation finished before generation. The job associated the saved word WAV with the first card before preparing other clips. From job creation, the reader deck's first card took 1.04 s and media completion took 10.13 s. The attached licensed image took 9.06 s from worker start. [Visual diagnostics](MULTIMEDIA.md#phase-6--images-on-generated-decks)

## Phase 6.1 · Validación editorial

Se capturaron e inspeccionaron las ediciones local y pública en Chromium a 1440, 1920, 820, 390 y 320 px. La inspección corrigió el límite global de altura aplicado a las cubiertas, el campo estrecho a 320 px y la pérdida de Plus Jakarta Sans en el build de producción. La edición pública devolvió HTTP 200 con los recursos acreditados, y la ruta privada devolvió HTTP 404 en producción.

En una medición local del build de producción, el LCP fue de 1,06 s a 1440 px y 0,32 s a 390 px. La imagen principal optimizada transfirió 3.664 y 2.134 bytes, respectivamente. La portada cargó sus propios recursos sin solicitudes a terceros. Las portadas de secciones inferiores se cargan de forma diferida.

La prueba del navegador abrió un género, consultó y guardó *lantern*, reprodujo el audio, reveló la tarjeta, programó el repaso y actualizó el calendario del ejemplo. La demo hizo cero llamadas al agente y cero escrituras. Se comprobó la pausa, la conservación de la URL del formulario y la navegación interna a 1440, 390 y 320 px. Los originales PNG están en `data/local/phase61-evidence/` en el equipo de validación.

## Phase 6.2 · Recuperación de la biblioteca

La solicitud a `/api/decks` devolvía HTTP 503 y una conexión directa con la configuración de la aplicación devolvía `ECONNREFUSED` en `127.0.0.1:55471`. El clúster persistente existía en disco. Al arrancar ese clúster, la API respondió HTTP 200 y PostgreSQL confirmó 16 migraciones registradas hasta `016_reader_resource_measurements.sql`. Se encontraron los 23 mazos y las 9 lecturas existentes antes de probar dos importaciones en un espacio separado.

El worker arrancó con la misma configuración local y el piloto de Antigravity verificó la sesión existente con su comprobación de estado. La prueba HTTP importó un texto pegado y un TXT, volvió a abrir la lista de lecturas y comprobó el texto original por su identificador. Se reutilizó la base sin aplicar nuevas migraciones. El aviso de biblioteca muestra una indicación breve y deja el código técnico de almacenamiento en el servidor.

Chromium comprobó 320, 390, 820, 1440 y 1920 px. La demo conservó el texto original al pasar de la consulta a la tarjeta y actualizó el calendario con el intervalo de un día para **Bien**. Se probó la URL de inicio hasta el campo precargado, el acceso al lector, la pausa y el modo de movimiento reducido. Producción sirvió la portada estática y devolvió HTTP 404 para las cubiertas privadas.

En un recorrido automatizado local sobre el build de producción a 1440 × 900, el percentil 95 entre fotogramas fue de 21,1 ms en una muestra de 351 intervalos. Al tomar la muestra inicial había tres solicitudes de imagen con 172.764 bytes transferidos. El movimiento de los dos planos del hero se verificó durante el desplazamiento por sus distintas traslaciones. Estas medidas corresponden al equipo y la ejecución de validación.

## Phase 7 · Validación del estudio y el lector

La prueba de Chromium importó un texto original en un espacio aislado. Usó fichas lingüísticas controladas para probar el flujo con un conjunto reproducible y sin gastar cuota en cada repetición. La API, la preparación del mazo, el worker, Kokoro y las escrituras de PostgreSQL fueron los servicios locales de Vokai.

| Prueba | Resultado |
| --- | --- |
| Audio | La primera palabra sonó al entrar. Al revelar se reprodujeron palabra, oración y ejemplo. En la última pasada las pausas observadas entre `ended` y `playing` fueron de 402 y 403 ms con el ajuste de 400 ms. Cambiar de tarjeta interrumpió la secuencia. |
| Persistencia | PostgreSQL registró las cuatro valoraciones. Los intervalos observados fueron 10 minutos, 1 día, 1 día y 3 días. El mazo pasó de tres a cuatro tarjetas conservando los tres IDs, sus audios y sus repasos. |
| Sentidos | `charge` y `charged` como cobrar ocuparon una sola tarjeta. Cargar una batería y acusación conservaron tarjetas independientes. Marcar un sentido como conocido dejó los demás intactos. |
| Concurrencia | Cuatro guardados simultáneos conservaron la corrección del significado. Cuatro intentos simultáneos de añadir el sentido existente devolvieron el estado de pertenencia y dejaron las tarjetas intactas. |
| Preferencias | Se reprodujo la muestra de Emma. Voz, velocidad de 0,8×, pausa de 500 ms y reproducción automática desactivada sobrevivieron a la recarga. |
| Diseño | Ajustes, lector, consulta, anverso, reverso y valoraciones se comprobaron a 320, 390, 768, 1024, 1440 y 1920 px. Se comprobó el movimiento reducido y una expresión larga con ejemplo extenso y sin imagen. |

La migración 017 quedó registrada en PostgreSQL. El piloto autorizado de Antigravity verificó su sesión y resolvió `bank` como orilla del río en una prueba independiente con un pasaje original. La grabación de pantalla usa la pista WAV de Kokoro sincronizada con los eventos registrados por el navegador. Las capturas y grabaciones se guardan fuera de Git.
