"use client";

import { useCallback, useEffect, useState } from "react";
import type { DeckDetail, DeckSummary } from "../../../src/domain/decks";
import { isTerminalStage } from "./create/analysis-progress";
import { errorMessage, request } from "./request";

/** Views that show the deck library and therefore refresh it on entry. */
const LIBRARY_VIEWS = new Set([
  "home",
  "library",
  "explore",
  "stats",
  "create",
  "manual",
  "settings",
  "readings",
]);
const DECK_VIEWS = new Set(["deck", "explore", "study"]);

/**
 * Deck library and the open deck, kept fresh while generation runs.
 * Polling slows down in background tabs and stops once a deck settles.
 */
export function useDeckData(view: string) {
  const [library, setLibrary] = useState<DeckSummary[]>([]);
  const [deck, setDeck] = useState<DeckDetail>();
  const [deckId, setDeckId] = useState("");
  const [pollVersion, setPollVersion] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refreshLibrary = useCallback(async () => {
    try {
      setLibrary(await request("/api/decks"));
      setError("");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshDeck = useCallback(async (id: string) => {
    const result = await request<DeckDetail>(`/api/decks/${id}`);
    setDeck(result);
    return result;
  }, []);

  useEffect(() => {
    if (!LIBRARY_VIEWS.has(view)) return;
    const timer = setTimeout(() => void refreshLibrary(), 0);
    return () => clearTimeout(timer);
  }, [view, refreshLibrary]);

  const hasActiveDeck = library.some((item) => !isTerminalStage(item.stage));

  useEffect(() => {
    if ((view !== "library" && view !== "home") || !hasActiveDeck) return;
    const timer = setInterval(() => void refreshLibrary(), 2500);
    return () => clearInterval(timer);
  }, [view, hasActiveDeck, refreshLibrary]);

  useEffect(() => {
    if (!DECK_VIEWS.has(view) || !deckId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const result = await request<DeckDetail>(`/api/decks/${deckId}`);
        if (!active) return;
        setDeck(result);
        setError("");
        if (!isTerminalStage(result.stage)) {
          timer = setTimeout(tick, document.hidden ? 6000 : 2800);
        }
      } catch (failure) {
        if (!active) return;
        setError(errorMessage(failure));
        timer = setTimeout(tick, 3000);
      }
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [view, deckId, pollVersion]);

  return {
    library,
    deck,
    setDeck,
    deckId,
    setDeckId,
    error,
    setError,
    loading,
    refreshLibrary,
    refreshDeck,
    restartPolling: () => setPollVersion((version) => version + 1),
  };
}
