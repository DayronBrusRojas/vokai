"use client";

import {
  useLayoutEffect,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReadingTerm } from "../../../../src/domain/reading";
import { locationKey } from "../reading-api";
import type { ReaderPanelState } from "./reader-lookup-panel";

/**
 * Floating lookup card state. `version` invalidates in-flight requests when
 * the learner moves on; the card closes on Escape or a click outside it.
 */
export function useLookupPanel() {
  const [panel, setPanel] = useState<ReaderPanelState>();
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);
  const version = useRef(0);
  const request = useRef<AbortController>(null);
  const foreground = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef(new Map<string, ReadingTerm>());

  const close = useCallback(() => {
    version.current++;
    request.current?.abort();
    audio.current?.pause();
    foreground.current = false;
    setPanel(undefined);
    if (
      heading.current
        ?.closest("[role=dialog]")
        ?.contains(document.activeElement)
    ) {
      trigger.current?.focus({ preventScroll: true });
    }
  }, []);

  const where = panel ? locationKey(panel.where) : "";

  const rect = panel?.rect;
  useLayoutEffect(() => {
    const el = card.current;
    if (!rect || !el) return;
    const position = () => {
      const gap = 12,
        height = el.offsetHeight;
      const moreSpaceAbove = rect.top > window.innerHeight - rect.bottom;
      el.dataset.placement = moreSpaceAbove ? "above" : "below";
      const below = rect.bottom + gap;
      const above = rect.top - gap - height;
      const limit = window.innerHeight - height - gap;
      const top =
        below <= limit - 60
          ? below
          : above >= gap
            ? above
            : moreSpaceAbove
              ? above
              : below;
      el.style.setProperty(
        "--lookup-top",
        Math.max(gap, Math.min(limit, top)) + "px",
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [rect]);

  useEffect(() => {
    if (where && trigger.current?.matches(":focus-visible")) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [where]);

  useEffect(() => {
    if (!where) return;
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !card.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      ) {
        close();
      }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [where, close]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [close]);

  useEffect(
    () => () => {
      request.current?.abort();
      audio.current?.pause();
    },
    [],
  );

  async function playAudio(source: string) {
    if (!audio.current) audio.current = new Audio();
    audio.current.src = source;
    await audio.current.play();
  }

  /** Starts a new request and returns its id and abort signal. */
  function begin() {
    const id = ++version.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    return { id, signal: controller.signal };
  }

  return {
    panel,
    setPanel,
    close,
    begin,
    isCurrent: (id: number) => id === version.current,
    playAudio,
    pauseAudio: () => audio.current?.pause(),
    setTrigger: (element: HTMLButtonElement) => {
      trigger.current = element;
    },
    versionRef: version,
    foregroundRef: foreground,
    audioRef: audio,
    cacheRef: cache,
    triggerRef: trigger,
    headingRef: heading,
    cardRef: card,
  };
}

export type LookupPanel = ReturnType<typeof useLookupPanel>;
