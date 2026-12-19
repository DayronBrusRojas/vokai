import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  changePreferences,
  preferenceSnapshot,
  preferencesFor,
} from "../src/modules/preferences/server.ts";
import {
  narrationRequest,
  preferenceChange,
  resolvePreferences,
  type Scope,
  type Patch,
} from "../src/modules/preferences/policy.ts";
import { createPreferenceStore } from "../src/modules/preferences/services/store.ts";
import {
  claimReaderAudio,
  enqueueReaderAudio,
  finishReaderAudio,
} from "../src/storage/reader-preparation.ts";
import {
  lookupForAudio,
  audioForVoice,
  updateReadingTerm,
} from "../src/storage/readings.ts";
import {
  createEmptyDeck,
  enqueue,
  claimJob,
  pauseLeasedJob,
} from "../src/storage/decks.ts";
import { lanternInput } from "../scripts/demo/lantern.ts";

test("owner preferences through the client store, SQL and worker queues", async (t) => {
  const db = new PGlite();
  const previous = process.env.DATABASE_URL,
    originalFetch = globalThis.fetch;
  const global = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const pool = global.vokaiPool;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
    globalThis.fetch = originalFetch;
    global.vokaiPool = pool;
    await db.close();
  });
  for (const file of (await readdir("db"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile("db/" + file, "utf8"));
  const query = async (sql: string, params?: unknown[]) => {
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows };
  };
  process.env.DATABASE_URL = "in-memory";
  global.vokaiPool = { query, connect: async () => ({ query, release() {} }) };
  const owner = crypto.randomUUID(),
    other = crypto.randomUUID(),
    id = crypto.randomUUID(),
    second = crypto.randomUUID();
  const reading: Scope = `reading:${id}`;
  const deckId = crypto.randomUUID(),
    deck: Scope = `deck:${deckId}`;
  await db.query(
    "INSERT INTO vokai_reading(owner_id,id,title,source_format) VALUES ($1,$2,'One','text'),($1,$3,'Two','text')",
    [owner, id, second],
  );
  await createEmptyDeck(owner, deckId, "Study", "af_heart");
  const submit = async (scope: Scope, patch: Patch) =>
    changePreferences(
      owner,
      preferenceChange(
        owner,
        (await preferenceSnapshot(owner)).rows,
        scope,
        patch,
      ),
    );
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/preferences");
    if (options?.method === "PATCH") {
      const result = await changePreferences(
        owner,
        JSON.parse(String(options.body)),
      );
      return Response.json(result.row ?? {}, { status: result.status });
    }
    return Response.json(await preferenceSnapshot(owner));
  };

  await t.test(
    "a stale tab can change rate without losing Emma, but cannot overwrite the same field",
    async () => {
      const a = createPreferenceStore(owner, []),
        b = createPreferenceStore(owner, []),
        c = createPreferenceStore(owner, []);
      await a.update("global", { voice: "bf_emma", lang: "en" });
      await b.update("global", { playbackRate: 1.2 });
      assert.equal(b.snapshot().error, "");
      await c.update("global", { voice: "am_michael" });
      assert.match(c.snapshot().error, /otra ventana/);
      const reload = createPreferenceStore(
        owner,
        (await preferenceSnapshot(owner)).rows,
      );
      const { effective } = resolvePreferences(reload.snapshot().rows, reading);
      assert.equal(effective.playbackRate, 1.2);
      assert.equal(
        narrationRequest("/one", 0, 1, effective),
        "/one/audiobook?chapter=0&paragraph=1&lang=en&voice=bf_emma&speed=1.00&mode=meta",
      );
      assert.match(
        narrationRequest("/two", 0, 1, { ...effective, lang: "es" }),
        /^\/two.*voice=ef_dora/,
      );
      await Promise.all([
        reload.update("global", { autoAudio: false }),
        reload.update("global", { autoAudio: true }),
      ]);
      assert.equal((await preferencesFor(owner)).autoAudio, true);
    },
  );
  await t.test(
    "reading overrides survive reload and reset independently of study and Spanish narration",
    async () => {
      assert.equal(
        (await submit(reading, { voice: "bm_george", voiceEs: "em_alex" }))
          .status,
        200,
      );
      assert.equal(
        (await submit(deck, { playbackRate: 0.8, showSentence: false })).status,
        200,
      );
      assert.equal((await preferencesFor(owner, reading)).voice, "bm_george");
      assert.equal(
        (await preferencesFor(owner, `reading:${second}`)).voice,
        "bf_emma",
      );
      await submit("global", { voice: "am_michael", audioPauseMs: 500 });
      assert.equal((await preferencesFor(owner, reading)).voice, "bm_george");
      await submit(reading, { voice: null });
      const prefs = await preferencesFor(owner, reading);
      assert.equal(prefs.voice, "am_michael");
      assert.equal(prefs.voiceEs, "em_alex");
      assert.equal((await preferencesFor(owner, deck)).playbackRate, 0.8);
      await submit(deck, { playbackRate: null });
      const study = await preferencesFor(owner, deck);
      assert.equal(study.playbackRate, 1.2);
      assert.equal(study.audioPauseMs, 500);
      assert.equal(study.showSentence, false);
    },
  );
  await t.test(
    "other owners, mismatched voices and out-of-scope updates fail closed",
    async () => {
      const attempt = preferenceChange(owner, [], reading, {
        voice: "bf_emma",
      });
      assert.equal((await changePreferences(other, attempt)).status, 400);
      assert.equal(
        (await changePreferences(other, { ...attempt, owner: other })).status,
        409,
      );
      assert.equal((await preferencesFor(other)).voice, "af_heart");
      assert.equal((await submit(deck, { voice: "bf_emma" })).status, 400);
      assert.equal(
        (
          await changePreferences(owner, {
            ...attempt,
            changes: { voice: "ef_dora" },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await changePreferences(owner, {
            owner,
            scope: "global",
            changes: { playbackRate: 12 },
            expected: { playbackRate: null },
          })
        ).status,
        400,
      );
    },
  );
  await t.test(
    "saved word snapshots, compatible variants and unchanged assets after preference changes",
    async () => {
      const term = crypto.randomUUID();
      await db.query(
        `INSERT INTO vokai_reader_lookup(owner_id,reading_id,id,chapter,paragraph,start_offset,end_offset,form,quote,quote_offset,resolution)
 VALUES($1,$2,$3,0,0,0,7,'lantern','lantern',0,$4)`,
        [
          owner,
          id,
          term,
          JSON.stringify({
            lemma: "lantern",
            senseKey: "lantern",
            meaning: "linterna",
          }),
        ],
      );
      await updateReadingTerm(
        owner,
        id,
        term,
        "save",
        undefined,
        (await preferencesFor(owner, reading)).voice,
      );
      const job = await claimReaderAudio();
      assert.equal(job.audio_voice, "am_michael");
      await submit("global", { voice: "bf_emma" });
      await finishReaderAudio(job.token, "original");
      assert.equal(await claimReaderAudio(), undefined);
      const lookup = async () => lookupForAudio(owner, id, term);
      assert.equal(audioForVoice(await lookup(), "am_michael"), "original");
      assert.ok(!audioForVoice(await lookup(), "bf_emma"));
      await enqueueReaderAudio(owner, id, term, "bf_emma");
      const next = await claimReaderAudio();
      assert.equal(next.audio_voice, "bf_emma");
      await finishReaderAudio(next.token, "new");
      assert.equal(audioForVoice(await lookup(), "am_michael"), "original");
      assert.equal(audioForVoice(await lookup(), "bf_emma"), "new");
      await enqueueReaderAudio(owner, id, term, "am_michael");
      assert.equal(await claimReaderAudio(), undefined);
    },
  );
  await t.test(
    "a stale session cannot change the next owner's settings",
    async () => {
      const store = createPreferenceStore(
        owner,
        (await preferenceSnapshot(owner)).rows,
      );
      const original = globalThis.fetch;
      try {
        globalThis.fetch = async (_url, init) => {
          if (!init?.body)
            return Response.json(await preferenceSnapshot(other));
          const result = await changePreferences(
            other,
            JSON.parse(String(init.body)),
          );
          return Response.json({}, { status: result.status });
        };
        await store.update("global", { voice: "bm_george" });
        await assert.rejects(store.flush(), /sesión/);
        assert.equal(
          resolvePreferences(store.snapshot().rows).effective.voice,
          "bf_emma",
        );
        assert.equal((await preferencesFor(other)).voice, "af_heart");
      } finally {
        globalThis.fetch = original;
      }
    },
  );
  await t.test(
    "changing global voice does not rewrite an existing deck job",
    async () => {
      const input = {
        ...lanternInput(),
        voice: (await preferencesFor(owner)).voice,
      };
      await enqueue(owner, input);
      const first = await claimJob();
      assert.ok(first);
      await submit("global", { voice: "bm_george" });
      assert.equal(first.input.voice, "bf_emma");
      await pauseLeasedJob(first, "pause", "busy");
      await enqueue(owner, {
        ...lanternInput(),
        voice: (await preferencesFor(owner)).voice,
      });
      assert.equal((await claimJob())?.input.voice, "bm_george");
      const result = await db.query<{ voice: string }>(
        "SELECT input->>'voice' AS voice FROM vokai_deck WHERE id=$1",
        [first.id],
      );
      assert.equal(result.rows[0].voice, "bf_emma");
    },
  );
});
