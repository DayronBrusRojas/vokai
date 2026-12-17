"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { ReadingTerm, ReadingView } from "../../../../src/domain/reading";
import { api } from "../reading-api";

const PREPARATION_POLL_MS = 4000;

type PreparationStatus = { id: string; prepared: boolean; audio: boolean };

/**
 * Terms of a reading. Each sense is represented by one entry, preferring the
 * occurrence the learner saved, and split into saved and known vocabulary.
 */
export function useReadingTerms(reading: ReadingView) {
  const [terms, setTerms] = useState(reading.terms);
  const bySense = new Map<string, ReadingTerm>();
  for (const term of terms) {
    const key = term.senseKey ?? term.id;
    if (!bySense.has(key) || term.savedOccurrence) bySense.set(key, term);
  }
  const senses = [...bySense.values()];
  return {
    terms,
    setTerms,
    bySense,
    saved: senses.filter(
      (term) => term.status === "saved" || term.status === "learning",
    ),
    known: senses.filter((term) => term.status === "known"),
  };
}

/** Refreshes card preparation status of saved words while the list is open. */
export function usePreparationStatus(
  vocabulary: string,
  enabled: boolean,
  setTerms: Dispatch<SetStateAction<ReadingTerm[]>>,
) {
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      try {
        const statuses = await api<PreparationStatus[]>(
          `${vocabulary}?preparation`,
          undefined,
          "GET",
          controller.signal,
        );
        const byId = new Map(statuses.map((status) => [status.id, status]));
        if (controller.signal.aborted) return;
        setTerms((current) =>
          current.map((term) => {
            const status = byId.get(term.id);
            return status
              ? { ...term, prepared: status.prepared, audio: status.audio }
              : term;
          }),
        );
      } catch {
        // Saved vocabulary remains usable while status refresh is unavailable.
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), PREPARATION_POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [enabled, vocabulary, setTerms]);
}
