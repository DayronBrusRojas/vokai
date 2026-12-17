import type { DeckDetail, StudyCard } from "../../../../src/domain/decks";
import type { CardEditorDraft } from "./draft";

export interface CardEditorRequest {
  deckId: string;
  card: StudyCard;
  onUpdated: () => Promise<DeckDetail>;
  draft: CardEditorDraft;
  setBusyAction: (value: string) => void;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
}

export async function apiJson<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "No se pudo completar la operación.");
  }
  return data;
}
