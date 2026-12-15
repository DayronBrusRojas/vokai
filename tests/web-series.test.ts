import assert from "node:assert/strict";
import test from "node:test";
import { parseWebDocument } from "../src/workflow/web-document.ts";
import { importWebSeries, loadWebChapter } from "../src/workflow/web-series.ts";

const ch1Prose = `
  <p>The lantern flickered as Orion stepped onto the iron bridge overlooking the canyon. Rain drummed steadily against the stone parapet while distant bells tolled across the lower ward.</p>
  <p>"You are late," whispered Clara from the shadows beneath the archway. She held a folded map tightly against her coat so the wind would not tear it away.</p>
`;
const ch2Prose = `
  <p>Dawn broke pale over the harbour as they descended the steep stairs toward the ferry dock. The salt air smelled sharp and cold after the night storm.</p>
  <p>Clara checked the harbour schedule twice before nodding toward the wooden pier where the first boat was already warming its engines.</p>
`;

const mockPages: Record<string, string> = {
  "https://novel.example/books/iron-bridge": `<!doctype html>
    <html lang="en">
      <head><title>The Iron Bridge</title><meta name="author" content="A. Reader"></head>
      <body>
        <header><nav><a href="/login">Login</a><a href="/tags/fantasy">Fantasy</a></nav></header>
        <main>
          <h1>The Iron Bridge</h1>
          <p>A short synopsis of the story.</p>
          <ul class="chapter-list">
            <li><a href="/books/iron-bridge/chapter-3">Chapter 3: The Crossing</a></li>
            <li><a href="/books/iron-bridge/chapter-2">Chapter 2: Harbour Dawn</a></li>
            <li><a href="/books/iron-bridge/chapter-1">Chapter 1: Lanterns</a></li>
          </ul>
        </main>
      </body>
    </html>`,
  "https://novel.example/books/iron-bridge/chapter-1": `<!doctype html>
    <html lang="en">
      <head>
        <title>Chapter 1: Lanterns</title>
        <link rel="next" href="/books/iron-bridge/chapter-2">
      </head>
      <body>
        <main>
          <article class="chapter-content">
            <h1>Chapter 1: Lanterns</h1>
            ${ch1Prose}
          </article>
          <nav class="chapter-nav">
            <a href="/books/iron-bridge">Table of Contents</a>
            <a href="/books/iron-bridge/chapter-2" class="next-chapter">Next Chapter</a>
            <a href="https://evil.example/chapter-2">Next Chapter External</a>
          </nav>
        </main>
      </body>
    </html>`,
  "https://novel.example/books/iron-bridge/chapter-2": `<!doctype html>
    <html lang="en">
      <head><title>Chapter 2: Harbour Dawn</title></head>
      <body>
        <main>
          <article class="chapter-content">
            <h1>Chapter 2: Harbour Dawn</h1>
            ${ch2Prose}
          </article>
          <footer>
            <a href="/books/iron-bridge/chapter-1">Previous Chapter</a>
            <a href="/books/iron-bridge/chapter-3">Next Chapter →</a>
          </footer>
        </main>
      </body>
    </html>`,
};

async function mockDownload(url: string) {
  const html = mockPages[url];
  if (!html) throw new Error("El servidor respondió con estado HTTP 404.");
  return {
    url,
    contentType: "text/html",
    bytes: new TextEncoder().encode(html),
  };
}

test("parseWebDocument extracts same-host next, prev, toc, and ordered TOC chapters", () => {
  const toc = parseWebDocument(
    mockPages["https://novel.example/books/iron-bridge"],
    "https://novel.example/books/iron-bridge",
  );
  assert.equal(toc.navigation?.chapters.length, 3);
  // Descending TOC on page is automatically normalized to ascending reading order!
  assert.deepEqual(
    toc.navigation?.chapters.map((c) => c.title),
    [
      "Chapter 1: Lanterns",
      "Chapter 2: Harbour Dawn",
      "Chapter 3: The Crossing",
    ],
  );

  const ch1 = parseWebDocument(
    mockPages["https://novel.example/books/iron-bridge/chapter-1"],
    "https://novel.example/books/iron-bridge/chapter-1",
  );
  assert.equal(
    ch1.navigation?.nextUrl,
    "https://novel.example/books/iron-bridge/chapter-2",
  );
  assert.equal(
    ch1.navigation?.tocUrl,
    "https://novel.example/books/iron-bridge",
  );
});

test("importWebSeries imports a TOC URL with Chapter 1 loaded and remaining chapters queued", async () => {
  const series = await importWebSeries(
    "https://novel.example/books/iron-bridge",
    AbortSignal.timeout(5000),
    mockDownload,
  );
  assert.equal(series.title, "The Iron Bridge");
  assert.equal(series.author, "A. Reader");
  assert.equal(series.initialChapter, 0);
  assert.equal(series.chapters.length, 3);
  assert.equal(series.chapters[0].loaded, true);
  assert.equal(series.chapters[0].paragraphs.length, 2);
  assert.equal(series.chapters[1].loaded, false);
  assert.equal(
    series.chapters[1].url,
    "https://novel.example/books/iron-bridge/chapter-2",
  );
});

test("importWebSeries on a chapter page discovers its TOC and opens at the matching chapter", async () => {
  const series = await importWebSeries(
    "https://novel.example/books/iron-bridge/chapter-1",
    AbortSignal.timeout(5000),
    mockDownload,
  );
  assert.equal(series.title, "The Iron Bridge");
  assert.equal(series.chapters.length, 3);
  assert.equal(series.initialChapter, 0);
  assert.equal(series.chapters[0].loaded, true);
  assert.equal(series.chapters[1].loaded, false);

  // Loading Chapter 2 on demand preserves its own nextUrl -> Chapter 3
  const loaded2 = await loadWebChapter(
    series.chapters[1].url!,
    AbortSignal.timeout(5000),
    mockDownload,
  );
  assert.equal(loaded2.chapter.loaded, true);
  assert.equal(loaded2.chapter.paragraphs.length, 2);
  assert.equal(
    loaded2.chapter.nextUrl,
    "https://novel.example/books/iron-bridge/chapter-3",
  );
  assert.equal(
    loaded2.chapter.prevUrl,
    "https://novel.example/books/iron-bridge/chapter-1",
  );
});
