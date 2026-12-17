import type { ReadingNovel } from "../domain/reading.ts";

/**
 * Signals about the NOVEL (not the chapter) found in a web page. Everything here is
 * untrusted page data: it is only ever used as text or as a candidate URL that is later
 * fetched through the SSRF-safe public downloader.
 */
export type NovelSignals = {
  pageUrl?: string;
  siteName?: string;
  /** Name of a Book / series node, or of the series a chapter belongs to. */
  jsonld?: string;
  /** Novel name taken from a breadcrumb or from a link back to the series. */
  breadcrumb?: string;
  /** Main heading of the page (only trusted on table-of-contents pages). */
  heading?: string;
  /** Explicit novel-name meta such as og:novel:novel_name. */
  ogNovelName?: string;
  ogTitle?: string;
  titleTag?: string;
  /** Title of the chapter itself, used to avoid mistaking it for the novel. */
  chapterTitle?: string;
  covers: ImageCandidate[];
  description?: string;
  author?: string;
};

export type ImageCandidate = { url: string; alt?: string; source: string };
export type NovelTitle = {
  title: string;
  source: ReadingNovel["titleSource"];
};

const normalized = (value: string) => value.replace(/\s+/gu, " ").trim();
const key = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const chapterStart =
  /^(?:(?:chapter|chap\.?|ch\.?|episode|ep\.?|cap[ií]tulo|cap\.?|vol(?:ume)?\.?|part)\s*#?\d+|(?:prologue|epilogue|interlude|side story|afterword)\b)/iu;
const trailingChapter =
  /\s*[-–—:]?\s*\b(?:chapter|ch\.?|episode|ep\.?|cap[ií]tulo)\s*#?\d+.*$/iu;
const junkSegment =
  /^(?:read\b.*|(?:free\s+)?(?:light\s+|web\s+)?novels?(?:\s+online)?|(?:read\s+)?online|table of contents|contents|all chapters|chapter list|chapters?|index|home|menu|official(?:\s+site)?|fan\s*translat\w*|translated by.*|latest chapters?|untitled|loading.*)$/iu;
const genericCrumb =
  /^(?:home(?:page)?|inicio|novels?|light novels?|web novels?|library|series|browse|all novels|genres?|fiction|stories|books?|list|index|popular.*|latest.*|chapters?|table of contents)$/iu;
const separators = /\s*\|\s*|\s+[–—·»•›-]\s+|\s+::\s+/u;

function hostParts(sourceUrl?: string) {
  try {
    const host = new URL(sourceUrl ?? "").hostname
      .toLowerCase()
      .replace(/^www\./, "");
    const parts = host.split(".");
    return { host, label: parts.length > 1 ? parts.at(-2)! : host };
  } catch {
    return { host: "", label: "" };
  }
}

function siteLike(segment: string, signals: NovelSignals) {
  const value = key(segment);
  if (!value) return true;
  const { host, label } = hostParts(signals.pageUrl);
  return [signals.siteName, host, label].some(
    (candidate) => candidate && key(candidate) === value,
  );
}

function unwrapRead(segment: string) {
  return segment
    .replace(
      /^read\s+(.+?)\s+(?:online|free|novel|light novel|web novel|manga|manhwa|raw)\b.*$/iu,
      "$1",
    )
    .replace(
      /^(.+?)\s+(?:novel\s+)?(?:read\s+online|online\s+free|free\s+online|read\s+free|read\s+novel)\b.*$/iu,
      "$1",
    )
    .trim();
}

/** Extracts a plausible novel name from a `<title>`-like string, dropping site and chapter parts. */
export function novelFromTitleText(
  raw: string | undefined,
  signals: NovelSignals,
  chapterTitle?: string,
) {
  if (!raw) return;
  const kept: string[] = [];
  for (const part of raw.split(separators)) {
    let segment = normalized(part);
    if (!segment || siteLike(segment, signals) || chapterStart.test(segment))
      continue;
    const stripped = normalized(segment.replace(trailingChapter, ""));
    if (stripped) segment = stripped;
    segment = unwrapRead(segment);
    if (!segment || junkSegment.test(segment) || siteLike(segment, signals))
      continue;
    kept.push(segment);
  }
  const chapter = chapterTitle ? key(chapterTitle) : "";
  return kept
    .filter((candidate) => {
      const value = key(candidate);
      return !chapter || (value !== chapter && !chapter.includes(value));
    })[0]
    ?.slice(0, 200);
}

/** Picks the novel title and records which signal won. */
export function resolveNovelTitle(
  signals: NovelSignals,
  kind: "toc" | "chapter",
): NovelTitle | undefined {
  const chapterTitle = kind === "chapter" ? signals.chapterTitle : undefined;
  const fromText = (raw: string | undefined) =>
    novelFromTitleText(raw, signals, chapterTitle);
  const candidates: [NovelTitle["source"], string | undefined][] =
    kind === "toc"
      ? [
          ["jsonld", signals.jsonld],
          ["og", fromText(signals.ogNovelName)],
          ["toc", fromText(signals.heading)],
          ["og", fromText(signals.ogTitle)],
          ["title-pattern", fromText(signals.titleTag)],
        ]
      : [
          ["jsonld", signals.jsonld],
          ["og", fromText(signals.ogNovelName)],
          ["breadcrumb", signals.breadcrumb],
          ["title-pattern", fromText(signals.titleTag)],
          ["og", fromText(signals.ogTitle)],
        ];
  for (const [source, title] of candidates)
    if (title && !junkSegment.test(title) && !siteLike(title, signals))
      return { title: title.slice(0, 200), source };
}

const seriesType =
  /^(?:Book|BookSeries|CreativeWorkSeries|ComicSeries|Periodical|Series|WebSeries|Novel|ComicStory)$/u;

function types(node: Record<string, unknown>) {
  const value = node["@type"];
  return (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );
}

function jsonLdNodes(document: Document) {
  const nodes: Record<string, unknown>[] = [];
  const walk = (value: unknown, depth: number) => {
    if (nodes.length > 200 || depth > 5 || !value || typeof value !== "object")
      return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    nodes.push(value as Record<string, unknown>);
    walk((value as Record<string, unknown>)["@graph"], depth + 1);
  };
  for (const script of document.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    try {
      walk(JSON.parse(script.textContent ?? ""), 0);
    } catch {
      /* Malformed JSON-LD is ignored. */
    }
  }
  return nodes;
}

const text = (value: unknown): string | undefined => {
  if (typeof value === "string") return normalized(value) || undefined;
  if (Array.isArray(value)) return text(value[0]);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return text(record.name ?? record.url);
  }
};
const imageOf = (value: unknown): string | undefined => {
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value)) return imageOf(value[0]);
  if (value && typeof value === "object")
    return imageOf((value as Record<string, unknown>).url);
};

function breadcrumbName(document: Document, signals: NovelSignals) {
  const lists: string[][] = [];
  for (const node of jsonLdNodes(document)) {
    if (!types(node).includes("BreadcrumbList")) continue;
    const items = Array.isArray(node.itemListElement)
      ? (node.itemListElement as Record<string, unknown>[])
      : [];
    lists.push(
      [...items]
        .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0))
        .map((item) => text(item?.name) ?? text(item?.item) ?? "")
        .filter(Boolean),
    );
  }
  for (const selector of [
    '[aria-label*="readcrumb"] li',
    ".breadcrumb li",
    ".breadcrumbs li",
    ".breadcrumb a",
    ".breadcrumbs a",
    '[itemtype*="BreadcrumbList"] [itemprop="name"]',
  ]) {
    const items = [...document.querySelectorAll(selector)]
      .map((node) => normalized(node.textContent ?? ""))
      .filter(Boolean);
    if (items.length >= 2) lists.push(items);
  }
  for (const crumbs of lists) {
    const novel = crumbs
      .filter(
        (crumb) =>
          !genericCrumb.test(crumb) &&
          !chapterStart.test(crumb) &&
          !siteLike(crumb, signals),
      )
      // The crumb closest to the chapter is the novel unless it is the chapter itself.
      .at(-1);
    if (novel && key(novel) !== key(signals.chapterTitle ?? "\0"))
      return novel.slice(0, 200);
  }
}

const novelLinkSelector =
  ".novel-title,.book-title,.series-title,.series-name,.truyen-title,.novel-name,[itemprop=isPartOf] [itemprop=name]";

/** Collects every novel-level signal before the page is stripped for reading. */
export function extractNovelSignals(
  document: Document,
  sourceUrl?: string,
): NovelSignals {
  const meta = (name: string) =>
    document
      .querySelector(`meta[name="${name}"],meta[property="${name}"]`)
      ?.getAttribute("content")
      ?.trim() || undefined;
  const signals: NovelSignals = {
    pageUrl: sourceUrl,
    siteName: meta("og:site_name") ?? meta("application-name"),
    ogNovelName: meta("og:novel:novel_name") ?? meta("og:novel:name"),
    ogTitle: meta("og:title"),
    titleTag: normalized(document.title ?? "") || undefined,
    heading:
      normalized(
        document.querySelector(
          ".novel-title,.book-title,.series-title,main h1,article h1,h1",
        )?.textContent ?? "",
      ) || undefined,
    chapterTitle:
      normalized(
        document.querySelector("main h1,article h1,h1")?.textContent ?? "",
      ) || undefined,
    covers: [],
  };

  const covers: ImageCandidate[] = [];
  const base = sourceUrl;
  const addCover = (source: string, url?: string, alt?: string) => {
    const resolved = url ? resolveImageUrl(url, base) : undefined;
    if (
      resolved &&
      !decorativeUrl(resolved) &&
      !covers.some((item) => item.url === resolved)
    )
      covers.push({ url: resolved, alt: alt || undefined, source });
  };
  for (const node of jsonLdNodes(document)) {
    const kinds = types(node);
    const own = kinds.some((kind) => seriesType.test(kind));
    const parent = ["isPartOf", "partOfSeries", "partOfBook"]
      .map((field) => node[field])
      .flat()
      .find(
        (value): value is Record<string, unknown> =>
          Boolean(value) &&
          typeof value === "object" &&
          types(value as Record<string, unknown>).some((kind) =>
            seriesType.test(kind),
          ),
      );
    const holder = own ? node : parent;
    if (!holder) continue;
    signals.jsonld ??= text(holder.name)?.slice(0, 200);
    signals.description ??= text(holder.description);
    signals.author ??= text(holder.author)?.slice(0, 200);
    addCover("jsonld", imageOf(holder.image), text(holder.name));
  }
  addCover("og:image", meta("og:image") ?? meta("og:image:url"));
  for (const img of document.querySelectorAll(
    ".book-cover img,.novel-cover img,.series-cover img,.cover img,.book-img img,.summary_image img,.summary-image img,.poster img,img.cover,img[itemprop=image]",
  )) {
    addCover(
      "cover-element",
      imageSources(img, base)[0],
      normalized(img.getAttribute("alt") ?? ""),
    );
    if (covers.length >= 5) break;
  }
  addCover("twitter:image", meta("twitter:image") ?? meta("twitter:image:src"));
  signals.covers = covers.slice(0, 5);
  signals.description ??= meta("og:description") ?? meta("description");
  signals.description = signals.description
    ? normalized(signals.description).slice(0, 600)
    : undefined;

  signals.breadcrumb = breadcrumbName(document, signals);
  if (!signals.breadcrumb) {
    const explicit = [...document.querySelectorAll(novelLinkSelector)]
      .map((node) => normalized(node.textContent ?? ""))
      .find(
        (value) =>
          value &&
          !genericCrumb.test(value) &&
          !chapterStart.test(value) &&
          key(value) !== key(signals.chapterTitle ?? "\0"),
      );
    signals.breadcrumb = explicit?.slice(0, 200);
  }
  return signals;
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

const decorativeName =
  /(?:^|[/_.\-?=&])(?:pixel|tracking|tracker|beacon|spacer|blank|1x1|avatars?|gravatar|emoji|emoticons?|favicon|logo|icons?|sprites?|badge|doubleclick|adsbygoogle|adserver|advert|ads?|banner|sponsor|share|social|loading|spinner|placeholder)(?:[/_.\-?=&\d]|$)/iu;
const decorativeHost =
  /^(?:[^/]*\.)?(?:gravatar\.com|doubleclick\.net|googlesyndication\.com|google-analytics\.com|scorecardresearch\.com|facebook\.com|pixel\.[^/]+)$/iu;
const decorativeContext =
  /(?:avatar|emoji|emoticon|logo|icon|sprite|advert|adsbygoogle|sponsor|social|share|author-box|profile|widget|related-)/iu;

export function decorativeUrl(url: string) {
  try {
    const parsed = new URL(url);
    return (
      decorativeHost.test(parsed.hostname) ||
      /\.(?:svg|gif|ico)$/iu.test(parsed.pathname) ||
      decorativeName.test(parsed.pathname + parsed.search)
    );
  } catch {
    return true;
  }
}

/** Resolves to an absolute https URL (http is upgraded); the downloader enforces the rest. */
export function resolveImageUrl(raw: string, base?: string) {
  const value = raw.trim();
  if (!value || /^(?:data|blob|javascript):/iu.test(value)) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || url.username || url.password) return;
    url.hash = "";
    return url.href.length <= 2048 ? url.href : undefined;
  } catch {
    return;
  }
}

function largestSrcset(value: string | null | undefined) {
  let best: { url: string; weight: number } | undefined;
  for (const entry of (value ?? "").split(/,\s+|,(?=\S+\s+\d)/u)) {
    const [url, descriptor] = entry.trim().split(/\s+/u);
    if (!url) continue;
    const weight = Number.parseFloat(descriptor ?? "") || 1;
    if (!best || weight > best.weight) best = { url, weight };
  }
  return best?.url;
}

/** Image URLs for an `<img>` in preference order, including lazy-load attributes. */
export function imageSources(img: Element, base?: string) {
  const picture = img.parentElement?.matches("picture")
    ? [...img.parentElement.querySelectorAll("source")]
    : [];
  const raw = [
    img.getAttribute("data-src"),
    img.getAttribute("data-lazy-src"),
    img.getAttribute("data-original"),
    img.getAttribute("data-lazy"),
    img.getAttribute("data-orig-file"),
    largestSrcset(img.getAttribute("data-srcset")),
    largestSrcset(img.getAttribute("srcset")),
    ...picture.map((source) =>
      largestSrcset(
        source.getAttribute("srcset") ?? source.getAttribute("data-srcset"),
      ),
    ),
    img.getAttribute("src"),
  ];
  const urls: string[] = [];
  for (const value of raw) {
    const url = value ? resolveImageUrl(value, base) : undefined;
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls.slice(0, 3);
}

export type RecoveredImage = {
  /** Candidate URLs in preference order; later ones are fallbacks. */
  urls: string[];
  /** The image is shown before prose paragraph number `paragraph`. */
  paragraph: number;
  alt: string;
  caption?: string;
  width?: number;
  height?: number;
};

export const maxChapterIllustrations = 12;
export const minIllustrationSide = 100;

function declared(value: string | null) {
  return value && /^\d{1,5}(?:px)?$/u.test(value.trim())
    ? Number.parseInt(value, 10)
    : undefined;
}

function captionOf(img: Element) {
  const figure = img.closest("figure,.wp-caption,.image-caption");
  const caption = figure?.querySelector(
    "figcaption,.wp-caption-text,.caption,.image-caption",
  );
  return normalized(caption?.textContent ?? "").slice(0, 300) || undefined;
}

/**
 * Finds chapter illustrations in document order and records how many prose paragraphs
 * precede each one. `prose` holds the elements that became reader paragraphs.
 */
export function extractChapterImages(
  root: ParentNode,
  prose: Set<Element>,
  baseUrl: string | undefined,
  container?: Element,
) {
  const images: RecoveredImage[] = [];
  const seen = new Set<string>();
  let before = 0;
  let skipped = 0;
  for (const node of root.querySelectorAll(
    "img,p,blockquote,pre,h1,h2,h3,h4",
  )) {
    if (prose.has(node)) {
      before++;
      continue;
    }
    if (node.localName !== "img" || (container && !container.contains(node)))
      continue;
    const urls = imageSources(node, baseUrl).filter(
      (url) => !decorativeUrl(url),
    );
    const width = declared(node.getAttribute("width"));
    const height = declared(node.getAttribute("height"));
    const context = [node, ...ancestors(node, 3)]
      .map((item) => `${item.id} ${item.getAttribute("class") ?? ""}`)
      .join(" ");
    if (
      !urls.length ||
      (width !== undefined && width < minIllustrationSide) ||
      (height !== undefined && height < minIllustrationSide) ||
      decorativeContext.test(context) ||
      urls.some((url) => seen.has(url))
    )
      continue;
    if (images.length >= maxChapterIllustrations) {
      skipped++;
      continue;
    }
    for (const url of urls) seen.add(url);
    images.push({
      urls,
      paragraph: before,
      alt: normalized(
        node.getAttribute("alt") ?? node.getAttribute("title") ?? "",
      ).slice(0, 300),
      caption: captionOf(node),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    });
  }
  return { images, skipped };
}

function ancestors(node: Element, depth: number) {
  const list: Element[] = [];
  let current = node.parentElement;
  while (current && list.length < depth) {
    list.push(current);
    current = current.parentElement;
  }
  return list;
}
