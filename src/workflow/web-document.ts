import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import {
  wordCount,
  type AccessState,
  type AnalysisStage,
  type DocumentBlock,
} from "../domain/document.ts";
import { fetchPublicHttps } from "../http/public-fetch.ts";
import {
  extractChapterImages,
  extractNovelSignals,
  maxChapterIllustrations,
  type NovelSignals,
  type RecoveredImage,
} from "./web-novel.ts";
import {
  extractWebNavigation,
  type WebSeriesNavigation,
} from "./web-navigation.ts";

const normalized = (value: string) => value.replace(/\s+/gu, " ").trim();
const prose = "p,blockquote,pre,h1,h2,h3,h4";
const ancillary =
  "nav,footer,aside,header,form,dialog,[role=navigation],[role=complementary],.comments,.comment,.comment-list,#comments,.reader-comments,.advertisement,.ads,.ad,.related-posts,.recommendations,.modal";
const credit =
  /^(?:translation of .{2,} by |translated by\b|translation by\b|translator\s*:|all translations belong to\b|copyright\b|©)/i;
const note =
  /^(?:\[?\s*(?:t\s*\/\s*n|translator['’]s note|translator note)\b)/i;
const promotion =
  /^(?:visit .+ for more (?:free )?chapters|please support our translations|subscribe to our newsletter|read (?:the )?next chapter|previous chapter|next chapter|table of contents)\b/i;
const enWords =
  /^(?:the|and|with|was|were|they|this|that|their|had|his|she|of|for|to|from|when|have|would|could|but)$/;
const esWords =
  /^(?:el|los|las|del|que|para|por|con|una|como|cuando|desde|pero|aunque|sus|ella|ellos|donde)$/;

export function detectLanguage(text: string, hint?: string) {
  const sample = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const english = sample.filter((word) => enWords.test(word)).length;
  const spanish = sample.filter((word) => esWords.test(word)).length;
  if (english >= 3 && english > spanish * 1.5) return "en";
  if (spanish >= 3 && spanish > english * 1.5) return "es";
  if (
    /\p{Script=Han}|\p{Script=Hangul}|\p{Script=Hiragana}|\p{Script=Cyrillic}/u.test(
      text,
    ) &&
    !english
  )
    return hint?.split("-")[0] || "other";
  return hint?.toLowerCase().split("-")[0] || "unknown";
}

export interface RecoveredDocument {
  state: AccessState;
  title?: string;
  author?: string;
  translator?: string;
  attributions: string[];
  blocks: DocumentBlock[];
  warnings: string[];
  sourceUrl?: string;
  languageHint?: string;
  timing: { accessMs?: number; extractionMs?: number; cleaningMs?: number };
  markupNarration?: boolean;
  recoveredWords?: number;
  navigation?: WebSeriesNavigation;
  /** Extra heading beside the chapter title, e.g. "Epilogue 1". */
  subtitle?: string;
  /** Novel-level signals (title, cover candidates) found before the page was stripped. */
  novel?: NovelSignals;
  /** Illustrations found inside the chapter prose, with their paragraph position. */
  images?: RecoveredImage[];
}

const subtitleKind =
  /^(?:prologue|epilogue|interlude|side story|extra|afterword|special|bonus|final|finale)\b/i;

/** Detects a secondary chapter heading such as "Epilogue 1" next to "Chapter 270". */
function detectSubtitle(document: Document) {
  const marked = normalized(
    document.querySelector(
      ".chapter-subtitle,.chapter-sub-title,.chapter-subname,[itemprop=alternativeHeadline]",
    )?.textContent ?? "",
  );
  const heading = document.querySelector("main h1,article h1,h1");
  const next = heading?.nextElementSibling;
  const sibling = next?.matches("h2,h3,.subtitle,.sub-title")
    ? normalized(next.textContent ?? "")
    : "";
  const siblingKind = subtitleKind.test(sibling) ? sibling : "";
  const fromTitle =
    /^(?:chapter|ch\.?|cap[ií]tulo)\s*#?\d+(?:\.\d+)?\s*[:|–—-]\s*(.+)$/iu.exec(
      normalized(heading?.textContent ?? ""),
    )?.[1];
  const found =
    [marked, siblingKind].find((value) => value && value.length <= 120) ||
    (fromTitle && subtitleKind.test(fromTitle) ? fromTitle : "");
  return found ? found.slice(0, 120) : undefined;
}

export function parseWebDocument(
  html: string,
  sourceUrl?: string,
): RecoveredDocument {
  const started = performance.now();
  const { document } = parseHTML(html);
  const mainTitle = normalized(
    document.querySelector("main h1, article h1, h1")?.textContent ?? "",
  );
  const meta = (key: string) =>
    document
      .querySelector(`meta[name="${key}"],meta[property="${key}"]`)
      ?.getAttribute("content")
      ?.trim() || undefined;
  const gutenberg = Boolean(
    sourceUrl &&
    /^https:\/\/(?:www\.)?gutenberg\.org\/cache\/epub\/\d+\//i.test(
      sourceUrl,
    ) &&
    document.querySelector("#pg-header #pg-start-separator") &&
    document.querySelector("#pg-footer #pg-end-separator"),
  );
  const result: RecoveredDocument = {
    state: "SUCCESS",
    title: (mainTitle || meta("og:title") || document.title)?.slice(0, 240),
    author: (
      meta("author") ||
      meta("article:author") ||
      (gutenberg ? meta("dc.creator") : undefined) ||
      document.querySelector("[rel=author]")?.textContent?.trim()
    )?.slice(0, 200),
    translator: meta("translator")?.slice(0, 200),
    attributions: [],
    blocks: [],
    warnings: [],
    languageHint: document.documentElement?.getAttribute("lang") || undefined,
    timing: {},
    navigation: extractWebNavigation(document, sourceUrl),
    novel: extractNovelSignals(document, sourceUrl),
    subtitle: detectSubtitle(document),
  };
  const initial = normalized(
    document.body?.textContent || document.textContent || "",
  );
  const accessTitle = `${document.title} ${mainTitle}`;
  const noscript = [...document.querySelectorAll("noscript")]
    .map((node) => node.textContent)
    .join(" ");
  const password = document.querySelector("input[type=password]");
  let suspect = 0;
  let duplicateCount = 0;
  const keepAttribution = (value: string) => {
    const text = normalized(value);
    if (!text || !credit.test(text)) return;
    if (!result.attributions.includes(text) && result.attributions.length < 8)
      result.attributions.push(text.slice(0, 300));
    result.translator ??=
      /(?:^translated by|^translation by|^translator\s*:|^translation of .+? by|^all translations belong to)\s+([^.!]+?)(?:[.!]|$)/i
        .exec(text)?.[1]
        ?.trim()
        .slice(0, 150);
  };
  for (const node of document.querySelectorAll(
    "script,style,template,noscript,svg,[hidden],[aria-hidden=true],[style],details:not([open])",
  )) {
    const style = node.getAttribute("style") ?? "";
    if (
      node.matches(
        "script,style,template,noscript,svg,[hidden],[aria-hidden=true],details:not([open])",
      ) ||
      /(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0\s*(?:!important|;|$)|font-size\s*:\s*0\s*(?:!important|;|$))/i.test(
        style,
      )
    ) {
      if (!node.matches("script,style,template,noscript,svg"))
        keepAttribution(node.textContent ?? "");
      node.remove();
    }
  }
  for (const node of document.querySelectorAll(ancillary)) {
    keepAttribution(node.textContent ?? "");
    for (const creditNode of node.querySelectorAll(
      "p,small,address,[itemprop=translator]",
    )) {
      keepAttribution(creditNode.textContent ?? "");
    }
    node.remove();
  }
  for (const breakNode of document.querySelectorAll("br")) {
    breakNode.replaceWith(document.createTextNode(" "));
  }
  const bookChapters = gutenberg
    ? [...document.querySelectorAll("body > .chapter")].filter(
        (chapter) => chapter.querySelector("h2") && chapter.querySelector("p"),
      )
    : [];
  const bookBlocks =
    bookChapters.length >= 2
      ? bookChapters.flatMap((chapter) =>
          [...chapter.querySelectorAll(prose)].filter(
            (node) =>
              !node.parentElement?.closest("p,pre,h1,h2,h3,h4") &&
              (!node.matches("blockquote") ||
                !node.querySelector("p,blockquote")),
          ),
        )
      : undefined;
  if (bookBlocks) result.attributions.push("Edición de Project Gutenberg.");
  const semantic = [
    ...document.querySelectorAll(
      ".chapter-inner,.chapter-content,#chapter-content,#chr-content,.reading-content,.cha-words,[itemprop=articleBody],article,main,[role=main]",
    ),
  ];
  const semanticRoot =
    semantic.find(
      (node) => node.querySelectorAll("p,blockquote").length >= 2,
    ) ?? document.body;
  // This reader declares which blocks are prose and uses CSS flex order as its reading order.
  const reader = semanticRoot.querySelector(".td-reading-flow");
  const readerChildren = reader ? [...reader.children] : [];
  const readerParagraphs = readerChildren.filter((node) =>
    node.matches("p.td-text-para"),
  );
  const markedReader =
    readerParagraphs.length >= 2 &&
    readerChildren.every(
      (node) =>
        !node.matches("p") ||
        node.matches(".td-text-para,.td-s-para-noise,.td-visible-watermark"),
    ) &&
    readerParagraphs.every((node) =>
      /^\d+$/u.test((node as HTMLElement).style.order),
    );
  const readerBlocks = markedReader
    ? readerChildren
        .filter((node) => node.matches("p"))
        .sort(
          (a, b) =>
            Number((a as HTMLElement).style.order) -
            Number((b as HTMLElement).style.order),
        )
    : undefined;
  const candidates = [...semanticRoot.querySelectorAll(prose)].filter(
    (node) =>
      !node.parentElement?.closest("p,pre,h1,h2,h3,h4") &&
      (!node.matches("blockquote") || !node.querySelector("p,blockquote")),
  );
  const directParents = new Map<Element, number>();
  for (const node of candidates)
    if (node.matches("p,blockquote") && node.parentElement) {
      directParents.set(
        node.parentElement,
        (directParents.get(node.parentElement) ?? 0) + 1,
      );
    }
  const dominant = [...directParents].sort(
    (left, right) => right[1] - left[1],
  )[0];
  const concentrated =
    dominant && dominant[1] >= 5 && dominant[1] >= candidates.length * 0.65
      ? dominant[0]
      : undefined;
  const readable =
    candidates.length < 2
      ? new Readability(document.cloneNode(true) as typeof document, {
          maxElemsToParse: 20000,
        }).parse()
      : null;
  const fallbackDocument = readable?.content
    ? parseHTML(readable.content).document
    : undefined;
  const fallback = fallbackDocument?.querySelectorAll(prose) ?? [];
  const selected = concentrated
    ? candidates.filter((node) => concentrated.contains(node))
    : candidates;
  const usesFallback =
    !readerBlocks && !bookBlocks && selected.length < 2 && fallbackDocument;
  const nodes =
    readerBlocks ??
    bookBlocks ??
    (selected.length >= 2 ? selected : [...fallback]);
  result.markupNarration = markedReader || Boolean(bookBlocks);
  result.timing.extractionMs = Math.round(performance.now() - started);
  const cleaning = performance.now();
  const seen = new Set<string>();
  let removedInserts = 0;
  result.recoveredWords = nodes.reduce(
    (total, node) => total + wordCount(node.textContent ?? ""),
    0,
  );
  result.blocks = nodes.flatMap((node, index) => {
    if (markedReader && node.matches("p.td-text-para")) {
      for (const insert of node.querySelectorAll(".td-s-noise")) {
        insert.replaceWith(document.createTextNode(" "));
        removedInserts++;
      }
    }
    const text = normalized(node.textContent ?? "");
    if (!text) return [];
    const id = `b${index + 1}`;
    const key = text.toLowerCase();
    const embeddedNoise = [...node.querySelectorAll("[class]")].some((child) =>
      /(?:^|[-_\s])noise(?:[-_\s]|$)/i.test(child.className),
    );
    let kind: DocumentBlock["kind"];
    if (
      credit.test(text) ||
      (markedReader && node.matches(".td-visible-watermark"))
    ) {
      kind = "attribution";
      keepAttribution(text);
    } else if (markedReader && node.matches(".td-s-para-noise"))
      kind = "unrelated_content";
    else if (promotion.test(text)) kind = "recommendation";
    else if (note.test(text)) kind = "translator_note";
    else if (node.matches("h1,h2,h3,h4")) kind = "chapter_heading";
    else if (
      embeddedNoise ||
      /\b(?:T\s*\/\s*N:|translator['’]s note:|all translations belong to|visit [\w.-]+ for more)/i.test(
        text,
      )
    ) {
      kind = "uncertain";
      suspect++;
      keepAttribution(
        text.slice(
          text.search(/all translations belong to/i) < 0
            ? text.length
            : text.search(/all translations belong to/i),
        ),
      );
    } else if (seen.has(key) && wordCount(text) >= 5) {
      kind = "duplicated_content";
      duplicateCount++;
    }
    if (!kind) seen.add(key);
    return [{ id, text, kind }];
  });
  result.timing.cleaningMs = Math.round(performance.now() - cleaning);
  if (!markedReader) {
    const proseNodes = new Set(
      nodes.filter((_, index) =>
        result.blocks.some(
          (block) => block.id === `b${index + 1}` && !block.kind,
        ),
      ),
    );
    const found = extractChapterImages(
      usesFallback ? fallbackDocument : semanticRoot,
      proseNodes,
      sourceUrl,
      usesFallback ? undefined : concentrated,
    );
    result.images = found.images;
    if (found.skipped)
      result.warnings.push(
        `Se omitieron ${found.skipped} ilustraciones: el límite es ${maxChapterIllustrations} por capítulo.`,
      );
  }
  if (removedInserts)
    result.warnings.push(
      `Se retiraron ${removedInserts} inserciones identificadas por el propio marcado de la página. Se conservaron los créditos.`,
    );
  if (duplicateCount)
    result.warnings.push(`Se omitieron ${duplicateCount} párrafos repetidos.`);
  if (suspect)
    result.warnings.push(
      `Se excluyeron ${suspect} párrafos con marcas, notas o inserciones difíciles de separar.`,
    );
  const usableWords = result.blocks.reduce(
    (sum, block) => sum + (block.kind ? 0 : wordCount(block.text)),
    0,
  );
  if (
    /(?:checking your browser|verify you are human|just a moment\b|captcha|access denied|attention required)/i.test(
      accessTitle,
    ) ||
    (usableWords < 30 &&
      /(?:verify you are human|complete the CAPTCHA|access to this page has been denied|checking your browser)/i.test(
        initial,
      ))
  )
    result.state = "ACCESS_RESTRICTED";
  else if (
    /^(?:\s*(?:sign in|login|log in|member login)\s*[|–:-]?)/i.test(
      accessTitle,
    ) ||
    (usableWords < 30 &&
      (password ||
        /(?:log in to read|login to continue|sign in to access)/i.test(
          initial,
        )))
  )
    result.state = "LOGIN_REQUIRED";
  else if (
    usableWords < 30 &&
    /(?:enable JavaScript|requires JavaScript|JavaScript to run)/i.test(
      noscript || initial,
    )
  )
    result.state = "JAVASCRIPT_REQUIRED";
  else if (
    (usableWords < 30 && !result.markupNarration) ||
    usableWords === 0 ||
    /\b(?:404|page not found|chapter not found)\b/i.test(accessTitle)
  )
    result.state = "INSUFFICIENT_CONTENT";
  else if (
    suspect ||
    /(?:continue reading with a subscription|sign in to read the rest|preview of this chapter)\b/i.test(
      initial,
    )
  )
    result.state = "PARTIAL_CONTENT";
  return result;
}

export async function recoverWebDocument(
  rawUrl: string,
  signal: AbortSignal,
  download = fetchPublicHttps,
  report?: (stage: AnalysisStage) => Promise<void>,
): Promise<RecoveredDocument> {
  const started = performance.now();
  const timeout = AbortSignal.timeout(12000);
  await report?.("connecting");
  let downloaded = false;
  try {
    const response = await download(rawUrl, {
      signal: AbortSignal.any([signal, timeout]),
      maxBytes: 1500000,
      onDownload: report ? () => report("downloading") : undefined,
      allowedContentTypes: /^(text\/html|application\/xhtml\+xml|text\/plain)$/,
      allowedHosts:
        process.env.VOKAI_STRICT_ARTICLE_HOSTS === "1"
          ? (process.env.VOKAI_ARTICLE_HOSTS ?? "")
              .split(",")
              .map((host) => host.trim().toLowerCase())
              .filter(Boolean)
          : undefined,
    });
    downloaded = true;
    await report?.("extracting");
    const accessMs = Math.round(performance.now() - started);
    const text = Buffer.from(response.bytes).toString("utf8");
    const recovered =
      response.contentType === "text/plain"
        ? {
            state: (text.trim().length >= 20
              ? "SUCCESS"
              : "INSUFFICIENT_CONTENT") as AccessState,
            blocks: text
              .split(/\r?\n\s*\r?\n/u)
              .map((value, index) => ({
                id: `b${index + 1}`,
                text: normalized(value),
              }))
              .filter((block) => block.text),
            warnings: [],
            attributions: [],
            timing: {},
          }
        : parseWebDocument(text, response.url);
    return {
      ...recovered,
      sourceUrl: response.url,
      timing: { ...recovered.timing, accessMs },
    };
  } catch (error) {
    signal.throwIfAborted();
    const message = error instanceof Error ? error.message : "";
    const state: AccessState =
      timeout.aborted ||
      (error instanceof Error && error.name === "TimeoutError")
        ? "TIMEOUT"
        : downloaded
          ? "EXTRACTION_ERROR"
          : /HTTP 401\b/.test(message)
            ? "LOGIN_REQUIRED"
            : /HTTP 403\b/.test(message)
              ? "HTTP_FORBIDDEN"
              : /HTTP 429\b/.test(message)
                ? "HTTP_RATE_LIMITED"
                : /HTTP (?:402|451)\b/.test(message)
                  ? "ACCESS_RESTRICTED"
                  : /HTTP (?:404|410)\b/.test(message)
                    ? "INSUFFICIENT_CONTENT"
                    : /invalid url|no compatible|tamaño máximo|no (?:están |son )?permitid|HTTPS|destino público seguro|sitio no está habilitado/i.test(
                          message,
                        )
                      ? "UNSUPPORTED_CONTENT"
                      : "NETWORK_ERROR";
    return {
      state,
      blocks: [],
      warnings: [],
      attributions: [],
      timing: { accessMs: Math.round(performance.now() - started) },
    };
  }
}
