"use client";

import { useEffect, useState } from "react";
import type { ReadingView } from "../../../../src/domain/reading";
import { api, messageOf } from "../reading-api";

const IMPORT_POLL_MS = 900;

/**
 * Loads a reading at a chapter. Pending web chapters are downloaded first,
 * and an import still in progress is polled until it finishes.
 */
export function useReadingView(id: string, chapter: number | undefined) {
  const [view, setView] = useState<ReadingView>();
  const [error, setError] = useState("");
  const [chapterBusy, setChapterBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const base = `/api/readings/${id}`;

    async function loadPendingChapter(index: number) {
      setChapterBusy(true);
      try {
        await api(`${base}/chapters`, { action: "load", chapterIndex: index });
        if (!active) return;
        const refreshed = await api<ReadingView>(`${base}?chapter=${index}`);
        if (active) setView(refreshed);
      } catch (failure) {
        if (active) setError(messageOf(failure));
      } finally {
        if (active) setChapterBusy(false);
      }
    }

    async function read() {
      try {
        const detail = await api<ReadingView>(
          chapter === undefined ? base : `${base}?chapter=${chapter}`,
        );
        if (!active) return;
        const index = chapter ?? detail.position.chapter;
        const meta = detail.chapters[index];
        const empty = !detail.chapter || !detail.chapter.paragraphs.length;
        if (meta?.loaded === false && meta.url && empty) {
          return loadPendingChapter(index);
        }
        setView(detail);
        if (detail.stage && detail.stage !== "done" && !detail.error) {
          timer = setTimeout(() => void read(), IMPORT_POLL_MS);
        }
      } catch (failure) {
        if (active) setError(messageOf(failure));
      }
    }

    void read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, chapter, reloadTick]);

  return {
    view,
    setView,
    error,
    setError,
    chapterBusy,
    reload: () => setReloadTick((tick) => tick + 1),
  };
}
