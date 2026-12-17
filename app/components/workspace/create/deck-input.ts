import type { VoiceId } from "../../../../src/domain/decks";

function titleFromUrl(source: string) {
  const url = new URL(source);
  return (
    url.pathname
      .split("/")
      .filter(Boolean)
      .at(-1)
      ?.replaceAll("-", " ")
      .slice(0, 100) || url.hostname
  );
}

/** Request body for a generated deck, built from the create form fields. */
export function generatedDeckInput(
  fields: FormData,
  targetTitle: string | undefined,
  defaultVoice: VoiceId,
) {
  const kind = fields.get("sourceKind");
  const targetDeckId = String(fields.get("targetDeckId") || "");
  const sourceValue = fields.get("source");
  const source =
    kind === "url"
      ? { kind: "url", url: sourceValue }
      : { kind: "text", text: sourceValue };
  const title = targetDeckId
    ? targetTitle
    : String(fields.get("title") || "") ||
      (kind === "file"
        ? ""
        : kind === "url"
          ? titleFromUrl(String(sourceValue))
          : "Mi lectura en inglés");
  return {
    title,
    ...(targetDeckId ? { targetDeckId } : {}),
    source,
    ...(kind === "url"
      ? fields.get("analysisId")
        ? {
            analysisId: fields.get("analysisId"),
            selectedCandidates: fields.getAll("selectedCandidates"),
          }
        : { automaticSource: true }
      : {}),
    level: fields.get("level"),
    maxCards: Number(fields.get("count")),
    voice: (fields.get("voice") || defaultVoice) as VoiceId,
    speed: Number(fields.get("speed") || 1),
  };
}

/** Card payload for the manual card form. */
export function manualCardInput(fields: FormData) {
  return {
    id: crypto.randomUUID(),
    lemma: fields.get("lemma"),
    originalForm: fields.get("originalForm"),
    partOfSpeech: fields.get("partOfSpeech"),
    gloss: fields.get("gloss"),
    translation: fields.get("translation"),
    evidence: {
      text: fields.get("source"),
      translation: fields.get("sourceTranslation"),
    },
    example: {
      text: fields.get("example"),
      translation: fields.get("exampleTranslation"),
    },
  };
}
