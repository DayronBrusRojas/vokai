/** Meaning of a selected fragment inside the sentence it was read in. */
export type SelectionMeaning = {
  /** Exact selected English text. */
  text: string;
  /** Spanish rendering of the selection (or of the whole passage). */
  translation: string;
  /** English sentence(s) around a partial selection. */
  sentence?: string;
  sentenceTranslation?: string;
  /** UTF-16 range inside `sentenceTranslation` that renders the selection. */
  highlight?: [number, number];
  engine: "agent" | "local";
};

export type SelectionContext = {
  sentence: string;
  /** Selection offsets relative to `sentence`. */
  start: number;
  end: number;
  /** The selection already covers its sentence(s): translate it directly. */
  whole: boolean;
};

const MEANINGFUL = /[\p{L}\p{N}]/gu;
const meaningful = (text: string) => text.match(MEANINGFUL)?.length ?? 0;

/**
 * Finds the sentence(s) of `paragraph` that contain `[start, end)`. A
 * selection that covers nearly all of their letters counts as whole.
 */
export function selectionContext(
  paragraph: string,
  start: number,
  end: number,
): SelectionContext | undefined {
  if (start < 0 || end > paragraph.length || start >= end) return undefined;
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  let from = -1;
  let to = -1;
  for (const { index, segment } of segmenter.segment(paragraph)) {
    const stop = index + segment.length;
    if (stop <= start || index >= end) continue;
    if (from < 0) from = index;
    to = stop;
  }
  if (from < 0) return undefined;
  const raw = paragraph.slice(from, to);
  const lead = raw.length - raw.trimStart().length;
  const sentence = raw.trim();
  const selected = paragraph.slice(start, end);
  return {
    sentence,
    start: start - from - lead,
    end: end - from - lead,
    whole: meaningful(selected) >= meaningful(sentence) * 0.9,
  };
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/**
 * Locates `fragment` inside `translation` ignoring case and accents. Returns
 * the range in the original string so the reader can underline it.
 */
export function locateFragment(
  translation: string,
  fragment: string,
): [number, number] | undefined {
  const needle = fold(fragment.trim().replace(/[.,;:!?¡¿«»"“”]+$/u, ""));
  if (needle.length < 2) return undefined;
  // Folding only removes combining marks, so map folded offsets back.
  const map: number[] = [];
  let folded = "";
  for (let i = 0; i < translation.length; i++) {
    const piece = fold(translation[i]);
    for (let k = 0; k < piece.length; k++) map.push(i);
    folded += piece;
  }
  const at = folded.indexOf(needle);
  if (at < 0) return undefined;
  return [map[at], map[at + needle.length - 1] + 1];
}
