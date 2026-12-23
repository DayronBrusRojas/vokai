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

export function sameNormalizedUrl(a?: string, b?: string) {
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

  const seenUrls = new Set<string>();
  const chapters: WebChapterLink[] = [];
  for (const item of bestGroup) {
    const norm = item.url.replace(/\/+$/, "");
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    chapters.push({ title: item.title, url: item.url });
    if (chapters.length >= MAX_SERIES_CHAPTERS) break;
  }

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
