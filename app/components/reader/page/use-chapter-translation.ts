"use client";

import { useEffect, useState } from "react";
import type { ChapterTranslationSlice } from "../../../../src/modules/chapter-translation/policy";
import { useStoredState } from "../../ui/use-stored-state";
import { api, messageOf } from "../reading-api";

type Progress = {
  chapter: number;
  translations: Record<number, string>;
  next: number | null;
  error?: string;
};

const parseFlag = (raw: string | null) => raw === "true";

/**
 * Spanish translation of the whole chapter under every paragraph. The
 * choice persists, so the next chapter is translated as soon as it opens.
 * It uses the local model only: no agent tokens are spent.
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
  const [progress, setProgress] = useState<Progress>();
  const [attempt, setAttempt] = useState(0);
  const current = progress?.chapter === chapter ? progress : undefined;
  const done = current?.next === null;

  useEffect(() => {
    if (!active || done) return;
    const controller = new AbortController();
    let from = first;
    async function run() {
      while (!controller.signal.aborted) {
        try {
          const slice = await api<ChapterTranslationSlice>(
            `${endpoint}/translation/chapter`,
            { chapter, from },
            "POST",
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setProgress((value) => ({
            chapter,
            translations: {
              ...(value?.chapter === chapter ? value.translations : {}),
              ...slice.translations,
            },
            next: slice.next,
          }));
          if (slice.next === null) return;
          from = slice.next;
        } catch (failure) {
          if (controller.signal.aborted) return;
          setProgress((value) => ({
            chapter,
            translations: value?.chapter === chapter ? value.translations : {},
            next: from,
            error: messageOf(failure),
          }));
          return;
        }
      }
    }
    void run();
    return () => controller.abort();
  }, [active, attempt, chapter, done, endpoint, first]);

  const ready = current ? Object.keys(current.translations).length : 0;
  const total = Math.max(1, paragraphCount - first);
  return {
    active,
    translations: active ? current?.translations : undefined,
    busy: active && !done && !current?.error,
    error: active ? current?.error : undefined,
    /** Short status for the reader bar while the chapter is translated. */
    status:
      active && !done
        ? current?.error
          ? "Traducción en pausa · toca para reintentar"
          : `Traduciendo capítulo · ${Math.min(ready, total)}/${total}`
        : undefined,
    toggle: () => {
      if (active && current?.error) {
        setProgress({ ...current, error: undefined });
        setAttempt((value) => value + 1);
        return;
      }
      setActive(!active);
    },
  };
}
