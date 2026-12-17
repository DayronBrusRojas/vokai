import type { DeckDetail, StudyCard } from "../../../../src/domain/decks";
import { isTerminalStage } from "../create/analysis-progress";

type MediaWork = NonNullable<DeckDetail["progress"]["mediaWork"]>;

/** Counters shown while a deck is being prepared, derived from its progress. */
export function generationSummary(deck: DeckDetail) {
  const { progress } = deck;
  const metrics = progress.metrics;
  const cardsDone =
    progress.cardsCompleted ?? metrics?.cardsCompleted ?? deck.cards.length;
  const selected = metrics?.candidatesSelected;
  const requested = deck.cardsRequested ?? progress.total;
  const active = !isTerminalStage(deck.stage);
  const elapsedSeconds =
    (metrics?.linguisticCompletedMs ?? metrics?.totalMs ?? 0) / 1000;
  const checked = (medium: "image" | "audio") =>
    deck.cards.filter((card) => card.mediaCheckpoint?.[medium]).length;
  const pending = (medium: "image" | "audio") =>
    deck.cards.filter((card) => card.mediaCheckpoint?.[medium] === false)
      .length;
  return {
    metrics,
    active,
    cardsDone,
    requested,
    selected,
    audiosDone: progress.audiosGenerated ?? metrics?.audiosGenerated ?? 0,
    imagesDone: progress.imagesFound ?? metrics?.imagesFound ?? 0,
    warnings: progress.warnings ?? metrics?.warnings ?? [],
    cardsPerMinute:
      cardsDone && elapsedSeconds ? (60 * cardsDone) / elapsedSeconds : 0,
    mediaFinished: deck.cards.filter(
      (card) =>
        card.mediaCheckpoint?.image &&
        card.mediaCheckpoint?.audio &&
        card.audioStatus === "ready" &&
        ["attached", "omitted"].includes(card.imageStatus),
    ).length,
    imagePending: pending("image"),
    audioPending: pending("audio"),
    imageWork: active ? progress.mediaWork?.image : undefined,
    audioWork: active ? progress.mediaWork?.audio : undefined,
    stageCounts: [
      ["Vocabulario seleccionado", selected, requested],
      ["Significados y ejemplos", metrics?.meaningsValidated, selected],
      ["Traducciones", metrics?.translationsValidated, selected],
      ["Fonética", metrics?.phoneticsResolved, selected],
      ["Imágenes revisadas", checked("image"), cardsDone],
      ["Tarjetas con audio procesado", checked("audio"), cardsDone],
      ["Tarjetas validadas y publicadas", cardsDone, selected],
    ] as const,
  };
}

export type GenerationSummary = ReturnType<typeof generationSummary>;

/** Short image status for a card in the progressive list. */
export function imageStatusLabel(
  card: StudyCard,
  work: MediaWork["image"] | undefined,
) {
  if (work?.cardId === card.id) {
    return work.action === "generating"
      ? "generando ilustración"
      : "buscando imagen";
  }
  if (card.imageStatus === "attached") {
    return card.image?.source === "generated" ? "ilustración IA" : "con imagen";
  }
  if (card.imageStatus === "omitted") return "sin imagen prevista";
  if (card.mediaCheckpoint?.image === false) return "imagen por procesar";
  if (card.imageStatus === "pending") return "ilustración pendiente";
  return /tiempo|validarse|descargarse/i.test(
    card.imageResolution?.reason ?? "",
  )
    ? "error de imagen"
    : "sin coincidencia visual";
}
