import assert from "node:assert/strict";
import test from "node:test";
import { annotationFitsChapter } from "../src/modules/annotations/services/annotations.ts";

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  annotationSchema,
  saveAnnotation,
  getChapterAnnotations,
  removeAnnotation,
} from "../src/modules/annotations/server.ts";
import {
  indexMarks,
  segments,
  excerpt,
} from "../src/modules/annotations/services/marks.ts";

const base = {
  id: "a24f02eb-4324-4759-8b1d-d7d7b0568101",
  chapter: 0,
  startParagraph: 0,
  startOffset: 0,
  endParagraph: 0,
  endOffset: 1,
  kind: "highlight" as const,
  color: "gold" as const,
  note: "",
};

test("annotation input enforces note length and supported values", () => {
  assert.equal(annotationSchema.safeParse(base).success, true);
  assert.equal(
    annotationSchema.safeParse({ ...base, note: "a".repeat(2001) }).success,
    false,
  );
  assert.equal(
    annotationSchema.safeParse({ ...base, kind: "comment" }).success,
    false,
  );
});

test("annotation coordinates use UTF-16 boundaries from the stored paragraphs", () => {
  const paragraphs = ["A😀B", ...Array.from({ length: 99 }, () => "text")];
  assert.equal(
    annotationFitsChapter(
      { ...base, startOffset: 1, endOffset: 3 },
      paragraphs,
    ),
    true,
  );
  assert.equal(
    annotationFitsChapter({ ...base, endOffset: 5 }, paragraphs),
    false,
  );
  assert.equal(
    annotationFitsChapter({ ...base, endParagraph: 99 }, paragraphs),
    true,
  );
  assert.equal(
    annotationFitsChapter({ ...base, endParagraph: 100 }, [
      ...paragraphs,
      "last",
    ]),
    false,
  );
});

test("notes require content, drawings stay bounded and ranges cannot split a Unicode pair", () => {
  const note = { ...base, kind: "note" };
  assert.equal(annotationSchema.safeParse(note).success, false);
  assert.equal(
    annotationSchema.safeParse({ ...note, drawing: [[[100, 120]]] }).success,
    true,
  );
  assert.equal(
    annotationSchema.safeParse({ ...note, drawing: [[[400, 201]]] }).success,
    false,
  );
  assert.equal(
    annotationFitsChapter({ ...base, startOffset: 2, endOffset: 3 }, [
      "A\u{1f600}B",
    ]),
    false,
  );
});

test("partial and overlapping marks preserve UTF-16 offsets, punctuation and paragraph text", () => {
  const source = ["A short line.", "Another line."];
  const first = { ...base, startOffset: 3, endParagraph: 1, endOffset: 4 };
  const groups = indexMarks(source, [
    first,
    { ...base, startOffset: 4, endOffset: 6 },
  ]);
  assert.equal(excerpt(source, first), "hort line. Anot");
  const slices = segments(2, 7, groups.get(0)!);
  assert.deepEqual(
    slices.map((s) => s.items.length),
    [0, 1, 2, 1],
  );
  assert.equal(
    slices.map((s) => source[0].slice(s.from, s.to)).join(""),
    "short",
  );
  assert.equal(groups.get(1)?.[0].end, 4);
});

test("a sticky note round trips in Postgres with isolation by owner, reading and chapter", async (t) => {
  const db = new PGlite();
  Object.assign(globalThis, { vokaiPool: db });
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "in-memory";
  t.after(async () => {
    Reflect.deleteProperty(globalThis, "vokaiPool");
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
    await db.close();
  });
  await db.exec(
    "create table vokai_reading(owner_id uuid,id uuid,chapters jsonb,primary key(owner_id,id))",
  );
  await db.exec(
    await readFile(
      new URL("../db/022_reader_annotations.sql", import.meta.url),
      "utf8",
    ),
  );
  const owner = randomUUID(),
    other = randomUUID(),
    id = randomUUID();
  await db.query("insert into vokai_reading values ($1,$2,$3),($4,$2,$3)", [
    owner,
    id,
    JSON.stringify([
      { paragraphs: ["Hello there."] },
      { paragraphs: ["World."] },
    ]),
    other,
  ]);
  const note = annotationSchema.parse({
    ...base,
    kind: "note",
    note: "Mi dibujo",
    drawing: [
      [
        [3, 2],
        [25, 30],
      ],
    ],
  });
  assert.deepEqual(await saveAnnotation(owner, id, note), note);
  assert.equal(
    await saveAnnotation(owner, id, { ...note, endOffset: 90 }),
    undefined,
  );
  assert.deepEqual(await getChapterAnnotations(other, id, 0), []);
  assert.deepEqual(await getChapterAnnotations(owner, id, 1), []);
  assert.equal(await getChapterAnnotations(owner, randomUUID(), 0), undefined);
  await removeAnnotation(other, id, note.id);
  assert.deepEqual(await getChapterAnnotations(owner, id, 0), [note]);
  const update = { ...note, note: "Editada" };
  await saveAnnotation(owner, id, update);
  assert.deepEqual(await getChapterAnnotations(owner, id, 0), [update]);
  await removeAnnotation(owner, id, note.id);
  assert.deepEqual(await getChapterAnnotations(owner, id, 0), []);
});
