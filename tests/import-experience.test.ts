import test from "node:test";
import assert from "node:assert/strict";
import { readingFileFormat } from "../src/domain/reading.ts";
import { deckOptionLabel } from "../src/domain/deck-option.ts";
import {
  importReadingFile,
  readingFileId,
} from "../src/workflow/reading-files.ts";

const text = "Mara said, “Wait for the tide.”\r\n\r\nThe sky turned silver.";
const signal = AbortSignal.timeout(5_000);

test("file identity depends on the bytes and format but not the name", async () => {
  const bytes = Buffer.from(text);
  assert.equal(readingFileFormat("Harbor.TXT"), "txt");
  assert.equal(readingFileFormat("txt"), undefined);
  assert.equal(readingFileFormat("Harbor.doc"), undefined);
  const one = await importReadingFile("Harbor.TXT", bytes, signal);
  const two = await importReadingFile("Another name.txt", bytes, signal);
  const id = readingFileId(one.format, bytes);
  assert.match(
    id,
    /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
  assert.equal(id, readingFileId(two.format, bytes));
  assert.notEqual(id, readingFileId(one.format, Buffer.from(text + "!")));
  assert.notEqual(id, readingFileId("epub", bytes));
});

test("text import preserves quotes and paragraphs across supported encodings", async () => {
  const expected = [
    "Mara said, “Wait for the tide.”",
    "The sky turned silver.",
  ];
  const utf16 = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(text, "utf16le"),
  ]);
  for (const bytes of [Buffer.from(text, "utf8"), utf16]) {
    const file = await importReadingFile("Harbor.txt", bytes, signal);
    assert.deepEqual(file.chapters[0].paragraphs, expected);
  }
  await assert.rejects(
    importReadingFile("Bad.txt", Buffer.from([0xff, 0x20, 0x30]), signal),
    /codificación/,
  );
  await assert.rejects(
    importReadingFile("Harbor.doc", Buffer.from(text), signal),
    /DOCX/,
  );
});

test("deck labels distinguish identical names using available study data", () => {
  const first = {
    id: "b32a417c-1000-4000-9000-000000000001",
    title: "Capítulo 3",
    total: 5,
    due: 2,
    readingTitle: "El farol de Mara",
    createdAt: "2026-12-12T04:00:00Z",
  };
  const second = {
    ...first,
    id: "f3b3a15b-1000-4000-9000-000000000001",
    total: 10,
    due: 0,
  };
  const label = deckOptionLabel(first);
  assert.match(label, /El farol de Mara · 5 tarjetas · 2 pendientes/);
  assert.notEqual(label, deckOptionLabel(second));
  assert.match(deckOptionLabel(first, true), /Ref\. b32a417c/);
});

test("Gutenberg chapter markup isolates prose only on the official publication route", async () => {
  const { parseWebDocument } = await import("../src/workflow/web-document.ts");
  const html =
    '<html lang="en"><head><title>Harbor Stories</title><meta name="dc.creator" content="Vokai QA"></head><body>' +
    '<header id="pg-header"><div id="pg-start-separator"></div></header><p>Navigation and unrelated notices appear before the book.</p>' +
    '<div class="chapter"><h2>First Light</h2><p>Mara carried a lantern across the quiet harbor before the boats came home.</p></div>' +
    '<div class="chapter"><h2>Second Light</h2><p>The keeper waited on the quay as the sky turned silver and the tide came in.</p></div>' +
    '<footer id="pg-footer"><div id="pg-end-separator"></div></footer></body></html>';
  const book = parseWebDocument(
    html,
    "https://www.gutenberg.org/cache/epub/11/pg11-images.html",
  );
  assert.equal(book.markupNarration, true);
  assert.equal(book.author, "Vokai QA");
  assert.equal(book.blocks.filter(({ kind }) => !kind).length, 2);
  assert(!book.blocks.some(({ text }) => text.includes("Navigation")));
  assert.equal(
    parseWebDocument(html, "https://example.org/cache/epub/11/pg11-images.html")
      .markupNarration,
    false,
  );
});
