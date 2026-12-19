# Which voice does Vokai actually request?

Reader audit · 2026-12-19 · `69a9c57` · Observations and proposals only

**Reproduced at the request boundary.** Choosing Emma for new decks leaves a fresh English audiobook request on Heart. Separately, code inspection shows that saved-word preparation and US dictionary pronunciation fix the voice to Heart. These are three distinct paths. The first two use different preference sources or constants. The third serves a US pronunciation reference. Changing all three together could make the audio disagree with the displayed IPA.

The [Settings label](../../../app/components/settings/settings-view.tsx#L90) says “Voz para nuevos mazos”. That matches [D38](../../DECISIONS.md). Extending inheritance to reading would change that contract. D37 protects the destination deck when compiling saved senses. D43 and D49 distinguish Spanish narration and US pronunciation.

## Offline reproduction

Node 24.11.1, installed TypeScript, a Map for browser storage, stand-ins for two React hooks and an intercepted fetch. The probe calls the existing save/load functions, player parser and metadata request builder. It does not mount React, exercise browser events, request a real passage, contact a server or synthesize audio.

| Input | Observed in the same process |
| --- | --- |
| Fresh storage, save `bf_emma` and read back | `vokai-audio.voice` is `bf_emma` |
| Switch the default player to English and request paragraph 0 | `lang=en&voice=af_heart&speed=1.00` |
| Set player to George, change deck preference to Michael, request paragraph 1 | `lang=en&voice=bm_george&speed=1.00` |
| Switch to Spanish, request paragraph 2 | `lang=es&voice=ef_dora&speed=1.00` |
| Write rate 1.2 using the original Settings snapshot | Voice reverts to `af_heart`. This models stale state, without simulating browser timing. |

Run the following from the repository root via `node --input-type=commonjs` on stdin. The assertions characterize this revision. Reverse the first English request and stale-write expectations when the new contract is approved.

```js
const ts = require("typescript"),
  fs = require("node:fs");
const assert = require("node:assert/strict");
const store = new Map();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  },
});
const hooks = { useRef: (current) => ({ current }), useCallback: (fn) => fn };
function load(path) {
  const fileName = "app/components/" + path;
  const { outputText } = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const mod = {};
  Function(
    "exports",
    "require",
    outputText,
  )(mod, (id) =>
    id === "react"
      ? hooks
      : id.endsWith("/domain/decks")
        ? require("./src/domain/decks.ts")
        : {},
  );
  return mod;
}
const audio = load("study/maze-options.tsx");
const options = load("reader/audio/audiobook-options.ts");
const { useAudiobookMeta } = load("reader/audio/use-audiobook-meta.ts");
const requests = [];
globalThis.fetch = async (url) => {
  requests.push(url);
  return Response.json({ audioUrl: "fixture" });
};
(async () => {
  const tab = audio.loadAudioSettings();
  audio.saveAudioSettings({ ...tab, voice: "bf_emma" });
  assert.equal(audio.loadAudioSettings().voice, "bf_emma");
  const player = () =>
    options.parseSettings(localStorage.getItem(options.STORAGE_KEY));
  const meta = useAudiobookMeta(1, "/api/readings/fixture");
  await meta(0, { ...player(), lang: "en" });
  localStorage.setItem(
    options.STORAGE_KEY,
    JSON.stringify({ ...player(), lang: "en", voiceEn: "bm_george" }),
  );
  audio.saveAudioSettings({
    ...audio.loadAudioSettings(),
    voice: "am_michael",
  });
  await meta(1, player());
  await meta(2, { ...player(), lang: "es" });
  console.log(requests);
  assert.deepEqual(
    requests.map((url) => new URLSearchParams(url.split("?")[1]).get("voice")),
    ["af_heart", "bm_george", "ef_dora"],
  );
  audio.saveAudioSettings({ ...tab, rate: 1.2 });
  console.log("stale tab", audio.loadAudioSettings().voice);
  assert.equal(audio.loadAudioSettings().voice, "af_heart");
})();
```

## Preference ownership today

| Surface | Source and consumers | What survives or diverges |
| --- | --- | --- |
| New cards | [Settings](../../../app/components/settings/settings-view.tsx) initializes component state with [loadAudioSettings](../../../app/components/study/maze-options.tsx) and writes a whole browser object. [Creation](../../../app/components/workspace/use-deck-mutations.ts) passes its latest voice into the [form](../../../app/components/workspace/create/deck-input.ts). | Explicit form voice wins, otherwise the saved voice. [Deck schema](../../../src/domain/decks.ts) defaults to Heart and speed 1. The form's synthesis speed differs from playback rate. [Empty decks](../../../src/storage/decks.ts#L180) start on Heart. The browser key has no owner or document ID. |
| Saved senses and generation | [Compile action](../../../app/components/reader/vocabulary/use-vocabulary-actions.ts#L141) reads the saved voice. [Reading plan](../../../src/storage/readings/deck-plan.ts#L166) prefers destination voice and fixes speed at 1. [Deck storage](../../../src/storage/decks.ts#L216) persists input. [Worker](../../../scripts/worker.ts) and [media lane](../../../src/workflow/generation/media-audio.ts) consume it. | The generic [deck POST](../../../app/api/decks/route.ts) accepts submitted preferences for an append. Avoid assuming every append follows the saved-sense rule. Check empty, automatic, manual and reading paths separately. Changing browser storage does not itself enqueue regeneration. |
| Study | [Study view](../../../app/components/study/study-view.tsx) loads and saves [per-deck prefs](../../../app/components/study/session/study-prefs.tsx) under `vokai-study-prefs:<id>`. [Study options](../../../app/components/study/maze-options.tsx) keep limits/order in `vokai-deck-options:<id>`. | On load the global browser audio values overwrite saved deck playback toggles, rate and pause. A deck edit can disappear on reopen. Defaults are rate 1, pause 400 ms and autoplay enabled. Existing clips remain assets. |
| Reader player | [Player](../../../app/components/reader/audio/reader-audiobook.ts#L66) subscribes via [useStoredState](../../../app/components/ui/use-stored-state.ts) to `vokai-audiobook-settings`. [Parser](../../../app/components/reader/audio/audiobook-options.ts) spreads saved JSON over ES, Dora, Heart and speed 1. [Request builder](../../../app/components/reader/audio/use-audiobook-meta.ts) sends voice explicitly. | All readings share this key. Even a language change writes the full object including default voices. There is no reliable marker of deliberate choice. A valid JSON object with invalid types can reach `speed.toFixed`. The [route](../../../app/api/readings/%5Bid%5D/audiobook/route.ts) independently defaults invalid voices by language. |
| Reader word audio | [Worker preparation](../../../src/workflow/reader-preparation.ts#L83) fixes US, Heart and speed 1. [Queue](../../../src/storage/reader-preparation.ts) uses one `audio_key` per lookup. [Reuse](../../../src/workflow/generate.ts#L1013) checks Heart, speed 1, pronunciation variants and WAV. | Simply replacing the constant would risk mislabeling a prepared clip or returning an old voice. Distinguish this path from [pronunciation](../../../app/api/pronunciation/route.ts) with fixed US phonemes and the [explicit card edit](../../../src/workflow/card-actions.ts). |
| Appearance and translation visibility | [Reader hook](../../../app/components/reader/shell/reader-hooks.ts) uses `vokai-reader-settings` with [v2 migration](../../../src/domain/reader-settings.ts). [Chapter view](../../../app/components/reader/page/use-chapter-translation.ts) uses `vokai-reader-chapter-translation`, default off. | Browser-wide, independent of saved reading progress. `useStoredState` provides a hydration fallback and per-key notifications. Settings' separate `useState` snapshot does not subscribe to them. |
| Context engine | [Settings](../../../app/components/settings/context-engine-settings.tsx) fetches agent state once. [Engine](../../../app/components/reader/lookup/context-engine.ts) defaults to `auto` in `vokai-context-engine`. [Lookup](../../../app/components/reader/lookup/use-word-lookup.ts) reads it for specific words and selections. | The [word route](../../../app/api/readings/%5Bid%5D/vocabulary/route.ts#L340) propagates explicit agent errors. [Fragments](../../../src/modules/selection-meaning/services/explain-selection.ts#L105) can fall back locally even on `AgentFailure` with explicit `agent`. Whole sentences and [multi-paragraph selections](../../../src/modules/selection-meaning/services/translate-passage.ts) can take a local path. |
| Chapter and audio translation | [Literary translation](../../../src/modules/chapter-translation/services/literary-translation.ts) needs a connected agent on a cache miss (D52). [Spanish narration](../../../app/api/readings/%5Bid%5D/audiobook/route.ts#L98) prefers a saved literary paragraph, then its local translation cache, then local translation. | Paragraph caches use source hashes. [Local lookup translation](../../../src/workflow/contextual-lookup.ts#L15) keeps up to 400 trimmed strings per process. A voice change must preserve translations. The player caches metadata by chapter, paragraph, language, voice and speed within the hook, omitting reading ID. Test navigation with reused component instances before claiming cross-reading reuse. |
| Media | [Kokoro](../../../src/providers/kokoro.ts#L346) keys English audio by model version, synthesis plan, voice and speed. [Stock search](../../../src/storage/settings.ts) reads server configuration or environment. [Media recovery](../partial-media-recovery.md) preserves edits. | Search credentials are server-only. Preserve optional images, manual replacements, compatible clips and independent lane checkpoints. Never include stock credentials in a preference response. |

## Acceptance criteria for the first change

1. Define a pure, typed resolver under `src/modules/preferences/policy.ts`. For eligible fields apply explicit task or document value, then owner value, then typed system default. A missing override means inherit. Return effective value and source. Make “Usar voz de Ajustes” remove the override. Keep fixed reference pronunciations and distinct EN/ES voices.
2. Put shared preferences and sparse overrides behind owner checks and Zod validation. Use an additive SQL migration with the existing PostgreSQL pool, an internal repository and `server.ts`. Keep theme, wake lock and device controls local. Use a stable SSR snapshot and a single subscription for both screens. Patch changed keys with revision checks, refetch on conflicts and merge only disjoint edits. Reject stale same-field writes. Ignore late responses after navigation or sign-out.
3. Import legacy values only after owner confirmation when ambiguous. Never infer that a stored Heart value was an intentional override. Do not discard the old key before a successful migration. A new device with defaults must never overwrite saved owner values. Validate corrupt/blocked storage and unavailable server behavior.
4. Resolve at enqueue for new jobs. Store the immutable effective configuration and revision alongside job input. For playback, apply a changed preference to the next new request, drop incompatible prefetched entries and ignore late responses. Tag prepared audio with actual voice, locale and speed before broader reuse. Keep old assets playable, with regeneration only on request.
5. Add isolated repository, route and worker tests plus browser tests with synthetic readings and intercepted media. Verify two tabs changing different fields, reload, Settings → reader → study → reader, two documents with one override then reset, ES independence, fixed US reference, new vs resumed jobs, lost authorization, no unsolicited synthesis and unchanged review/asset IDs. Existing [reader](../../../tests/reader-settings.test.ts), [speech](../../../tests/spanish-audiobook.test.ts) and [recovery](../../../tests/media-recovery.test.ts) tests leave the cross-screen contract uncovered.
