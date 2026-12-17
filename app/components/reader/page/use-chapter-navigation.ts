"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ReadingLocation,
  ReadingView,
} from "../../../../src/domain/reading";
import { api, messageOf } from "../reading-api";

const PREFETCH_AT = 0.7;

export type ChapterChange = (
  chapter: number,
  location?: ReadingLocation,
  keepAudio?: boolean,
) => void;

/**
 * Previous/next chapter navigation for imported and web novels. The next web
 * chapter is fetched quietly once the learner passes 70 % of the current one.
 */
export function useChapterNavigation({
  reading,
  chapter,
  endpoint,
  chapterProgress,
  onChapter,
  onRefresh,
  beforeLeave,
  setNotice,
}: {
  reading: ReadingView;
  chapter: number;
  endpoint: string;
  chapterProgress: number;
  onChapter: ChapterChange;
  onRefresh: () => void;
  beforeLeave: () => void;
  setNotice: (notice: string) => void;
}) {
  const [loadingNext, setLoadingNext] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const prefetched = useRef(false);
  const hasNextInIndex = chapter + 1 < reading.chapters.length;
  const hasRemoteNext = Boolean(reading.chapter?.nextUrl);
  const canDiscoverToc = Boolean(
    (reading.chapter?.tocUrl || reading.metadata?.series?.tocUrl) &&
    reading.chapters.length <= 1,
  );

  useEffect(() => {
    if (prefetched.current || chapterProgress < PREFETCH_AT) return;
    const next = reading.chapters[chapter + 1];
    const unloaded = next?.loaded === false && Boolean(next.url);
    const remote = !hasNextInIndex && hasRemoteNext;
    if (!unloaded && !remote) return;
    prefetched.current = true;
    void fetch(`${endpoint}/chapters`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        unloaded
          ? { action: "load", chapterIndex: chapter + 1 }
          : { action: "next", fromChapter: chapter },
      ),
    }).catch(() => {});
  }, [
    chapter,
    chapterProgress,
    endpoint,
    hasNextInIndex,
    hasRemoteNext,
    reading.chapters,
  ]);

  async function goNext(keepAudio = false) {
    if (loadingNext) return;
    beforeLeave();
    if (hasNextInIndex) return onChapter(chapter + 1, undefined, keepAudio);
    if (!hasRemoteNext) return;
    setLoadingNext(true);
    setNotice("");
    try {
      const result = await api<{ chapterIndex: number }>(
        `${endpoint}/chapters`,
        { action: "next", fromChapter: chapter },
      );
      onChapter(result.chapterIndex, undefined, keepAudio);
    } catch (failure) {
      setNotice(messageOf(failure));
    } finally {
      setLoadingNext(false);
    }
  }

  function goTo(index: number) {
    if (index === chapter) return;
    beforeLeave();
    onChapter(index);
  }

  async function discoverToc() {
    if (discovering) return;
    setDiscovering(true);
    setNotice("");
    try {
      const result = await api<{ added: number }>(`${endpoint}/chapters`, {
        action: "discover-toc",
      });
      setNotice(
        result.added > 0
          ? `Se añadieron ${result.added} capítulos al índice.`
          : "El índice de capítulos ya está actualizado.",
      );
      onRefresh();
    } catch (failure) {
      setNotice(messageOf(failure));
    } finally {
      setDiscovering(false);
    }
  }

  return {
    hasNext: hasNextInIndex || hasRemoteNext,
    nextNeedsDownload:
      hasNextInIndex && reading.chapters[chapter + 1]?.loaded === false,
    canDiscoverToc,
    loadingNext,
    discovering,
    goNext,
    goTo,
    discoverToc,
  };
}

export type ChapterNavigation = ReturnType<typeof useChapterNavigation>;
