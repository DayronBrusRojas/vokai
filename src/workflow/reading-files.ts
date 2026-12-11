import { extname, posix } from "node:path";
import { parseHTML, DOMParser } from "linkedom";
import { fromBuffer, type Entry } from "yauzl";
import {
  maxReadingCharacters,
  maxReadingFileBytes,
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
): Promise<Map<string, Buffer>> {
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
        function fail() {
          zip.close();
          reject(new Error(invalidArchive));
        }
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
            const chunks: Buffer[] = [];
            stream.on("data", (chunk) => chunks.push(chunk));
            stream.once("error", fail);
            stream.once("end", () => {
              result.set(entry.fileName, Buffer.concat(chunks));
              zip.readEntry();
            });
          });
        });
        zip.once("end", () => resolve(result));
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

export async function importReadingFile(
  name: string,
  bytes: Buffer,
  signal: AbortSignal,
) {
  if (bytes.length > maxReadingFileBytes)
    throw new Error("El archivo debe pesar como máximo 8 MB.");
  const ext = extname(name).toLowerCase();
  let title =
    posix.basename(name.replaceAll("\\", "/"), ext).slice(0, 200) || "Lectura";
  let author: string | undefined;
  let chapters: ReadingChapter[] = [];
  let incomplete = false;
  if (ext === ".txt")
    chapters = [
      textChapter(
        title,
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      ),
    ];
  else if (ext === ".docx") {
    const entries = await archiveEntries(
      bytes,
      (name) => name === "word/document.xml" || name === "docProps/core.xml",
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
      if (
        /^(Heading1|Title|Ttulo1)$/i.test(style) &&
        chapter.paragraphs.length
      ) {
        chapters.push(chapter);
        chapter = { title: text.slice(0, 200), paragraphs: [] };
      } else chapter.paragraphs.push(text.replace(/\s+/gu, " "));
    }
    if (chapter.paragraphs.length) chapters.push(chapter);
  } else if (ext === ".epub") {
    const entries = await archiveEntries(
      bytes,
      (name) =>
        /\.(?:xml|opf|xhtml|html|htm)$/i.test(name) || name === "mimetype",
    );
    if (
      entries.get("mimetype")?.toString() !== "application/epub+zip" ||
      entries.has("META-INF/encryption.xml")
    )
      throw new Error(invalidArchive);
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
  } else if (ext === ".pdf") {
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
        const text = content.items
          .flatMap((item) =>
            "str" in item ? [item.str, item.hasEOL ? "\n" : " "] : [],
          )
          .join("")
          .trim();
        if (text) paragraphs.push(...textChapter(title, text).paragraphs);
        else incomplete = true;
        page.cleanup();
      }
      chapters = [{ title, paragraphs }];
    } finally {
      signal.removeEventListener("abort", cancel);
      await task.destroy().catch(() => {});
    }
  } else throw new Error("Importa un archivo EPUB, PDF, DOCX o TXT.");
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
    format: ext.slice(1),
    chapters,
    metadata: readingMetadata(chapters, {
      coverage: incomplete ? "PARTIAL_CONTENT" : "SUCCESS",
      warnings: incomplete
        ? ["Algunas secciones no contienen texto seleccionable o legible."]
        : [],
    }),
  };
}
