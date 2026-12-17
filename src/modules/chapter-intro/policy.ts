const CREDIT =
  /^(?:author|translator(?:\s*\/\s*editor)?|editor|illustrator|artist|genre|tags?|published|updated|posted|source|read online|words?|rating|views?|discord|patreon|website|translated by|edited by)\s*[:：|]\s*\S/iu;
const STUDIO = /^[\p{L}\d.'& -]{1,48}\s+(?:translations?|scans)$/iu;
const NAVIGATION =
  /^(?:\[?\s*(?:previous|next|prev|contents|index|home|bookmark|report|share)\s*\]?\s*[|·•>‹›←→]*\s*){2,4}$/iu;
const ORNAMENT = /^[\s\p{P}\p{S}]+$/u;
const URL = /^(?:https?:\/\/|www\.)\S+$/iu;
const CHAPTER =
  /^chapter\s+(?:\d+(?:\.\d+)?|[ivxlcdm]+)\b(?:\s*[:–—-]\s*[^\n]{1,140})?$/iu;

export function isChapterIntroNoise(value: string) {
  const text = value.trim();
  return (
    !text ||
    ORNAMENT.test(text) ||
    URL.test(text) ||
    CREDIT.test(text) ||
    NAVIGATION.test(text)
  );
}

/** Ignore a leading publisher block in the view only. Narrative dividers keep their offsets. */
export function chapterIntroCount(paragraphs: readonly string[]) {
  let count = 0;
  let credits = false;
  for (const line of paragraphs) {
    const text = line.trim();
    if (CREDIT.test(text) || URL.test(text)) credits = true;
    const studio =
      STUDIO.test(text) && CREDIT.test(paragraphs[count + 1]?.trim() ?? "");
    if (studio) credits = true;
    const repeatedTitle =
      credits &&
      (/^◈[^◈]{1,140}◈$/u.test(text) ||
        (CHAPTER.test(text) && ORNAMENT.test(paragraphs[count + 1] ?? "")));
    if (!studio && !repeatedTitle && !isChapterIntroNoise(text)) break;
    count++;
  }
  return count;
}

export function chapterHeading(title: string, chapter: number) {
  return isChapterIntroNoise(title) ? `Capítulo ${chapter + 1}` : title;
}

export function chapterSubtitle(
  paragraphs: readonly string[],
  title: string,
  subtitle?: string,
) {
  if (subtitle && !isChapterIntroNoise(subtitle)) return subtitle;
  const heading = paragraphs
    .slice(0, chapterIntroCount(paragraphs))
    .find((p) => CHAPTER.test(p.trim()))
    ?.trim();
  if (!heading || heading.toLowerCase() === title.trim().toLowerCase()) return;
  return heading.split(/\s*[:–—-]\s*/u, 2)[1];
}
