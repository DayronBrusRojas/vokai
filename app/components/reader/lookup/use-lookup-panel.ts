"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

/** Places the card above the word when there is little room below it. */
export function panelPlacement(rect: DOMRect) {
  const spaceAbove = rect.top - 24;
  const spaceBelow = window.innerHeight - rect.bottom - 76;
  return {
    above: spaceBelow < 360 && spaceAbove > spaceBelow,
    bottomOffset: Math.max(12, window.innerHeight - rect.top + 12),
  };
}
