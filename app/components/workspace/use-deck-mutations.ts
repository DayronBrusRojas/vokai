"use client";

import { useRef, type FormEvent } from "react";
import { usePreferences } from "../../../src/modules/preferences";
import { generatedDeckInput, manualCardInput } from "./create/deck-input";
import type { GenerationAction } from "./deck/deck-screen";
import { request } from "./request";
import type { useDeckData } from "./use-deck-data";

type DeckData = ReturnType<typeof useDeckData>;

/** Deck create/update/delete requests issued from the workspace forms. */
export function useDeckMutations({
  data,
  run,
  openDeck,
  onManualCard,
}: {
  data: DeckData;
  run: (task: () => Promise<void>) => Promise<void>;
  openDeck: (id: string) => void;
  onManualCard: (cardId: string) => void;
}) {
  const { flush } = usePreferences();
  const pending = useRef<{ signature: string; id: string }>(undefined);
  const { library, deck, deckId } = data;

  function createDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const target = String(fields.get("targetDeckId") || "");
      await flush();
      const input = generatedDeckInput(
        fields,
        library.find((item) => item.id === target)?.title ?? deck?.title,
      );
      const file = fields.get("file");
      const signature = JSON.stringify({
        input,
        file:
          file instanceof File
            ? [file.name, file.size, file.lastModified]
            : null,
      });
      // The same submission keeps its request id so retries stay idempotent.
      if (pending.current?.signature !== signature) {
        pending.current = { signature, id: crypto.randomUUID() };
      }
      const options = { ...input, requestId: pending.current.id };
      let body: typeof options | FormData = options;
      if (fields.get("sourceKind") === "file" && file instanceof File) {
        body = new FormData();
        body.append("options", JSON.stringify(options));
        body.append("file", file);
      }
      const result = await request<{ id: string }>("/api/decks", "POST", body);
      pending.current = undefined;
      openDeck(result.id);
    });
  }

  function addManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = String(fields.get("deckId"));
    void run(async () => {
      const result = await request<{ card: { id: string } }>(
        `/api/decks/${id}`,
        "PATCH",
        { action: "manual", card: manualCardInput(fields) },
      );
      openDeck(id);
      onManualCard(result.card.id);
    });
  }

  function createEmpty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      await flush();
      const { id } = await request<{ id: string }>("/api/decks", "POST", {
        kind: "empty",
        requestId: crypto.randomUUID(),
        title: fields.get("title"),
      });
      openDeck(id);
    });
  }

  function updateGeneration(action: GenerationAction) {
    void run(async () => {
      await request(`/api/decks/${deckId}`, "PATCH", { action });
      await data.refreshDeck(deckId);
      data.restartPolling();
    });
  }

  async function removeDeck(id: string) {
    await request(`/api/decks/${id}`, "DELETE");
    await data.refreshLibrary();
    if (deckId === id) {
      data.setDeck(undefined);
      data.setDeckId("");
    }
  }

  return { createDeck, addManual, createEmpty, updateGeneration, removeDeck };
}
