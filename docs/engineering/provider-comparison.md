# Live provider comparison and reasoning-effort ablation

2026-12-20 04:46–04:49 UTC · Runner commit `354f55a` (passed as `VOKAI_EVAL_COMMIT`, clean build) · Manifests [`provider-compare-v1`](../../evals/experiments/provider-compare-v1.json) and [`effort-balanced-v1`](../../evals/experiments/effort-balanced-v1.json) · [Guard and protocol](live-evaluation.md)

**8 real requests: 4 for the provider comparison and 4 for the effort ablation. All 8 answered with a matching prompt trace. Claude Code was unavailable. With eight cases per arm the result is exploratory. The semantic labels are AI-proposed and still need human review.**

## Setup actually used

| Item | Value |
| --- | --- |
| Task | `combined@v2`, template `4b34e833…`, assembled `648fcd4f…7d739`, identical in all 8 traces |
| Cases | `dev-poly-01..03`, `dev-phr-01..02`, `dev-het-01..03` (subset hash `024b9b4b…`). Two batches of four. Holdout never read |
| Request content | The same candidate shape as production: lemma, form, sentence and CMUdict `phoneticOptions` for heteronyms. No expected label, sense or offset |
| Antigravity | Antigravity ACP in the production service. Model reported by ACP: `Gemini Helium · low` (fast) and `· medium` (balanced). The deployed image predates version reporting. It installs the pinned ARM64 archive 1.6.0, whose SHA-512 is checked at build time |
| Codex | Codex CLI `0.177.3` in the production service. Reported effort `low`/`medium`. **No model reported** |
| Claude Code | Not run. No signed-in Claude profile exists on the server |
| Ledgers | Study 4/12, effort study 4/4, global 8/52. No retries and no failed attempt |

**Deviation from the approved plan.** The founder chose fresh isolated profiles. Those containers were built and started, but nobody signed in. Asked again, the founder left the decision to me. The runs used the already-authorized production profiles under these conditions: 0 active deck jobs and 0 running analyses right before each run, each service idle with a valid session, and direct calls to the agent service, so Vokai's execution history and user data were untouched. The Antigravity profile policy disables paid credits. For Codex, plan-only billing comes from the ChatGPT account settings, which Vokai cannot read.

## First pass, `fast` mode

| Arm | Requests | Published | Schema | Candidate identity | Sense triage | Known-bad triage | Heteronym pronunciation | Latency per batch | Tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Antigravity | 2 | 8/8 | 8/8 | 8/8 | 6/8 | 2/8 | 0/3 | 7.0 s, 6.8 s | Not reported |
| Codex | 2 | 8/8 | 8/8 | 8/8 | 5/8 | 1/8 | 1/3 | 15.3 s, 14.0 s | 9,245 and 9,386 (provider) |
| Claude Code | 0 | — | — | — | — | — | — | — | — |

## Effort ablation, `balanced` mode

| Arm | Requests | Published | Sense triage | Known-bad triage | Heteronym pronunciation | Latency per batch | Tokens |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Antigravity | 2 | 8/8 | 8/8 | 0/8 | 2/3 | 8.7 s, 10.5 s | Not reported |
| Codex | 2 | 8/8 | 6/8 | 1/8 | 2/3 | 13.7 s, 13.9 s | 9,236 and 9,376 (provider) |

*Sense triage* and *known-bad triage* match the Spanish meaning against synonym lists in the dataset. Those labels are `ai_proposed`, so the columns are heuristics, not accuracy. Citation integrity and UTF-16 offsets are not provider outputs in `combined@v2`: Vokai builds the excerpt from the sentence and the form it sent. The earlier chapter run measured them at 96/96.

## What the data supports

1. **Structure is solved for these arms.** All 32 entries were schema-valid with correct candidate identity and kept phrasal particles. The [offline ablation](../../evals/experiments/ablation-v2.json) replays them through three validator levels: structured only, production schema, and full validators. All three accept the same 16 first-pass entries. On this sample the validators rejected nothing. Every detected problem was semantic.
2. **The heteronym cases are underdetermined.** `combined@v2` sends the form and the sentence but not which occurrence is meant. In "The wind made her wind the clock" and "He will lead the team away from the lead pipes" the case expects the second occurrence. At `fast`, Antigravity chose the first occurrence twice (*viento*, *dirigir*), and Codex once (*dirigir*). These count as known-bad in triage, but they reflect the request contract more than model quality. This is why occurrence identity (`vocabulary@v3`) is a separate study. No more requests were spent on heteronyms until that contract is registered.
3. **Equivalent pronunciation.** For *record* (verb) several arms chose CMUdict `record(3)` /rɪ.ˈkɔrd/ rather than `record` /rə.ˈkɔrd/. Both are verb pronunciations. The strict evaluator counts it as wrong. Read the pronunciation column with that in mind.
4. **Effort.** At `balanced`, Antigravity switched both ambiguous heteronyms to the second occurrence (*dar cuerda*, *plomo*) and average latency rose about 40 %. Codex changed only *wind* and kept a similar latency and token count. With one sample per case this does not show that higher effort is better.
5. **Speed.** Antigravity answered a batch of four in about 7 s at `fast` and Codex in about 14–15 s. These are single-host wall-clock times through Vokai's service, including CLI start-up.

No statistical superiority is claimed. The deterministic results stand without the human review. The semantic columns stay preliminary until the founder or another reviewer fills in the sheet below.

## Blind review sheet

Mark each row ✓ (correct in context), ✗ (wrong) or ? (unsure). Equivalent Spanish wording is acceptable. Rows come from the `fast` first pass and are ordered by a hash, so the provider is hidden. The key stays in the ignored local results directory until the review is returned.

| ID | Oración | Palabra | Sentido propuesto | Traducción de la oración | Ejemplo | ¿Correcto? |
| --- | --- | --- | --- | --- | --- | :---: |
| R01 | He will lead the team away from the lead pipes. | **lead** | dirigir; guiar | Guiará al equipo para alejarlo de las tuberías de plomo. | She will lead the team through the project. | |
| R02 | They had to record the record. | **record** | grabar; registrar | Tuvieron que grabar el disco. | Please record the meeting so we can review it later. | |
| R03 | She runs a small bakery near the station. | **runs** | dirigir; llevar (un negocio) | Dirige una pequeña panadería cerca de la estación. | My brother runs a small hardware store downtown. | |
| R04 | The wind made her wind the clock. | **wind** | dar cuerda | El viento hizo que ella le diera cuerda al reloj. | She winds the clock every morning before breakfast. | |
| R05 | The guard drew his sword from the scabbard. | **drew** | desenvainar; sacar (un arma) | El guardia desenvainó su espada. | The knight drew his dagger to defend himself. | |
| R06 | He refused to give up despite the rain. | **give up** | rendirse; dejar de intentarlo | Se negó a rendirse a pesar de la lluvia. | After several failed attempts, she refused to give up. | |
| R07 | He was charged with fraud after the audit. | **charged** | ser acusado formalmente de un delito | Fue acusado de fraude después de la auditoría. | The company director was charged with bribery. | |
| R08 | She runs a small bakery near the station. | **runs** | regentar una pequeña panadería | Ella regenta una pequeña panadería cerca de la estación. | They run a family café in town. | |
| R09 | He was charged with fraud after the audit. | **charged** | acusar formalmente; imputar | Fue acusado de fraude tras la auditoría. | The police charged the suspect with theft yesterday. | |
| R10 | They had to record the record. | **record** | grabar | Tuvieron que grabar el disco. | Please record the meeting so we can review it later. | |
| R11 | She broke down after hearing the news. | **broke down** | derrumbarse emocionalmente; romper a llorar | Se derrumbó al escuchar la noticia. | He broke down in tears when his dog passed away. | |
| R12 | He will lead the team away from the lead pipes. | **lead** | dirigir | Él guiará al equipo lejos de las tuberías de plomo. | She will lead the new project starting Monday. | |
| R13 | The guard drew his sword from the scabbard. | **drew** | desenvainar | El guardia desenvainó su espada de la vaina. | The knight drew his sword as the enemy approached. | |
| R14 | The wind made her wind the clock. | **wind** | viento | El viento la hizo dar cuerda al reloj. | A strong wind blew the leaves across the street. | |
| R15 | He refused to give up despite the rain. | **give up** | rendirse | Se negó a rendirse a pesar de la lluvia. | Do not give up when the task gets difficult. | |
| R16 | She broke down after hearing the news. | **broke down** | romper a llorar | Ella rompió a llorar después de oír la noticia. | He broke down when he heard that his friend had died. | |

## Reproduce

```bash
npm run eval:live -- evals/experiments/provider-compare-v1.json            # plan, /activity and /check only
npm run eval:live -- evals/experiments/provider-compare-v1.json --execute  # at most 12 requests
npm run eval:score -- evals/experiments/provider-compare-v1.json           # offline scoring and review sheet
node --experimental-strip-types evals/runners/ablation-replay-cli.ts       # offline validator ablation
```

Raw captures, budget ledgers and the review key stay in `evals/results/local/` and on the private host. They are not committed: the per-case outputs would reveal the providers before the blind review.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call study metadata](../benchmark/2026/captures.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
