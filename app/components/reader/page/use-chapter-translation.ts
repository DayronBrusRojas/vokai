"use client";

import { useEffect, useRef, useState } from "react";
import type { ChapterTranslationSlice } from "../../../../src/modules/chapter-translation/policy";
import { usePreferences } from "../../../../src/modules/preferences";
import { useStoredState } from "../../ui/use-stored-state";
import { api, messageOf, wait } from "../reading-api";

type Progress = {
  chapter: number;
  translations: Record<number, string>;
  /** First missing paragraph: null once the chapter is complete. */
  next?: number | null;
  error?: string;
  /** Paragraphs shown in the other language than the chapter mode. */
  flipped: number[];
  pending: number[];
};

const RETRY_MS = 2_500;
/** Busy answers in a row before the reader stops and offers a retry. */
const MAX_RETRIES = 12;
const parseFlag = (raw: string | null) => raw === "true";
const without = (list: number[], item: number) =>
  list.filter((value) => value !== item);

/**
 * Spanish in place of the English text, translated by the connected agent
 * with the literary guide and saved on the server. The bar button switches
 * the whole chapter (and the next ones while it stays on); a double tap at
 * the end of a paragraph switches only that paragraph.
 */
export function useChapterTranslation({
  endpoint,
  chapter,
  first,
  paragraphCount,
  visibleParagraph,
}: {
  endpoint: string;
  chapter: number;
  first: number;
  paragraphCount: number;
  visibleParagraph: number;
}) {
  const { owner } = usePreferences();
  const [active, setActive] = useStoredState(
    `vokai-reader-chapter-translation:${owner}`,
    false,
    parseFlag,
  );
  const [stored, setProgress] = useState<Progress>();
  const [attempt, setAttempt] = useState(0);
  const visible = useRef(visibleParagraph);
  useEffect(() => {
    visible.current = visibleParagraph;
  }, [visibleParagraph]);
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

  async function request(
    body: { from: number; translate: boolean; limit?: number },
    signal?: AbortSignal,
  ) {
    const slice = await api<ChapterTranslationSlice>(
      `${endpoint}/translation/chapter`,
      { chapter, ...body },
      "POST",
      signal,
    );
    update((value) => ({
      translations: { ...value.translations, ...slice.translations },
      ...(body.limit ? {} : { next: slice.next }),
    }));
    return slice;
  }

  useEffect(() => {
    if (!active || done) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function run() {
      try {
        // Saved paragraphs appear at once; then translate from the reader.
        let slice = await request({ from: first, translate: false }, signal);
        let retries = 0;
        while (!signal.aborted && slice.next !== null) {
          const from = Math.max(first, visible.current);
          slice = await request({ from, translate: true }, signal);
          retries = slice.retry ? retries + 1 : 0;
          if (retries > MAX_RETRIES)
            throw new Error(
              "El agente no responde. Toca el botón para reintentar.",
            );
          if (slice.retry) await wait(RETRY_MS);
        }
      } catch (failure) {
        if (!signal.aborted) update(() => ({ error: messageOf(failure) }));
      }
    }
    void run();
    return () => controller.abort();
    // request and update only close over chapter and endpoint.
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
    if (active !== flipped || current.translations[paragraph]) return;
    update((value) => ({ pending: [...value.pending, paragraph] }));
    try {
      for (let tries = 0; tries < 4; tries++) {
        const slice = await request({
          from: paragraph,
          translate: true,
          limit: 1,
        });
        if (slice.translations[paragraph] || !slice.retry) break;
        await wait(RETRY_MS);
      }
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
      ? current.error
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
