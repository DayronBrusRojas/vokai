import { accessStates, isUsable, wordCount } from "../domain/document.ts";
import {
  readingMetadata,
  type ReadingChapter,
  type ReadingMetadata,
  type ReadingNovel,
} from "../domain/reading.ts";
import { downloadIllustrations, downloadNovelCover } from "./web-media.ts";
import { resolveNovelTitle } from "./web-novel.ts";
import {
  detectLanguage,
  recoverWebDocument,
  type RecoveredDocument,
} from "./web-document.ts";

export type WebChapterLink = {
  title: string;
  url: string;
};

export type WebSeriesNavigation = {
  nextUrl?: string;
  prevUrl?: string;
  tocUrl?: string;
  chapters: WebChapterLink[];
};

const MAX_SERIES_CHAPTERS = 500;

const IGNORED_PATH_RE =
  /\/(?:login|signin|sign-in|register|signup|sign-up|logout|account|profile|settings|search|tags?|categor(?:y|ies)|genres?|authors?|users?|members?|comments?|donate|patreon|ko-fi|discord|privacy|terms|contact|about|dmca|faq|rss|feed|wp-admin|wp-login)\b/i;

const NEXT_STRONG_RE =
  /\b(?:next\s+chapter|next\s+ch\.?|siguiente\s+cap[ií]tulo|cap[ií]tulo\s+siguiente|next\s+part|next\s+episode|next\s+page)\b/i;
const NEXT_SHORT_RE =
  /^(?:next|siguiente|sig\.?|next\s*[→»>›]|[→»>›]\s*next|»|→|›)$/i;
const PREV_STRONG_RE =
  /\b(?:prev(?:ious)?\s+chapter|prev(?:ious)?\s+ch\.?|cap[ií]tulo\s+anterior|prev(?:ious)?\s+part|prev(?:ious)?\s+episode)\b/i;
const PREV_SHORT_RE =
  /^(?:prev(?:ious)?|anterior|ant\.?|[←«<‹]\s*prev(?:ious)?|prev(?:ious)?\s*[←«<‹]|«|←|‹)$/i;
const TOC_RE =
  /\b(?:table\s+of\s+contents|contents|all\s+chapters|chapter\s+list|chapter\s+index|fiction\s+page|novel\s+page|story\s+page|series\s+index|book\s+index|[ií]ndice|lista\s+de\s+cap[ií]tulos|todos\s+los\s+cap[ií]tulos)\b/i;

const CHAPTER_TEXT_RE =
  /\b(?:chapter|ch\.?|cap[ií]tulo|cap\.?|episode|ep\.?|part|prologue|epilogue|interlude|side\s+story|extra|afterword|arc|vol(?:ume)?\.?)\b|^\s*(?:#?\d{1,4})\s*[:.\-–—]/i;
const CHAPTER_PATH_RE =
  /(?:chapter|ch|cap|capitulo|episode|ep|part|prologue|epilogue)[-_/\s]*\d+|\/c\d+\b|\/\d{1,6}\/?$/i;

function normalizeText(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

export function normalizeSeriesUrl(rawHref: string, baseUrl: string) {
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    /^(?:javascript|mailto|tel|data):/i.test(trimmed)
  ) {
    return undefined;
  }
  try {
    const base = new URL(baseUrl);
    const resolved = new URL(trimmed, base);
    if (resolved.protocol !== "https:") return undefined;
    if (resolved.username || resolved.password || resolved.port)
      return undefined;
    if (resolved.hostname.toLowerCase() !== base.hostname.toLowerCase()) {
      return undefined;
    }
    resolved.hash = "";
    return resolved.href;
  } catch {
    return undefined;
  }
}

function sameNormalizedUrl(a?: string, b?: string) {
  if (!a || !b) return false;
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

function urlPatternSignature(href: string) {
  try {
    const url = new URL(href);
    const segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((seg, index, arr) => {
        if (/^\d+$/.test(seg)) return "{N}";
        if (
          /^(?:chapter|ch|cap|capitulo|episode|ep|part|c)[-_]?\d+/i.test(seg)
        ) {
          return seg.replace(/\d+.*$/, "{N}");
        }
        // If previous segment is a chapter ID/number, collapse variable slug
        if (
          index > 0 &&
          index === arr.length - 1 &&
          (/^\d+$/.test(arr[index - 1]) ||
            /^(?:chapter|ch|cap|episode|part)$/i.test(arr[index - 1]))
        ) {
          return "{SLUG}";
        }
        return seg.toLowerCase();
      });
    return `${url.hostname}/${segments.join("/")}`;
  } catch {
    return href;
  }
}

function extractLeadingChapterNumber(title: string, url: string) {
  const fromTitle =
    /(?:chapter|ch\.?|cap[ií]tulo|cap\.?|episode|ep\.?|part)\s*#?(\d+(?:\.\d+)?)/i.exec(
      title,
    ) ?? /^\s*#?(\d+(?:\.\d+)?)\s*[:.\-–—\s]/.exec(title);
  if (fromTitle) return Number(fromTitle[1]);
  const fromUrl =
    /(?:chapter|ch|cap|capitulo|episode|ep|part|c)[-_/\s]*(\d+)/i.exec(url);
  if (fromUrl) return Number(fromUrl[1]);
  return undefined;
}

export function extractWebNavigation(
  document: Document,
  sourceUrl?: string,
): WebSeriesNavigation {
  if (!sourceUrl) return { chapters: [] };

  let nextUrl: string | undefined;
  let nextScore = 0;
  let prevUrl: string | undefined;
  let prevScore = 0;
  let tocUrl: string | undefined;
  let tocScore = 0;

  // 1. Check <link rel="next|prev|contents|index|up">
  for (const link of document.querySelectorAll("link[rel][href]")) {
    const rel = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
    const href = normalizeSeriesUrl(link.getAttribute("href") ?? "", sourceUrl);
    if (!href || sameNormalizedUrl(href, sourceUrl)) continue;
    if (rel.includes("next") && 9 > nextScore) {
      nextUrl = href;
      nextScore = 9;
    }
    if (rel.includes("prev") && 9 > prevScore) {
      prevUrl = href;
      prevScore = 9;
    }
    if (
      (rel.includes("contents") ||
        rel.includes("index") ||
        rel.includes("up")) &&
      7 > tocScore
    ) {
      tocUrl = href;
      tocScore = 7;
    }
  }

  // 2. Scan all <a> elements for next / prev / toc & chapter list candidates
  type RawCandidate = {
    title: string;
    url: string;
    signature: string;
    inChapterContainer: boolean;
    looksLikeChapter: boolean;
    order: number;
  };
  const candidates: RawCandidate[] = [];
  let order = 0;

  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = normalizeSeriesUrl(
      anchor.getAttribute("href") ?? "",
      sourceUrl,
    );
    if (!href) continue;
    const pathname = new URL(href).pathname;
    if (IGNORED_PATH_RE.test(pathname)) continue;

    const text = normalizeText(anchor.textContent ?? "");
    const aria = normalizeText(
      `${anchor.getAttribute("aria-label") ?? ""} ${anchor.getAttribute("title") ?? ""}`,
    );
    const idClass = `${anchor.getAttribute("id") ?? ""} ${anchor.getAttribute("class") ?? ""}`;
    const rel = (anchor.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
    const combinedLabel = `${text} ${aria}`.trim();
    const isSame = sameNormalizedUrl(href, sourceUrl);

    if (!isSame) {
      // Next chapter detection
      let nScore = 0;
      if (rel.includes("next")) nScore = Math.max(nScore, 10);
      if (NEXT_STRONG_RE.test(combinedLabel)) nScore = Math.max(nScore, 9);
      if (
        /(?:next[-_]?chap|next[-_]?chapter|btn[-_]?next|chapter[-_]?next)/i.test(
          idClass,
        )
      ) {
        nScore = Math.max(nScore, 8);
      }
      if (NEXT_SHORT_RE.test(text) || NEXT_SHORT_RE.test(aria)) {
        nScore = Math.max(nScore, CHAPTER_PATH_RE.test(pathname) ? 7 : 5);
      }
      if (nScore > nextScore) {
        nextScore = nScore;
        nextUrl = href;
      }

      // Prev chapter detection
      let pScore = 0;
      if (rel.includes("prev")) pScore = Math.max(pScore, 10);
      if (PREV_STRONG_RE.test(combinedLabel)) pScore = Math.max(pScore, 9);
      if (
        /(?:prev[-_]?chap|prev[-_]?chapter|btn[-_]?prev|chapter[-_]?prev)/i.test(
          idClass,
        )
      ) {
        pScore = Math.max(pScore, 8);
      }
      if (PREV_SHORT_RE.test(text) || PREV_SHORT_RE.test(aria)) {
        pScore = Math.max(pScore, CHAPTER_PATH_RE.test(pathname) ? 7 : 5);
      }
      if (pScore > prevScore) {
        prevScore = pScore;
        prevUrl = href;
      }

      // TOC detection
      let tScore = 0;
      if (
        rel.includes("contents") ||
        rel.includes("index") ||
        rel.includes("up")
      ) {
        tScore = Math.max(tScore, 8);
      }
      if (TOC_RE.test(combinedLabel)) tScore = Math.max(tScore, 9);
      if (
        /(?:^|\s|[-_])(toc|chapter-list-link|all-chapters|index-link)(?:\s|[-_]|$)/i.test(
          idClass,
        )
      ) {
        tScore = Math.max(tScore, 7);
      }
      if (tScore > tocScore) {
        tocScore = tScore;
        tocUrl = href;
      }
    }

    // Chapter list candidate filtering
    if (
      !text ||
      text.length > 160 ||
      NEXT_STRONG_RE.test(text) ||
      NEXT_SHORT_RE.test(text) ||
      PREV_STRONG_RE.test(text) ||
      PREV_SHORT_RE.test(text) ||
      TOC_RE.test(text)
    ) {
      continue;
    }

    const inChapterContainer = Boolean(
      anchor.closest(
        ".chapter-list, .list-chapter, .chapters, #chapters, #chapter-list, .wp-manga-chapter, .eplister, .clstyle, [class*='chapter-list'], [id*='chapter-list'], [data-chapters], table#chapters",
      ),
    );
    const looksLikeChapter =
      inChapterContainer ||
      CHAPTER_TEXT_RE.test(text) ||
      CHAPTER_PATH_RE.test(pathname);

    if (!looksLikeChapter) continue;

    candidates.push({
      title: text.slice(0, 160),
      url: href,
      signature: urlPatternSignature(href),
      inChapterContainer,
      looksLikeChapter,
      order: order++,
    });
  }

  // Group candidates by structural URL signature and prefer dedicated chapter containers
  const groups = new Map<string, RawCandidate[]>();
  for (const candidate of candidates) {
    const key = `${candidate.inChapterContainer ? "C:" : "G:"}${candidate.signature}`;
    const list = groups.get(key) ?? [];
    list.push(candidate);
    groups.set(key, list);
  }

  let bestGroup: RawCandidate[] = [];
  let bestGroupScore = 0;
  for (const list of groups.values()) {
    const uniqueUrls = new Set(
      list.map((item) => item.url.replace(/\/+$/, "")),
    );
    if (uniqueUrls.size < 2) continue;
    const containerBoost = list[0].inChapterContainer ? 1.5 : 1;
    const chapterTextRatio =
      list.filter((item) => CHAPTER_TEXT_RE.test(item.title)).length /
      list.length;
    const score = uniqueUrls.size * containerBoost * (0.6 + chapterTextRatio);
    if (score > bestGroupScore) {
      bestGroupScore = score;
      bestGroup = list;
    }
  }

  // Deduplicate bestGroup preserving DOM order
  const seenUrls = new Set<string>();
  const chapters: WebChapterLink[] = [];
  for (const item of bestGroup) {
    const norm = item.url.replace(/\/+$/, "");
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    chapters.push({ title: item.title, url: item.url });
    if (chapters.length >= MAX_SERIES_CHAPTERS) break;
  }

  // If the site lists newest chapters first (e.g., Chapter 120 -> Chapter 1), reverse to reading order!
  if (chapters.length >= 2) {
    const nums = chapters
      .map((c) => extractLeadingChapterNumber(c.title, c.url))
      .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
    if (nums.length >= 2 && nums[0] > nums[nums.length - 1]) {
      let descendingPairs = 0;
      for (let i = 1; i < nums.length; i++) {
        if (nums[i] <= nums[i - 1]) descendingPairs++;
      }
      if (descendingPairs >= (nums.length - 1) * 0.75) {
        chapters.reverse();
      }
    }
  }

  return { nextUrl, prevUrl, tocUrl, chapters };
}

export function recoveredToChapter(
  recovered: RecoveredDocument,
  fallbackTitle: string,
  fallbackUrl: string,
): {
  chapter: ReadingChapter;
  words: number;
  excludedBlocks: number;
  notes: string[];
} {
  const prose = recovered.blocks.filter((block) => !block.kind);
  const paragraphs = prose.map((block) => block.text);
  const notes = recovered.blocks
    .filter((block) => block.kind === "translator_note")
    .slice(0, 20)
    .map((block) => block.text.slice(0, 1000));
  const words = paragraphs.reduce((sum, text) => sum + wordCount(text), 0);
  const url = recovered.sourceUrl ?? fallbackUrl;

  return {
    chapter: {
      title: (recovered.title || fallbackTitle).slice(0, 200),
      ...(recovered.subtitle ? { subtitle: recovered.subtitle } : {}),
      paragraphs,
      url,
      loaded: true,
      ...(recovered.navigation?.nextUrl
        ? { nextUrl: recovered.navigation.nextUrl }
        : {}),
      ...(recovered.navigation?.prevUrl
        ? { prevUrl: recovered.navigation.prevUrl }
        : {}),
      ...(recovered.navigation?.tocUrl
        ? { tocUrl: recovered.navigation.tocUrl }
        : {}),
    },
    words,
    excludedBlocks: recovered.blocks.length - prose.length,
    notes,
  };
}

function assertEnglishRecovered(recovered: RecoveredDocument) {
  if (!isUsable(recovered.state)) {
    throw new Error(
      accessStates[recovered.state] ||
        "No pudimos recuperar el texto de esta página.",
    );
  }
  const prose = recovered.blocks.filter((block) => !block.kind);
  const sample = prose
    .slice(0, 60)
    .map((block) => block.text)
    .join(" ");
  const language = detectLanguage(sample, recovered.languageHint);
  if (language !== "en") {
    throw new Error(
      language === "unknown"
        ? accessStates.UNCERTAIN_EXTRACTION
        : accessStates.LANGUAGE_MISMATCH,
    );
  }
}

export async function loadWebChapter(
  chapterUrl: string,
  signal: AbortSignal,
  download?: Parameters<typeof recoverWebDocument>[2],
) {
  const recovered = await recoverWebDocument(chapterUrl, signal, download);
  assertEnglishRecovered(recovered);
  const extracted = recoveredToChapter(
    recovered,
    new URL(chapterUrl).hostname,
    chapterUrl,
  );
  if (extracted.words < 20) {
    throw new Error(accessStates.INSUFFICIENT_CONTENT);
  }
  const media = await attachIllustrations(
    extracted.chapter,
    recovered,
    signal,
    download,
  );
  return {
    ...extracted,
    chapter: media.chapter,
    warnings: media.warnings,
    recovered,
  };
}

/** Downloads the chapter illustrations; a failure only produces a warning. */
async function attachIllustrations(
  chapter: ReadingChapter,
  recovered: RecoveredDocument,
  signal: AbortSignal,
  download?: Parameters<typeof recoverWebDocument>[2],
) {
  if (!recovered.images?.length) return { chapter, warnings: [] as string[] };
  const { illustrations, warnings } = await downloadIllustrations(
    recovered.images,
    chapter.url,
    signal,
    download,
  ).catch(() => ({
    illustrations: [],
    warnings: ["No se pudieron descargar las ilustraciones del capítulo."],
  }));
  return {
    chapter: illustrations.length ? { ...chapter, illustrations } : chapter,
    warnings,
  };
}

/**
 * Detects the novel title (with evidence) and cover from a recovered page. "kind"
 * says whether the page is the novel index or a chapter. Never throws on image failures.
 */
export async function detectNovel(
  recovered: RecoveredDocument,
  kind: "toc" | "chapter",
  signal: AbortSignal,
  options: {
    download?: Parameters<typeof recoverWebDocument>[2];
    fallbackTitle?: string;
    reuseCover?: ReadingNovel["cover"];
  } = {},
): Promise<{ novel: ReadingNovel; warnings: string[]; resolved: boolean }> {
  const signals = recovered.novel;
  const resolvedTitle = signals ? resolveNovelTitle(signals, kind) : undefined;
  const pageUrl = recovered.sourceUrl ?? signals?.pageUrl;
  const title = (
    resolvedTitle?.title ||
    options.fallbackTitle ||
    recovered.title ||
    (pageUrl ? new URL(pageUrl).hostname : "Lectura")
  ).slice(0, 200);
  const warnings: string[] = [];
  const cover = signals?.covers.length
    ? await downloadNovelCover(
        signals.covers,
        title,
        pageUrl,
        signal,
        options.download,
        options.reuseCover,
      ).catch(() => undefined)
    : undefined;
  if (signals?.covers.length && !cover)
    warnings.push("No se pudo descargar la portada de la novela.");
  const author = (recovered.author ?? signals?.author)?.slice(0, 200);
  return {
    resolved: Boolean(resolvedTitle),
    warnings,
    novel: {
      title,
      titleSource:
        resolvedTitle?.source ??
        (kind === "toc" && recovered.title ? "toc" : "chapter"),
      ...(cover ? { cover } : {}),
      ...(signals?.description ? { description: signals.description } : {}),
      ...(author ? { author } : {}),
      ...(pageUrl ? { pageUrl } : {}),
    },
  };
}

/**
 * Re-discovers the novel data of an existing reading from its index page (or, without
 * one, from a chapter page).
 */
export async function refreshWebNovel(
  source: { tocUrl?: string; chapterUrl?: string },
  signal: AbortSignal,
  options: {
    download?: Parameters<typeof recoverWebDocument>[2];
    reuseCover?: ReadingNovel["cover"];
  } = {},
) {
  const url = source.tocUrl ?? source.chapterUrl;
  if (!url)
    throw new Error("Esta lectura no tiene una página de novela conocida.");
  const recovered = await recoverWebDocument(url, signal, options.download);
  if (!recovered.novel)
    throw new Error(
      "No pudimos abrir la página de la novela para actualizar sus datos.",
    );
  return detectNovel(
    recovered,
    source.tocUrl ? "toc" : "chapter",
    signal,
    options,
  );
}

export async function discoverWebToc(
  tocUrl: string,
  signal: AbortSignal,
  download?: Parameters<typeof recoverWebDocument>[2],
) {
  const recovered = await recoverWebDocument(tocUrl, signal, download);
  const chapters = recovered.navigation?.chapters ?? [];
  return {
    title: recovered.title,
    author: recovered.author,
    sourceUrl: recovered.sourceUrl ?? tocUrl,
    chapters,
    recovered,
  };
}

export async function importWebSeries(
  rawUrl: string,
  signal: AbortSignal,
  download?: Parameters<typeof recoverWebDocument>[2],
): Promise<{
  title: string;
  author?: string;
  sourceUrl: string;
  chapters: ReadingChapter[];
  metadata: ReadingMetadata;
  initialChapter: number;
}> {
  const recovered = await recoverWebDocument(rawUrl, signal, download);
  const nav = recovered.navigation ?? { chapters: [] };
  const resolvedUrl = recovered.sourceUrl ?? rawUrl;
  const proseCount = recovered.blocks.filter((b) => !b.kind).length;
  const proseWords = recovered.blocks
    .filter((b) => !b.kind)
    .reduce((sum, b) => sum + wordCount(b.text), 0);

  // Detect if the submitted URL is a Table of Contents / Novel Index page
  const isTocPage =
    nav.chapters.length >= 2 &&
    (!isUsable(recovered.state) ||
      proseWords < 180 ||
      (nav.chapters.length >= 5 && proseCount <= 8));

  if (isTocPage) {
    const firstLink = nav.chapters[0];
    const firstLoaded = await loadWebChapter(firstLink.url, signal, download);
    const chapters: ReadingChapter[] = nav.chapters.map((link, index) =>
      index === 0
        ? {
            ...firstLoaded.chapter,
            title: link.title || firstLoaded.chapter.title,
            tocUrl: resolvedUrl,
          }
        : {
            title: link.title,
            url: link.url,
            paragraphs: [],
            loaded: false,
            tocUrl: resolvedUrl,
          },
    );

    const detected = await detectNovel(recovered, "toc", signal, {
      download,
      fallbackTitle:
        recovered.title ||
        firstLoaded.recovered.title ||
        new URL(resolvedUrl).hostname,
    });
    const metadata = readingMetadata(chapters, {
      coverage: firstLoaded.recovered.state,
      recoveredWords: firstLoaded.recovered.recoveredWords ?? firstLoaded.words,
      excludedBlocks: firstLoaded.excludedBlocks,
      credits: firstLoaded.recovered.attributions,
      notes: firstLoaded.notes,
      warnings: [
        ...firstLoaded.recovered.warnings,
        ...firstLoaded.warnings,
        ...detected.warnings,
        `Índice detectado con ${chapters.length} capítulos. Los siguientes capítulos se cargan automáticamente al avanzar.`,
      ],
      series: {
        tocUrl: resolvedUrl,
        totalDiscovered: chapters.length,
      },
      novel: detected.novel,
    });

    return {
      title: detected.novel.title.slice(0, 200),
      author:
        recovered.author ??
        firstLoaded.recovered.author ??
        detected.novel.author,
      sourceUrl: resolvedUrl,
      chapters,
      metadata,
      initialChapter: 0,
    };
  }

  // Otherwise, treat the submitted URL as a chapter/article page
  assertEnglishRecovered(recovered);
  const current = recoveredToChapter(
    recovered,
    new URL(resolvedUrl).hostname,
    resolvedUrl,
  );
  if (current.words < 20) {
    throw new Error(accessStates.INSUFFICIENT_CONTENT);
  }

  const chapterWithMedia = await attachIllustrations(
    current.chapter,
    recovered,
    signal,
    download,
  );
  current.chapter = chapterWithMedia.chapter;
  let seriesAuthor = recovered.author;
  let tocRecovered: RecoveredDocument | undefined;
  let tocChapters = nav.chapters;
  let tocUrl = nav.tocUrl;

  // If the chapter page doesn't list all chapters directly, do a fast best-effort TOC fetch if a tocUrl was found
  if (tocUrl && !sameNormalizedUrl(tocUrl, resolvedUrl)) {
    try {
      const toc = await discoverWebToc(
        tocUrl,
        AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
        download,
      );
      tocRecovered = toc.recovered;
      if (toc.chapters.length >= 2) {
        if (tocChapters.length < 2) tocChapters = toc.chapters;
        if (toc.author) seriesAuthor = toc.author;
        tocUrl = toc.sourceUrl;
      }
    } catch {
      // Non-fatal: chapter still works with nextUrl navigation!
    }
  }

  let chapters: ReadingChapter[] = [current.chapter];
  let initialChapter = 0;

  if (tocChapters.length >= 2) {
    const matchIndex = tocChapters.findIndex((link) =>
      sameNormalizedUrl(link.url, resolvedUrl),
    );
    if (matchIndex >= 0) {
      chapters = tocChapters.map((link, index) =>
        index === matchIndex
          ? {
              ...current.chapter,
              title: link.title || current.chapter.title,
              ...(tocUrl ? { tocUrl } : {}),
            }
          : {
              title: link.title,
              url: link.url,
              paragraphs: [],
              loaded: false,
              ...(tocUrl ? { tocUrl } : {}),
            },
      );
      initialChapter = matchIndex;
    }
  }

  let detected = tocRecovered
    ? await detectNovel(tocRecovered, "toc", signal, { download })
    : undefined;
  if (!detected?.resolved) {
    detected = await detectNovel(recovered, "chapter", signal, {
      download,
      fallbackTitle: recovered.title || new URL(resolvedUrl).hostname,
    });
  }
  const warnings = [
    ...recovered.warnings,
    ...chapterWithMedia.warnings,
    ...detected.warnings,
  ];
  if (chapters.length > 1) {
    warnings.push(
      `Se detectó una serie de ${chapters.length} capítulos. Puedes saltar o avanzar al siguiente capítulo directamente.`,
    );
  } else if (current.chapter.nextUrl) {
    warnings.push(
      "Se detectó el enlace al siguiente capítulo. Al terminar, pulsa «Capítulo siguiente» para cargarlo automáticamente.",
    );
  }

  const metadata = readingMetadata(chapters, {
    coverage: recovered.state,
    recoveredWords: recovered.recoveredWords ?? current.words,
    excludedBlocks: current.excludedBlocks,
    credits: recovered.attributions,
    notes: current.notes,
    warnings,
    novel: detected.novel,
    ...(tocUrl || chapters.length > 1
      ? {
          series: {
            tocUrl,
            totalDiscovered: chapters.length,
          },
        }
      : {}),
  });

  return {
    title: detected.novel.title.slice(0, 200),
    author: seriesAuthor ?? detected.novel.author,
    sourceUrl: resolvedUrl,
    chapters,
    metadata,
    initialChapter,
  };
}
