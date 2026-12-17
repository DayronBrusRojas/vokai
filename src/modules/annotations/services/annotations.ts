import type { Annotation } from "../policy.ts";
import {
  listAnnotations,
  readingParagraphs,
  upsertAnnotation,
  deleteAnnotation,
} from "../data-access/annotations.ts";

export function annotationFitsChapter(
  annotation: Annotation,
  paragraphs: string[],
) {
  if (
    annotation.endParagraph >= paragraphs.length ||
    annotation.endParagraph - annotation.startParagraph >= 100
  )
    return false;
  const start = paragraphs[annotation.startParagraph];
  const end = paragraphs[annotation.endParagraph];
  const { startOffset: i, endOffset: j } = annotation;
  // Exclude empty boundary paragraphs and never split a UTF-16 surrogate pair.
  return (
    i < start.length &&
    j > 0 &&
    j <= end.length &&
    !/[\uDC00-\uDFFF]/.test(start[i]) &&
    !/[\uDC00-\uDFFF]/.test(end[j] ?? "") &&
    (annotation.startParagraph !== annotation.endParagraph || i < j)
  );
}

export async function getChapterAnnotations(
  owner: string,
  readingId: string,
  chapter: number,
) {
  const paragraphs = await readingParagraphs(owner, readingId, chapter);
  if (!paragraphs) return undefined;
  return listAnnotations(owner, readingId, chapter);
}

export async function saveAnnotation(
  owner: string,
  readingId: string,
  annotation: Annotation,
) {
  const paragraphs = await readingParagraphs(
    owner,
    readingId,
    annotation.chapter,
  );
  if (!paragraphs || !annotationFitsChapter(annotation, paragraphs))
    return undefined;
  return upsertAnnotation(owner, readingId, annotation);
}

export const removeAnnotation = deleteAnnotation;
