import { translateEnglishToSpanish } from "../../../providers/local-translator.ts";
import { getReadingChaptersMeta } from "../../../storage/readings/chapters.ts";
import { cachedTranslation } from "../../../workflow/contextual-lookup.ts";
import type { SelectionMeaning } from "../policy.ts";
import { explainSelection, type SelectionEngine } from "./explain-selection.ts";

export type PassageRequest = {
  chapter: number;
  paragraph: number;
  start: number;
  endParagraph: number;
  end: number;
  engine?: SelectionEngine;
};

type Outcome =
  | { ok: true; value: SelectionMeaning }
  | { ok: false; error: string; status: number };

const TOO_LONG = "Selecciona un fragmento más corto para traducirlo.";

/** Translates a reader selection; fragments of one sentence keep context. */
export async function translatePassage(
  owner: string,
  reading: string,
  request: PassageRequest,
  signal: AbortSignal,
): Promise<Outcome> {
  const { chapter, paragraph, start, endParagraph, end } = request;
  if (endParagraph < paragraph || endParagraph - paragraph > 6)
    return { ok: false, error: TOO_LONG, status: 400 };
  const meta = await getReadingChaptersMeta(owner, reading);
  const paragraphs = meta?.chapters[chapter]?.paragraphs;
  if (!paragraphs?.[endParagraph])
    return { ok: false, error: "Fragmento no encontrado.", status: 404 };
  const failed = {
    ok: false as const,
    error: "No se pudo traducir este fragmento. Puedes reintentar.",
    status: 503,
  };

  if (paragraph === endParagraph) {
    const value = await explainSelection({
      owner,
      reading,
      paragraph: paragraphs[paragraph],
      start,
      end: Math.min(end, paragraphs[paragraph].length),
      engine: request.engine ?? "auto",
      signal,
    });
    return value?.translation ? { ok: true, value } : failed;
  }

  const text = paragraphs
    .slice(paragraph, endParagraph + 1)
    .map((item, index, all) =>
      item.slice(
        index === 0 ? start : 0,
        index === all.length - 1 ? end : undefined,
      ),
    )
    .join("\n")
    .trim();
  if (!text)
    return {
      ok: false,
      error: "Selecciona un fragmento de la lectura.",
      status: 400,
    };
  if (text.length > 1500) return { ok: false, error: TOO_LONG, status: 400 };
  const translation = await cachedTranslation(
    translateEnglishToSpanish,
    text,
    signal,
  );
  return translation
    ? { ok: true, value: { text, translation, engine: "local" } }
    : failed;
}
