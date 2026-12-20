"use client";

import { useEffect, useState, type RefObject } from "react";
import type {
  ReadingLocation,
  ReadingView,
} from "../../../../src/domain/reading";

const HEADER_OFFSET_PX = 145;
const SAVE_DELAY_MS = 500;
const ACTIVE_WINDOW_MS = 60_000;

function firstVisible(nodes: HTMLElement[]) {
  return nodes.find(
    (node) => node.getBoundingClientRect().bottom > HEADER_OFFSET_PX,
  );
}

/**
 * Restores the reading position (or a cited passage) and saves the visible
 * paragraph while scrolling, with active reading time for statistics.
 */
export function useReadingPosition({
  article,
  reading,
  chapter,
  passage,
  endpoint,
}: {
  article: RefObject<HTMLElement | null>;
  reading: ReadingView;
  chapter: number;
  passage?: ReadingLocation;
  endpoint: string;
}) {
  const { position } = reading;
  const sameChapter = position.chapter === chapter;
  const before = reading.chapters
    .slice(0, chapter)
    .reduce((sum, item) => sum + item.count, 0);
  const total = reading.chapters.reduce((sum, item) => sum + item.count, 0);
  const [progress, setProgress] = useState(position.fraction);
  const [visibleParagraph, setVisibleParagraph] = useState(
    sameChapter ? position.paragraph : 0,
  );

  useEffect(() => {
    const root = article.current;
    if (!root) return;
    const initial =
      passage?.paragraph ?? (sameChapter ? position.paragraph : 0);
    const initialOffset = passage?.start ?? (sameChapter ? position.offset : 0);
    let timer: ReturnType<typeof setTimeout>;
    let version = Math.max(Date.now(), position.version);
    let lastEvent = 0;
    let lastSave = 0;
    let previous = "";

    function save(paragraph: number, offset: number, fraction: number) {
      const key = `${paragraph}:${offset}:${fraction}`;
      if (previous === key) return;
      previous = key;
      const now = Date.now();
      const recent = lastEvent && now - lastEvent < ACTIVE_WINDOW_MS;
      const activeMs =
        lastSave && recent && !document.hidden
          ? Math.min(ACTIVE_WINDOW_MS, now - lastSave)
          : 0;
      lastSave = now;
      version = Math.max(now, version + 1);
      const sentVersion = version;
      const allowRetry = () => {
        if (version === sentVersion) previous = "";
      };
      void fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapter,
          paragraph,
          offset,
          fraction,
          version,
          activeMs,
        }),
        keepalive: true,
      }).then((response) => {
        if (!response.ok) allowRetry();
      }, allowRetry);
    }

    const start = root.querySelector<HTMLElement>(
      `[data-paragraph="${initial}"]`,
    );
    const raf = requestAnimationFrame(() => {
      if (!sameChapter) {
        const fraction = (before + initial) / Math.max(1, total);
        setProgress(fraction);
        save(initial, initialOffset, fraction);
      }
      if (!initial && !initialOffset && !passage) return;
      const tokens = [
        ...(start?.querySelectorAll<HTMLElement>("button[data-start]") ?? []),
      ];
      const token = initialOffset
        ? tokens.findLast((node) => Number(node.dataset.start) <= initialOffset)
        : undefined;
      (token ?? start)?.scrollIntoView({ block: passage ? "center" : "start" });
      if (passage) {
        (token ?? start?.querySelector("button"))?.focus({
          preventScroll: true,
        });
      }
    });

    function persist(flush = false) {
      if (!root || (!lastEvent && !flush)) return;
      const paragraphs = [
        ...root.querySelectorAll<HTMLElement>("[data-paragraph]"),
      ];
      const reachedEnd =
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 12;
      const paragraph =
        (reachedEnd ? paragraphs.at(-1) : firstVisible(paragraphs)) ??
        paragraphs.at(-1);
      if (!paragraph) return;
      const number = Number(paragraph.dataset.paragraph);
      const word = firstVisible([
        ...paragraph.querySelectorAll<HTMLElement>("button[data-start]"),
      ]);
      const offset = Number(word?.dataset.start ?? 0);
      const within = reachedEnd
        ? 1
        : offset / Math.max(1, paragraph.textContent?.length ?? 1);
      const fraction = Math.min(
        1,
        (before + number + within) / Math.max(1, total),
      );
      if (!flush) {
        setProgress(fraction);
        setVisibleParagraph((current) =>
          Math.abs(current - number) >= 5 ? number : current,
        );
      }
      save(number, offset, fraction);
    }

    const onScroll = () => {
      lastEvent = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => persist(), SAVE_DELAY_MS);
    };
    const onHide = () => {
      if (lastEvent) persist(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [
    article,
    before,
    chapter,
    endpoint,
    passage,
    position.offset,
    position.paragraph,
    position.version,
    sameChapter,
    total,
  ]);

  /** Share of the open chapter already read (0–1). */
  const chapterProgress = Math.max(
    0,
    Math.min(
      1,
      (progress * total - before) /
        Math.max(1, reading.chapter?.paragraphs.length ?? 0),
    ),
  );
  return { progress, visibleParagraph, before, total, chapterProgress };
}
