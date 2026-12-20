import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { activityDate, studyStreaks } from "../src/domain/activity.ts";
import { saveReadingPosition, createReading } from "../src/storage/readings.ts";
import { createEmptyDeck } from "../src/storage/decks.ts";
import { importReadingFile } from "../src/workflow/reading-files.ts";
import { parseWebDocument } from "../src/workflow/web-document.ts";
import {
  changePreferences,
  preferenceSnapshot,
} from "../src/modules/preferences/server.ts";
import { preferenceChange } from "../src/modules/preferences/policy.ts";

test("synthetic import-to-study path keeps recovery state and independent preferences", async (t) => {
  const db = new PGlite();
  const previousUrl = process.env.DATABASE_URL;
  const global = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previousPool = global.vokaiPool;
  t.after(async () => {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    global.vokaiPool = previousPool;
    await db.close();
  });
  for (const file of (await readdir("db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`db/${file}`, "utf8"));
  }
  const query = async (sql: string, params?: unknown[]) => {
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows };
  };
  process.env.DATABASE_URL = "in-memory-product-path";
  global.vokaiPool = { query, connect: async () => ({ query, release() {} }) };

  const owner = crypto.randomUUID();
  const file = await importReadingFile(
    "synthetic-harbor.txt",
    Buffer.from("Mara kept the lantern.\n\nThe tide returned."),
    AbortSignal.timeout(5_000),
  );
  assert.deepEqual(file.chapters[0].paragraphs, [
    "Mara kept the lantern.",
    "The tide returned.",
  ]);
  const html =
    "<html><head><title>Synthetic web chapter</title></head><body><main><h1>First watch</h1><p>The keeper watched the harbor.</p></main></body></html>";
  const web = parseWebDocument(html, "https://example.org/story/1");
  assert(web.blocks.some(({ text }) => text.includes("The keeper watched")));

  const id = crypto.randomUUID();
  await createReading(owner, {
    id,
    title: "Synthetic harbor",
    format: file.format,
    chapters: file.chapters,
  });
  assert.equal(
    await saveReadingPosition(owner, id, {
      chapter: 0,
      paragraph: 1,
      offset: 5,
      fraction: 0.75,
      version: 2,
      activeMs: 1200,
    }),
    true,
  );
  // An identical replay and a stale tab must not count the same interval twice.
  await saveReadingPosition(owner, id, {
    chapter: 0,
    paragraph: 1,
    offset: 5,
    fraction: 0.75,
    version: 2,
    activeMs: 1200,
  });
  await saveReadingPosition(owner, id, {
    chapter: 0,
    paragraph: 0,
    offset: 4,
    fraction: 0.2,
    version: 1,
    activeMs: 800,
  });
  const { rows } = await db.query<{
    position_paragraph: number;
    position_offset: number;
    position_version: number;
    active_ms: number;
  }>(
    "SELECT position_paragraph,position_offset,position_version,active_ms FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  assert.deepEqual(rows[0], {
    position_paragraph: 1,
    position_offset: 5,
    position_version: 2,
    active_ms: 1200,
  });

  const snapshot = await preferenceSnapshot(owner);
  const changed = await changePreferences(
    owner,
    preferenceChange(owner, snapshot.rows, "global", { voice: "bf_emma" }),
  );
  assert.equal(changed.status, 200);
  const deckId = crypto.randomUUID();
  await createEmptyDeck(owner, deckId, "Synthetic study", "af_heart");
  const deckScope = `deck:${deckId}` as const;
  const latest = await preferenceSnapshot(owner);
  const studyPreference = await changePreferences(
    owner,
    preferenceChange(owner, latest.rows, deckScope, { playbackRate: 1.2 }),
  );
  assert.equal(studyPreference.status, 200);
  const recovered = await preferenceSnapshot(owner);
  assert.equal(
    recovered.rows.find(({ scope }) => scope === "global")?.settings.voice,
    "bf_emma",
  );
  assert.equal(
    recovered.rows.find(({ scope }) => scope === deckScope)?.settings
      .playbackRate,
    1.2,
  );

  assert.equal(
    activityDate(new Date("2026-12-20T04:00:00Z"), "America/Bogota"),
    "2026-12-19",
  );
  assert.deepEqual(studyStreaks(["2026-12-18", "2026-12-19"], "2026-12-19"), {
    currentStreak: 2,
    bestStreak: 2,
  });
});
