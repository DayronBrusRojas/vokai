"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { usePreferences } from "../../../../src/modules/preferences";
import { api, type ReadingApiError } from "../reading-api";

const MAX_RUNS = 2;
const RATE_LIMIT_PAUSE_MS = 300_000;

type TranslationState = {
  prepared: number;
  total: number;
  added: number;
  pending: boolean;
};

/**
 * Prepares Spanish translations around the visible paragraph in the
 * background. It yields to foreground lookups, stops in hidden tabs and
 * backs off for five minutes after a rate limit.
 */
export function useTranslationPrefetch({
  enabled,
  endpoint,
  chapter,
  paragraph,
  foreground,
}: {
  enabled: boolean;
  endpoint: string;
  chapter: number;
  paragraph: number;
  foreground: RefObject<boolean>;
}) {
  const [translated, setTranslated] = useState<{
    prepared: number;
    total: number;
  }>();
  const cooldown = useRef(0);
  const {
    effective: { engine },
  } = usePreferences();

  useEffect(() => {
    if (!enabled || engine === "local") return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let runs = 0;
    function schedule(delay: number) {
      clearTimeout(timer);
      if (!document.hidden && runs < MAX_RUNS) {
        timer = setTimeout(() => void prepare(), delay);
      }
    }
    async function prepare() {
      if (document.hidden || Date.now() < cooldown.current) return;
      if (foreground.current) return schedule(600);
      const request = new AbortController();
      controller = request;
      runs++;
      try {
        const state = await api<TranslationState>(
          `${endpoint}/translation`,
          { chapter, paragraph },
          "POST",
          request.signal,
        );
        if (request.signal.aborted) return;
        setTranslated(state);
        if (state.added || state.pending) schedule(state.pending ? 2500 : 900);
      } catch (failure) {
        if ((failure as ReadingApiError).status === 429) {
          cooldown.current = Date.now() + RATE_LIMIT_PAUSE_MS;
        }
        // Background translation resumes from the next reading position.
      }
    }
    function visibility() {
      controller?.abort();
      schedule(700);
    }
    schedule(750);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller?.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [chapter, endpoint, enabled, engine, foreground, paragraph]);

  return translated;
}
