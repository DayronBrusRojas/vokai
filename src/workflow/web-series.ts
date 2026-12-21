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
import {
  extractWebNavigation,
  normalizeSeriesUrl,
  sameNormalizedUrl,
  type WebChapterLink,
  type WebSeriesNavigation,
} from "./web-navigation.ts";

export {
  extractWebNavigation,
  normalizeSeriesUrl,
  type WebChapterLink,
  type WebSeriesNavigation,
};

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
