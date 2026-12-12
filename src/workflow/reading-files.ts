import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { extname, posix } from "node:path";
import { parseHTML, DOMParser } from "linkedom";
import { fromBuffer, type Entry } from "yauzl";
import {
  maxReadingCharacters,
  maxReadingFileBytes,
  readingFileFormat,
  readingMetadata,
  type ReadingChapter,
} from "../domain/reading.ts";

export function textChapter(title: string, text: string): ReadingChapter {
  return {
    title,
    paragraphs: text
      .replace(/^\uFEFF/u, "")
      .trim()
      .split(/\r?\n\s*\r?\n/u)
      .map((p) => p.replace(/\s+/gu, " ").trim())
      .filter(Boolean),
  };
}

const emptyWarning = "El documento no contiene texto seleccionable suficiente.";
const invalidArchive =
  "El archivo está dañado, protegido o supera los límites de importación.";

function archiveEntries(
  buffer: Buffer,
  allow: (name: string) => boolean,
  signal: AbortSignal,
): Promise<Map<string, Buffer>> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) =>
    fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, zip) => {
        if (error || !zip || zip.entryCount > 1500) {
          zip?.close();
          reject(new Error(invalidArchive));
          return;
        }
        const result = new Map<string, Buffer>();
        let total = 0;
        let active: Readable | undefined;
        function fail() {
          signal.removeEventListener("abort", fail);
          active?.destroy();
          zip.close();
          reject(new Error(invalidArchive));
        }
        if (signal.aborted) return fail();
        signal.addEventListener("abort", fail, { once: true });
        zip.once("error", fail);
        zip.on("entry", (entry: Entry) => {
          if (!allow(entry.fileName)) {
            zip.readEntry();
            return;
          }
          if (
            entry.uncompressedSize > 2_000_000 ||
            total + entry.uncompressedSize > 16_000_000 ||
            result.has(entry.fileName)
          ) {
            fail();
            return;
          }
          total += entry.uncompressedSize;
          zip.openReadStream(entry, (err, stream) => {
            if (err || !stream) {
              fail();
              return;
            }
            if (signal.aborted) {
              stream.destroy();
              return;
            }
            active = stream;
            const chunks: Buffer[] = [];
            stream.on("data", (chunk) => chunks.push(chunk));
            stream.once("error", fail);
            stream.once("end", () => {
              active = undefined;
              result.set(entry.fileName, Buffer.concat(chunks));
              zip.readEntry();
            });
          });
        });
        zip.once("end", () => {
          signal.removeEventListener("abort", fail);
          resolve(result);
        });
        zip.readEntry();
      },
    ),
  );
}

function xml(data: Buffer | undefined) {
  const text = data?.toString("utf8");
  if (!text || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Error(invalidArchive);
  return new DOMParser().parseFromString(text, "text/xml");
}

function epubPath(root: string, href: string) {
  const value = decodeURIComponent(href.split(/[?#]/u)[0]);
  if (!value || /(?:^\/|\\|:|\0)/u.test(value)) throw new Error(invalidArchive);
  const name = posix.normalize(posix.join(posix.dirname(root), value));
  if (name.startsWith("../")) throw new Error(invalidArchive);
  return name;
}

export function readingFileId(format: string, bytes: Buffer) {
  const hex = createHash("sha256")
    .update("vokai:reading-file:v1\0")
    .update(format)
    .update("\0")
    .update(bytes)
    .digest("hex");
  const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function importReadingFile(
  name: string,
  bytes: Buffer,
  signal: AbortSignal,
) {
  if (bytes.length > maxReadingFileBytes)
    throw new Error("El archivo debe pesar como máximo 8 MB.");
  const format = readingFileFormat(name);
  if (!format) throw new Error("Importa un archivo EPUB, PDF, DOCX o TXT.");
  const ext = extname(name);
  let title =
    posix.basename(name.replaceAll("\\", "/"), ext).slice(0, 200) || "Lectura";
  let author: string | undefined;
  let chapters: ReadingChapter[] = [];
  let incomplete = false;
  if (format === "txt") {
    const encoding =
      bytes[0] === 0xff && bytes[1] === 0xfe
        ? "utf-16le"
        : bytes[0] === 0xfe && bytes[1] === 0xff
          ? "utf-16be"
          : "utf-8";
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      if (text.includes("\0")) throw new Error();
      chapters = [textChapter(title, text)];
    } catch {
      throw new Error(
        "El archivo TXT debe estar en UTF-8 o UTF-16 con marca de codificación.",
      );
    }
  } else if (format === "docx") {
    const entries = await archiveEntries(
      bytes,
      (name) => name === "word/document.xml" || name === "docProps/core.xml",
      signal,
    );
    const doc = xml(entries.get("word/document.xml"));
    const metadata = entries.get("docProps/core.xml");
    if (metadata) {
      const core = xml(metadata);
      title =
        core
          .getElementsByTagName("dc:title")[0]
          ?.textContent?.trim()
          .slice(0, 200) || title;
      author = core
        .getElementsByTagName("dc:creator")[0]
        ?.textContent?.trim()
        .slice(0, 200);
    }
    let chapter: ReadingChapter = { title, paragraphs: [] };
    for (const paragraph of doc.getElementsByTagName("w:p")) {
      const text = [...paragraph.getElementsByTagName("w:t")]
        .map((node) => node.textContent ?? "")
        .join("")
        .trim();
      if (!text) continue;
      const style =
        paragraph.getElementsByTagName("w:pStyle")[0]?.getAttribute("w:val") ??
        "";
      if (/^(Heading1|Title|Ttulo1)$/i.test(style)) {
        if (chapter.paragraphs.length) chapters.push(chapter);
        chapter = { title: text.slice(0, 200), paragraphs: [] };
      } else chapter.paragraphs.push(text.replace(/\s+/gu, " "));
    }
    if (chapter.paragraphs.length) chapters.push(chapter);
  } else if (format === "epub") {
    const entries = await archiveEntries(
      bytes,
      (name) =>
        /\.(?:xml|opf|xhtml|html|htm)$/i.test(name) || name === "mimetype",
      signal,
    );
    if (entries.get("mimetype")?.toString() !== "application/epub+zip")
      throw new Error(invalidArchive);
    if (entries.has("META-INF/encryption.xml"))
      throw new Error(
        "El archivo EPUB está protegido. Importa una copia sin DRM.",
      );
    const root = xml(entries.get("META-INF/container.xml"))
      .getElementsByTagName("rootfile")[0]
      ?.getAttribute("full-path");
    if (!root) throw new Error(invalidArchive);
    const manifest = xml(entries.get(root));
    title =
      manifest
        .getElementsByTagName("dc:title")[0]
        ?.textContent?.trim()
        .slice(0, 200) || title;
    author = manifest
      .getElementsByTagName("dc:creator")[0]
      ?.textContent?.trim()
      .slice(0, 200);
    const paths = new Map(
      [...manifest.getElementsByTagName("item")].map((item) => [
        item.getAttribute("id"),
        item.getAttribute("href"),
      ]),
    );
    for (const item of manifest.getElementsByTagName("itemref")) {
      signal.throwIfAborted();
      const href = paths.get(item.getAttribute("idref"));
      if (!href) {
        incomplete = true;
        continue;
      }
      const resource = entries.get(epubPath(root, href));
      if (!resource) {
        incomplete = true;
        continue;
      }
      const { document } = parseHTML(resource.toString("utf8"));
      for (const node of document.querySelectorAll(
        "script,style,nav,svg,iframe,object,template,[hidden],[aria-hidden=true]",
      ))
        node.remove();
      const sectionTitle =
        document
          .querySelector("h1,h2,title")
          ?.textContent?.trim()
          .slice(0, 200) || `Capítulo ${chapters.length + 1}`;
      const paragraphs = [
        ...document.querySelectorAll("p,li,blockquote,pre,h1,h2,h3"),
      ]
        .filter((el) => !el.querySelector("p,li,blockquote,pre"))
        .map((el) => el.textContent?.replace(/\s+/gu, " ").trim() || "")
        .filter(Boolean);
      if (paragraphs.length) chapters.push({ title: sectionTitle, paragraphs });
      else incomplete = true;
    }
  } else if (format === "pdf") {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({
      data: Uint8Array.from(bytes),
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: true,
    });
    const cancel = () => void task.destroy().catch(() => {});
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 250)
        throw new Error("El límite de importación es de 250 páginas.");
      const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
      const fields = info as { Title?: unknown; Author?: unknown };
      if (typeof fields.Title === "string" && fields.Title.trim())
        title = fields.Title.trim().slice(0, 200);
      if (typeof fields.Author === "string")
        author = fields.Author.trim().slice(0, 200);
      const paragraphs: string[] = [];
      for (let index = 1; index <= pdf.numPages; index++) {
        signal.throwIfAborted();
        const page = await pdf.getPage(index);
        const content = await page.getTextContent();
        let text = "";
        let previous:
          { y: number; height: number; hasEOL: boolean } | undefined;
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const y = item.transform[5];
          if (previous) {
            const gap = Math.abs(y - previous.y);
            const lineHeight = Math.max(previous.height, item.height, 1);
            text +=
              gap > lineHeight * 1.6 ? "\n\n" : previous.hasEOL ? "\n" : " ";
          }
          text += item.str;
          previous = { y, height: item.height, hasEOL: item.hasEOL };
        }
        if (text) paragraphs.push(...textChapter(title, text).paragraphs);
        else incomplete = true;
        page.cleanup();
      }
      chapters = [{ title, paragraphs }];
      if (!paragraphs.length)
        throw new Error(
          "El documento PDF no contiene texto seleccionable. Aplica OCR y vuelve a importarlo.",
        );
    } finally {
      signal.removeEventListener("abort", cancel);
      await task.destroy().catch(() => {});
    }
  }
  signal.throwIfAborted();
  const size = chapters.reduce(
    (sum, c) => sum + c.paragraphs.reduce((n, p) => n + p.length, 0),
    0,
  );
  if (size > maxReadingCharacters || chapters.length > 500)
    throw new Error(
      "El documento supera el tamaño permitido para una lectura.",
    );
  if (size < 20) throw new Error(emptyWarning);
  return {
    title,
    author,
    format,
    chapters,
    metadata: readingMetadata(chapters, {
      coverage: incomplete ? "PARTIAL_CONTENT" : "SUCCESS",
      warnings: incomplete
        ? ["Algunas secciones no contienen texto seleccionable o legible."]
        : [],
    }),
  };
}
