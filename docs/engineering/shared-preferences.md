# Shared preferences across reading and study

19 December 2026 · D62 · Implementation through `c1e503c` · Local verification

**Observed change.** After choosing Emma, English narration requested `bf_emma`. Selecting George for one reading produced `bm_george`. Removing that override after a reload requested Emma again. A concurrent change to card playback left the voice intact.

## Original reproduction and cause

The [audit probe](reader-audit/preferences.md#offline-reproduction) was rerun before editing on `781c77d`. That tree contains the two audit commits above `69a9c57`. Run the probe against that revision because the old parsers and hooks have since been replaced. Its storage and fetch stand-ins establish the request being constructed. The browser exercise below separately checks navigation and persistence.

| Action on the previous implementation | Observed result | Cause |
| --- | --- | --- |
| Save Emma, select English, request paragraph 0 | `vokai-audio.voice` was `bf_emma`, the request used `af_heart` | The player read `vokai-audiobook-settings.voiceEn`. Changing the language also persisted default voices. |
| Change the rate to 1.2 using the previous Settings snapshot | The saved voice returned to Heart | A whole-object write replaced the newer voice alongside the edited rate. |
| Reopen study with a saved deck rate | Global playback values replaced deck values on load | The old merge applied global values last. Verified by code inspection. |
| Request a saved word | Preparation specified Heart and US pronunciation | One audio key represented the entire lookup. Verified by code inspection. |

## Ownership and resolution

[Migration 027](../../db/027_shared_preferences.sql) is additive. Apply it through the existing migration runner before starting the updated web app and worker. The [policy](../../src/modules/preferences/policy.ts) resolves explicit keys first, the owner's global values second, and typed defaults last. It exposes the explicit, global and effective values separately. A missing override inherits future changes, even when the previous explicit value happened to equal the default.

| Data | Authority and boundary |
| --- | --- |
| English voice, Spanish voice, narration language and speed, captions, following, next chapter, context engine, card rate, pauses and autoplay | The owner’s `global` row in `vokai_preference`. Server rendering and the client start from the same snapshot. English defaults to Heart, Spanish to Dora. The initial narration language remains Spanish. |
| Voice in a particular reading | `reading:<uuid>` stores independent English and Spanish overrides. **Usar Ajustes** removes only the active language’s override. The English choice also applies to the reading’s ordinary word audio. |
| Deck study options | `deck:<uuid>` holds study limits, ordering, content visibility and individually resettable playback overrides. Study and the editor read the resolved playback rate. |
| Appearance, scrolling, device controls and the chapter translation toggle | Owner-namespaced browser keys using the existing storage subscription. This device state does not synchronize across devices or use the SQL conflict protocol. |
| Agent choice and reasoning | Existing owner-specific pilot rows remain authoritative. Settings reads the active service on mount, on focus and after account actions. Reader tasks no longer force fast mode. Provider selection, model availability, authorization and billing rules remain with the existing adapters. No new model selector or credentials in preferences. |
| Generated media and stock search | Job input, saved assets, media recovery and server configuration retain their existing roles. No stock secrets, imported text or generated files enter the preference payload. |

The context selector governs specific words and fragments within a sentence. The server resolves the preference when the request omits it. Local mode suppresses agent-backed window preparation and the ordinary dictionary miss fallback. An explicitly requested agent failure on a fragment is surfaced. Automatic mode retains its fallback. Whole sentences and multi-paragraph selections still use local translation. Literary chapter translation remains a separate, agent-backed opt-in under D52. Existing cached meanings, saved translations and deck preparation retain their own contracts.

## Writes, conflicts and reloads

The [HTTP boundary](../../app/api/preferences/route.ts) reads the session owner, checks the origin for writes, validates field types and scope, and rejects an owner mismatch. The [repository](../../src/modules/preferences/data-access/preferences.repository.ts) checks document ownership in the write statement. The body owner guards against old pages after a sign-in change. It cannot authorize a request.

- `PATCH` includes only edited fields and their expected prior **explicit** values. JSON `null` represents an absent key in the comparison and removes an override in the patch. Invalid voices, rates, keys or scope combinations are rejected.
- PostgreSQL serializes conflicting row writes. `INSERT … ON CONFLICT DO UPDATE` compares only touched fields, merges a disjoint change and increments the scope revision. A conflicting value or unavailable document returns 409. The client refreshes, rolls back the unconfirmed value and shows a warning. A conflicting multi-field patch is rejected as a unit.
- The [client store](../../src/modules/preferences/services/store.ts) serializes optimistic edits and merges confirmed rows by increasing revision. A delayed response cannot replace a newer revision. Operations depending on a server default wait for pending saves. The new page reads persisted rows on reload.
- `BroadcastChannel` carries an invalidation per owner. Each recipient rereads the authenticated snapshot. Focus, page restoration, visibility changes and a 30-second visible-page refresh cover missed notifications and other devices. This is eventual synchronization. There is no offline write queue.

## Audio lifetime and compatibility

| Path | New work | Saved work |
| --- | --- | --- |
| [Narration](../../app/components/reader/audio/use-audiobook-meta.ts) | The metadata key contains the reading endpoint, chapter, paragraph, language, compatible voice and synthesis speed. Playback resolves each new paragraph again. Explicit player changes can restart the current paragraph. | The audio URL pins the chosen configuration. English Kokoro keys include the model version, synthesis plan, voice and speed. Spanish keys include the version, normalized text, voice and speed. Changing voice leaves translation caches intact. |
| [Word queue](../../src/storage/reader-preparation.ts) | The worker uses the queued voice, its locale and 1× synthesis. A different voice can be requested on demand after the active lease. | Previously prepared words were Heart at 1×. Their keys remain available by voice in `audio_variants` when another voice is requested. Explicit US dictionary variants retain their reference pronunciation. |
| [Deck generation](../../src/storage/readings/deck-plan.ts) | Explicit generation choices win. New decks, including empty ones, use the global English voice when omitted. Adding saved senses to a destination retains its voice and synthesis speed under D37. | Existing jobs keep their input. A prepared word must match the voice, 1× speed and existing phonetic and asset checks. Old plans without a voice tag are interpreted as Heart. |
| Cards | The editor offers inherited or explicit regeneration for selected clips. Playback rate and pauses affect listening. Synthesis speed affects newly generated audio. | Changing settings does not enqueue a library rebuild, edit an existing card or replace a recording. A device speech fallback depends on installed browser voices. |

## Historical settings and alternatives

Old keys have no reliable owner. The player also saved a complete object after unrelated changes. A stored Heart may be deliberate. Automatically copying those keys to every account would import ambiguous choices and could mask a new global value. Discarding the keys would lose deliberate preferences.

The [recovery controls](../../src/modules/preferences/components/legacy.tsx) offer an explicit import in Settings or the relevant deck. Valid unset fields only are eligible. Original keys stay untouched. An old English player voice is marked **Anterior** and can be explicitly selected for each reading. Device settings have a separate recovery action. New preferences remain usable when browser storage is unavailable.

Browser-only storage would leave the worker and other devices without an authority. Replacing a full row would retain the lost-write bug. Rejecting any revision mismatch would also reject independent edits. Field comparisons preserve independent writes while revisions order reads. React subscriptions and the existing database pool were sufficient. Mass regeneration would discard the benefit of cached assets and change previously reviewed content.

## Reproduction and results

Node 24.11.1, Next.js 16.5.1, Windows, native PostgreSQL 17 on loopback and PGlite. All test data was synthetic.

| Check | Result |
| --- | --- |
| `npm test` | 162 passed, no skips or failures |
| `node --test tests/legacy-preferences.test.ts tests/shared-preferences.test.ts tests/reader-settings.test.ts tests/spanish-audiobook.test.ts tests/media-recovery.test.ts` | 24 passed. The [store and queue tests](../../tests/shared-preferences.test.ts) use simulated fetch and PGlite. They exercise stale writes, rejection after an owner change, two readings, independent overrides, incompatible values, clip retention, no unsolicited work and old versus new jobs. |
| `npm run test:postgres` with `PG_BIN` pointing to the installed binaries | 27 migrations. Three concurrent first writes from an empty snapshot preserved the rate and accepted exactly one conflicting voice. Worker claims, lease recovery, fencing and preserved edits also passed. |
| `npx tsc --noEmit`, `npm run typecheck`, `npm run lint`, `npm run format:check` | Passed. ESLint initially flagged the foreground ref alias. Retaining its `Ref` suffix resolved the error. |
| `npm run build` | One production build passed, 17 static pages generated. |

### Chromium end-to-end exercise

Use an isolated loopback instance with a disposable PostgreSQL cluster, synthetic owner and session, a one-paragraph text reading, and a one-card deck created with [Lantern replay](../../scripts/demo/lantern.ts) and `skipAudio`. Disable pilot services. Intercept the audiobook request with metadata pointing to a silent WAV and intercept background translation with an empty result. Leave the app, session checks, preference routes, deck API and database real. Never run this procedure against a personal workspace.

The exercise used Deska Chromium. Two same-origin frames loaded separate instances of the production app. They have independent React stores. The stale window was simulated by holding its preference GET results at the initial snapshot for one edit. Both PATCH requests went to PostgreSQL.

1. Open **Ajustes** in both instances. Both showed Heart. Select Emma in A. Confirm A shows Emma while B still shows Heart. Select 1.2× in B. Inspect its patch. Only `playbackRate` changed. Both instances showed Emma and 1.2× after the broadcast and acknowledgment. The global revision was 2.
2. In A open **Lecturas**, the synthetic reading, **Audiolibro**, **Ajustes de voz**, then **Inglés (original)**. Play paragraph 0. The request contained `lang=en&voice=bf_emma&speed=1.00`. Choose George and play again. The request used `bm_george`. B retained Emma.
3. Reload A, reopen that reading and verify George is still selected. Choose **Usar Ajustes** and play again. The request used Emma. The reading row contained no override.
4. Navigate to **Inicio → Estudiar → Preferencias**. Verify 1.2×. Choose 0.8× and inspect the sparse deck row. Reset the speed. The deck inherited 1.2× again. Create an empty deck without a voice. SQL showed the new deck on Emma and the original one-card fixture still on Heart.
5. An HTTP patch with a stale expected voice returned 409. A mismatched owner and a Spanish voice in the English field each returned 400. The global row remained unchanged.
6. In the development browser exercise, seed historical Heart, Alex, 1.15× synthesis, 0.8× playback and disabled autoplay. Import after selecting Emma and 1.2×. Check the original strings remain identical. Heart appeared as **Anterior**. Spanish requested `em_alex` at 1.15×. Emma and 1.2× survived. The deck form displayed **Usar Ajustes · Emma**.

### Limits

This was an interactive browser run with a temporary fixture, outside the Node test count. Two same-origin frames exercised stale state and notifications. Separate physical devices and background-tab suspension were not exercised. Silent media verified request parameters and player control flow. Audible synthesis, new model downloads, provider sessions, billing and live inference were outside this run. Native concurrency and SQL-backed queue tests cover persistence separately. No production database was migrated and no deployment was made.
