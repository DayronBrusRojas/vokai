import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { mergeNovel, replaceableTitle } from "../src/domain/reading.ts";
import { imageDimensions } from "../src/storage/media.ts";
import { parseWebDocument } from "../src/workflow/web-document.ts";
import { resolveNovelTitle } from "../src/workflow/web-novel.ts";
import {
  detectNovel,
  importWebSeries,
  loadWebChapter,
  refreshWebNovel,
} from "../src/workflow/web-series.ts";

const dataDir = mkdtempSync(join(tmpdir(), "vokai-novel-"));
process.env.APP_DATA_DIR = dataDir;

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/novel/${name}`, import.meta.url), "utf8");
const tocUrl = "https://novel.example/books/silver-tide";
const chapterUrl = `${tocUrl}/chapter-27`;

function png(width: number, height: number, salt: number) {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  bytes.writeUInt32BE(salt, 32);
  return new Uint8Array(bytes);
}

const pages: Record<string, string> = {
  [tocUrl]: fixture("toc.html"),
  [chapterUrl]: fixture("chapter-27.html"),
  [`${tocUrl}/chapter-26`]: fixture("chapter-27.html"),
};
const images: Record<string, Uint8Array> = {
  "https://novel.example/covers/silver-tide.png": png(600, 900, 1),
  "https://novel.example/covers/silver-tide-small.png": png(120, 180, 2),
  "https://novel.example/img/bell.png": png(800, 1200, 3),
  "https://novel.example/img/lantern.png": png(640, 480, 4),
  "https://novel.example/img/dot.png": png(16, 16, 5),
};
const requested: string[] = [];

async function download(url: string) {
  requested.push(url);
  if (pages[url])
    return {
      url,
      contentType: "text/html",
      bytes: new TextEncoder().encode(pages[url]),
    };
  if (images[url]) return { url, contentType: "image/png", bytes: images[url] };
  throw new Error("El servidor respondió con estado HTTP 404.");
}

test("detects the novel title from a chapter page title pattern and records the evidence", () => {
  const chapter = parseWebDocument(
    pages[chapterUrl].replace(/<nav class="breadcrumbs">[\s\S]*?<\/nav>/, ""),
    chapterUrl,
  );
  assert.equal(chapter.title, "Chapter 27: The Drowned Bell");
  assert.deepEqual(resolveNovelTitle(chapter.novel!, "chapter"), {
    title: "Silver Tide",
    source: "title-pattern",
  });
});

test("detects the novel title from breadcrumbs, JSON-LD and the TOC heading", () => {
  const withoutTitleTag = pages[chapterUrl].replace(
    /<title>.*<\/title>/,
    "<title>Chapter 27</title>",
  );
  const crumbs = parseWebDocument(withoutTitleTag, chapterUrl);
  assert.deepEqual(
    resolveNovelTitle({ ...crumbs.novel!, ogTitle: undefined }, "chapter"),
    { title: "Silver Tide", source: "breadcrumb" },
  );
  const jsonld = parseWebDocument(
    `<html><head><title>Chapter 9 | Lantern Reads</title>
     <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Lantern Reads"},{"@type":"Chapter","name":"Chapter 9","isPartOf":{"@type":"Book","name":"Glass Orchard","image":"https://novel.example/covers/glass.png"}}]}</script>
     </head><body><main><h1>Chapter 9</h1></main></body></html>`,
    "https://novel.example/books/glass-orchard/chapter-9",
  );
  assert.deepEqual(resolveNovelTitle(jsonld.novel!, "chapter"), {
    title: "Glass Orchard",
    source: "jsonld",
  });
  assert.equal(
    jsonld.novel?.covers[0]?.url,
    "https://novel.example/covers/glass.png",
  );
  const toc = parseWebDocument(pages[tocUrl], tocUrl);
  assert.deepEqual(resolveNovelTitle(toc.novel!, "toc"), {
    title: "Silver Tide",
    source: "toc",
  });
  const noHeading = parseWebDocument(
    pages[tocUrl].replace("<h1>Silver Tide</h1>", ""),
    tocUrl,
  );
  assert.deepEqual(resolveNovelTitle(noHeading.novel!, "toc"), {
    title: "Silver Tide",
    source: "og",
  });
});

test("has no novel title when the page carries no novel signal", () => {
  const bare = parseWebDocument(
    `<html><head><title>Chapter 27</title></head><body><main><h1>Chapter 27</h1></main></body></html>`,
    chapterUrl,
  );
  assert.equal(resolveNovelTitle(bare.novel!, "chapter"), undefined);
});

test("collects cover candidates in priority order", () => {
  const toc = parseWebDocument(pages[tocUrl], tocUrl);
  assert.deepEqual(
    toc.novel?.covers.map((cover) => cover.url),
    [
      "https://novel.example/covers/silver-tide.png",
      "https://novel.example/covers/silver-tide-small.png",
    ],
  );
  assert.equal(
    toc.novel?.description,
    "A ferrywoman hears something ringing under the harbour.",
  );
});

test("records illustration positions, alt text and captions and filters decorative images", () => {
  const chapter = parseWebDocument(pages[chapterUrl], chapterUrl);
  assert.deepEqual(
    chapter.images?.map((image) => [
      image.paragraph,
      image.urls[0],
      image.alt,
      image.caption,
    ]),
    [
      [
        1,
        "https://novel.example/img/bell.png",
        "A bell half buried in wet sand",
        "The bell at low tide.",
      ],
      [3, "https://novel.example/img/lantern.png", "", undefined],
      [3, "https://novel.example/img/dot.png", "", undefined],
      [3, "https://novel.example/img/missing.png", "gone", undefined],
    ],
  );
  assert.equal(chapter.images![0].width, 800);
  assert.equal(chapter.images![0].height, 1200);
});

test("prefers the largest srcset candidate and caps illustrations per chapter", () => {
  const many = Array.from(
    { length: 15 },
    (_, index) =>
      `<p>Paragraph ${index} of the chapter is long enough to count as prose for the reader view.</p><img src="/art/${index}.png" alt="art ${index}" />`,
  ).join("");
  const chapter = parseWebDocument(
    `<html lang="en"><body><article><h1>Chapter 1</h1>${many}</article></body></html>`,
    "https://novel.example/c/1",
  );
  assert.equal(chapter.images?.length, 12);
  assert.equal(chapter.images?.[0].paragraph, 1);
  assert.equal(chapter.images?.[11].paragraph, 12);
  assert.ok(chapter.warnings.some((warning) => /límite es 12/.test(warning)));
  const srcset = parseWebDocument(
    `<html lang="en"><body><article><p>${"Word ".repeat(30)}</p><p>${"Another ".repeat(30)}</p>
     <img srcset="/art/s-400.png 400w, /art/s-1200.png 1200w" src="/art/s-400.png" /></article></body></html>`,
    "https://novel.example/c/1",
  );
  assert.deepEqual(srcset.images?.[0].urls, [
    "https://novel.example/art/s-1200.png",
    "https://novel.example/art/s-400.png",
  ]);
});

test("detects a subtitle beside the chapter number", () => {
  const chapter = parseWebDocument(
    `<html lang="en"><body><article><h1>Chapter 270</h1><h2>Epilogue 1</h2>
     <p>${"Word ".repeat(30)}</p><p>${"Another ".repeat(30)}</p></article></body></html>`,
    "https://novel.example/c/270",
  );
  assert.equal(chapter.subtitle, "Epilogue 1");
});

test("importing a chapter URL keeps the novel title, cover and illustrations", async () => {
  const series = await importWebSeries(
    chapterUrl,
    AbortSignal.timeout(5000),
    download,
  );
  assert.equal(series.title, "Silver Tide");
  assert.equal(series.initialChapter, 1);
  const novel = series.metadata.novel!;
  assert.equal(novel.titleSource, "toc");
  assert.equal(novel.pageUrl, tocUrl);
  assert.equal(novel.author, "N. Example");
  assert.equal(
    novel.cover?.sourceUrl,
    "https://novel.example/covers/silver-tide.png",
  );
  assert.match(novel.cover!.assetKey, /^[a-f0-9]{64}\.png$/);
  assert.equal(novel.cover?.width, 600);
  assert.ok(existsSync(join(dataDir, "media", novel.cover!.assetKey)));

  const illustrations = series.chapters[1].illustrations!;
  assert.deepEqual(
    illustrations.map((item) => [
      item.paragraph,
      item.alt,
      item.caption,
      item.width,
    ]),
    [
      [1, "A bell half buried in wet sand", "The bell at low tide.", 800],
      [3, "Ilustración del capítulo", undefined, 640],
    ],
  );
  assert.equal(
    illustrations[0].sourceUrl,
    "https://novel.example/img/bell.png",
  );
  // Tracking pixels, logos and tiny icons are never downloaded.
  assert.ok(!requested.includes("https://track.example/pixel.png"));
  assert.ok(!requested.includes("https://novel.example/img/logo.png"));
  assert.ok(!requested.includes("https://novel.example/img/badge-small.png"));
  assert.ok(
    series.metadata.warnings.some((w) => /1 de 4 ilustraciones/.test(w)),
  );
  assert.equal(series.chapters[1].paragraphs.length, 3);
});

test("importing the index URL keeps the novel title and cover", async () => {
  const series = await importWebSeries(
    tocUrl,
    AbortSignal.timeout(5000),
    download,
  );
  assert.equal(series.title, "Silver Tide");
  assert.equal(series.metadata.novel?.titleSource, "toc");
  assert.ok(series.metadata.novel?.cover);
  assert.equal(series.chapters.length, 3);
});

test("image failures degrade to warnings without blocking the import", async () => {
  const broken = async (url: string) => {
    if (url.endsWith(".png")) throw new Error("boom");
    return download(url);
  };
  const series = await importWebSeries(
    chapterUrl,
    AbortSignal.timeout(5000),
    broken,
  );
  assert.equal(series.title, "Silver Tide");
  assert.equal(series.metadata.novel?.cover, undefined);
  assert.equal(series.chapters[1].illustrations, undefined);
  assert.ok(series.metadata.warnings.some((w) => /portada/.test(w)));
  assert.ok(series.metadata.warnings.some((w) => /ilustraciones/.test(w)));
  assert.equal(series.chapters[1].paragraphs.length, 3);
});

test("chapters loaded later also keep their illustrations", async () => {
  const loaded = await loadWebChapter(
    chapterUrl,
    AbortSignal.timeout(5000),
    download,
  );
  assert.equal(loaded.chapter.illustrations?.length, 2);
  assert.equal(loaded.chapter.illustrations?.[0].paragraph, 1);
  assert.equal(loaded.warnings.length, 1);
});

test("refreshing novel data is idempotent and never downgrades better evidence", async () => {
  const first = await refreshWebNovel({ tocUrl }, AbortSignal.timeout(5000), {
    download,
  });
  const second = await refreshWebNovel({ tocUrl }, AbortSignal.timeout(5000), {
    download,
    reuseCover: first.novel.cover,
  });
  assert.deepEqual(second.novel, first.novel);
  assert.equal(first.novel.title, "Silver Tide");
  const merged = mergeNovel(first.novel, {
    title: "Chapter 27",
    titleSource: "chapter",
  });
  assert.equal(merged.title, "Silver Tide");
  assert.equal(merged.titleSource, "toc");
  assert.ok(merged.cover);
  assert.equal(replaceableTitle("Chapter 27", undefined, ["Chapter 27"]), true);
  assert.equal(replaceableTitle("novel.example", undefined, []), true);
  assert.equal(replaceableTitle("My own name", "Silver Tide", []), false);
  assert.equal(replaceableTitle("Silver Tide", "Silver Tide", []), true);
  const recovered = parseWebDocument(pages[chapterUrl], chapterUrl);
  const detected = await detectNovel(
    { ...recovered, sourceUrl: chapterUrl },
    "chapter",
    AbortSignal.timeout(5000),
    { download },
  );
  assert.equal(detected.novel.title, "Silver Tide");
});

test("imageDimensions reads PNG, JPEG and WebP headers", () => {
  assert.deepEqual(imageDimensions(png(300, 450, 9)), {
    width: 300,
    height: 450,
  });
  const jpeg = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b,
    0x08, 0x01, 0x90, 0x01, 0x2c, 0x03, 0x01, 0x22, 0x00,
  ]);
  assert.deepEqual(imageDimensions(jpeg), { width: 300, height: 400 });
  const webp = Buffer.alloc(30);
  webp.write("RIFF", 0);
  webp.write("WEBP", 8);
  webp.write("VP8X", 12);
  webp.writeUIntLE(499, 24, 3);
  webp.writeUIntLE(799, 27, 3);
  assert.deepEqual(imageDimensions(new Uint8Array(webp)), {
    width: 500,
    height: 800,
  });
  assert.equal(imageDimensions(new Uint8Array(40)), undefined);
});

test("large covers are re-encoded as WebP under the media cap", async () => {
  const { default: sharp } = await import("sharp");
  const { fitWebImage } = await import("../src/workflow/web-media.ts");
  // Random noise compresses badly, like the multi-megabyte PNG covers of web novels.
  const raw = Buffer.alloc(1400 * 2000 * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  const large = await sharp(raw, {
    raw: { width: 1400, height: 2000, channels: 3 },
  })
    .png({ compressionLevel: 0 })
    .toBuffer();
  assert.ok(large.byteLength > 2_000_000);

  const fitted = await fitWebImage(new Uint8Array(large));
  assert.ok(fitted);
  assert.ok(fitted.byteLength <= 2_000_000);
  const size = imageDimensions(fitted);
  assert.equal(Buffer.from(fitted.subarray(8, 12)).toString(), "WEBP");
  assert.ok(size && Math.max(size.width, size.height) <= 1600);
  assert.ok(size && Math.abs(size.width / size.height - 0.7) < 0.01);

  const small = new Uint8Array(png(400, 600, 9));
  assert.equal(await fitWebImage(small), small);
});
