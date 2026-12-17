"use client";

import { useEffect, useState } from "react";
import type { ChapterTranslationSlice } from "../../../../src/modules/chapter-translation/policy";
import { useStoredState } from "../../ui/use-stored-state";
import { api, messageOf } from "../reading-api";

type Progress = {
  chapter: number;
  translations: Record<number, string>;
  /** Whole-chapter cursor: null once every paragraph is translated. */
  next?: number | null;
  error?: string;
  /** Paragraphs shown in the other language than the chapter mode. */
  flipped: number[];
  pending: number[];
};

const parseFlag = (raw: string | null) => raw === "true";
const without = (list: number[], item: number) =>
  list.filter((value) => value !== item);

/**
 * Spanish in place of the English text. The bar button switches the whole
 * chapter (and the next ones while it stays on); a double tap at the end of
 * a paragraph switches only that paragraph. Uses the local model only.
 */
export function useChapterTranslation({
  endpoint,
  chapter,
  first,
  paragraphCount,
}: {
  endpoint: string;
  chapter: number;
  first: number;
  paragraphCount: number;
}) {
  const [active, setActive] = useStoredState(
    "vokai-reader-chapter-translation",
    false,
    parseFlag,
  );
  const [stored, setProgress] = useState<Progress>();
  const [attempt, setAttempt] = useState(0);
  const blank: Progress = {
    chapter,
    translations: {},
    flipped: [],
    pending: [],
  };
  const current = stored?.chapter === chapter ? stored : blank;
  const done = current.next === null;

  /** Applies a change to this chapter's state, starting fresh on a new one. */
  function update(change: (value: Progress) => Partial<Progress>) {
    setProgress((value) => {
      const base = value?.chapter === chapter ? value : blank;
      return { ...base, ...change(base) };
    });
  }

  async function fetchSlice(
    from: number,
    signal?: AbortSignal,
    limit?: number,
  ) {
    const slice = await api<ChapterTranslationSlice>(
      `${endpoint}/translation/chapter`,
      { chapter, from, ...(limit ? { limit } : {}) },
      "POST",
      signal,
    );
    update((value) => ({
      translations: { ...value.translations, ...slice.translations },
    }));
    return slice;
  }

  useEffect(() => {
    if (!active || done) return;
    const controller = new AbortController();
    let from = first;
    async function run() {
      while (!controller.signal.aborted) {
        try {
          const slice = await fetchSlice(from, controller.signal);
          if (controller.signal.aborted) return;
          update(() => ({ next: slice.next, error: undefined }));
          if (slice.next === null) return;
          from = slice.next;
        } catch (failure) {
          if (!controller.signal.aborted)
            update(() => ({ error: messageOf(failure) }));
          return;
        }
      }
    }
    void run();
    return () => controller.abort();
    // fetchSlice and update only close over chapter and endpoint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, attempt, chapter, done, endpoint, first]);

  /** Double tap at the end of a paragraph: switch only that paragraph. */
  async function toggleParagraph(paragraph: number) {
    const flipped = current.flipped.includes(paragraph);
    update((value) => ({
      flipped: flipped
        ? without(value.flipped, paragraph)
        : [...value.flipped, paragraph],
    }));
    const wantsSpanish = active === flipped;
    if (!wantsSpanish || current.translations[paragraph]) return;
    update((value) => ({ pending: [...value.pending, paragraph] }));
    try {
      await fetchSlice(paragraph, undefined, 1);
    } catch (failure) {
      update((value) => ({
        flipped: without(value.flipped, paragraph),
        error: messageOf(failure),
      }));
    } finally {
      update((value) => ({ pending: without(value.pending, paragraph) }));
    }
  }

  const ready = Object.keys(current.translations).length;
  const total = Math.max(1, paragraphCount - first);
  return {
    active,
    busy: active && !done && !current.error,
    /** Spanish text to show instead of the English paragraph, if any. */
    spanish: (paragraph: number) =>
      active !== current.flipped.includes(paragraph)
        ? current.translations[paragraph]
        : undefined,
    pending: (paragraph: number) => current.pending.includes(paragraph),
    toggleParagraph: (paragraph: number) => void toggleParagraph(paragraph),
    /** Short status for the reader bar while the chapter is translated. */
    status: current.error
      ? "Traducción en pausa · toca el botón para reintentar"
      : active && !done
        ? `Traduciendo capítulo · ${Math.min(ready, total)}/${total}`
        : undefined,
    toggle: () => {
      if (current.error) {
        update(() => ({ error: undefined }));
        if (active) return setAttempt((value) => value + 1);
      }
      update(() => ({ flipped: [] }));
      setActive(!active);
    },
  };
}

export type ChapterTranslation = ReturnType<typeof useChapterTranslation>;
