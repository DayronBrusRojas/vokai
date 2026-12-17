"use client";

import type { Dispatch, SetStateAction } from "react";
import type {
  ReaderLookupOutcome,
  ReadingLocation,
  ReadingTerm,
} from "../../../../src/domain/reading";
import {
  api,
  locationKey,
  messageOf,
  startLookupMeasurement,
  wait,
  type ReadingApiError,
} from "../reading-api";
import { readContextEngine } from "./context-engine";
import type { ReaderPanelState } from "./reader-lookup-panel";
import type { SelectionChip } from "../selection/reader-selection";
import type { SelectionMeaning } from "../../../../src/modules/selection-meaning/policy";
import type { LookupPanel } from "./use-lookup-panel";

const LOOKUP_ATTEMPTS = 30;
const LOOKUP_RETRY_MS = 750;

type LookupResponse = (
  ReadingTerm | { pending: true } | { sentenceTranslation: string | null }
) & { agentRequested?: boolean; lookupOutcome?: ReaderLookupOutcome };

function upsert(terms: ReadingTerm[], term: ReadingTerm) {
  return terms.some((item) => item.id === term.id)
    ? terms.map((item) => (item.id === term.id ? { ...item, ...term } : item))
    : [...terms, term];
}

/** Word, expression, passage and sentence requests behind the lookup card. */
export function useWordLookup({
  lookup: panelState,
  vocabulary,
  chapter,
  paragraphs,
  setTerms,
}: {
  lookup: LookupPanel;
  vocabulary: string;
  chapter: number;
  paragraphs: string[];
  setTerms: Dispatch<SetStateAction<ReadingTerm[]>>;
}) {
  const {
    setPanel,
    cacheRef: cache,
    foregroundRef: foreground,
    audioRef: audio,
    isCurrent,
  } = panelState;

  async function lookup(
    where: ReadingLocation,
    form: string,
    rect: DOMRect,
    specific = false,
    selectedRange?: SelectionChip["range"],
  ) {
    const measure = startLookupMeasurement(vocabulary);
    let agentRequested = false;
    let outcome: ReaderLookupOutcome = "unavailable";
    const { id, signal } = panelState.begin();
    audio.current?.pause();
    const key = locationKey(where);
    const base = { selectedRange, where, form, rect };
    const found = specific ? undefined : cache.current.get(key);
    if (found) {
      foreground.current = false;
      setPanel({ ...base, busy: false, term: found });
      measure("cached_meaning", agentRequested);
      return;
    }
    foreground.current = true;
    setPanel({ ...base, busy: true, specific });
    try {
      for (let attempt = 0; attempt < LOOKUP_ATTEMPTS; attempt++) {
        const data = await api<LookupResponse>(
          vocabulary,
          {
            action: "lookup",
            specific,
            ...(specific ? { engine: readContextEngine() } : {}),
            ...where,
          },
          "POST",
          signal,
        );
        agentRequested ||= Boolean(data.agentRequested);
        if (!isCurrent(id)) return;
        if ("id" in data) {
          outcome = data.lookupOutcome ?? "cached_meaning";
          cache.current.set(key, data);
          setTerms((current) => upsert(current, data));
          setPanel({ ...base, busy: false, term: data });
          return;
        }
        if ("sentenceTranslation" in data) {
          outcome = data.sentenceTranslation ? "sentence_only" : "unavailable";
          setPanel({
            ...base,
            busy: false,
            sentenceTranslation: data.sentenceTranslation,
          });
          return;
        }
        await wait(LOOKUP_RETRY_MS);
      }
      throw new Error(
        "La consulta sigue en curso. Puedes reabrirla en un momento.",
      );
    } catch (failure) {
      agentRequested ||= (failure as ReadingApiError).agentRequested === true;
      if (isCurrent(id)) {
        setPanel({ ...base, busy: false, specific, error: messageOf(failure) });
      }
    } finally {
      if (signal.aborted) outcome = "abandoned";
      measure(outcome, agentRequested);
      if (isCurrent(id)) foreground.current = false;
    }
  }

  async function translatePassage(chip: SelectionChip) {
    window.getSelection()?.removeAllRanges();
    const { id, signal } = panelState.begin();
    const { range } = chip;
    const where = {
      chapter,
      paragraph: range.paragraph,
      start: range.start,
      end:
        range.paragraph === range.endParagraph
          ? range.end
          : paragraphs[range.paragraph].length,
    };
    const base = {
      where,
      form: chip.text,
      rect: chip.rect,
    };
    setPanel({ ...base, busy: true, passage: { range } });
    try {
      const data = await api<SelectionMeaning>(
        vocabulary,
        { action: "translate", chapter, ...range, engine: readContextEngine() },
        "POST",
        signal,
      );
      if (isCurrent(id)) {
        setPanel({
          ...base,
          form: data.text,
          busy: false,
          passage: { range, meaning: data, translation: data.translation },
        });
      }
    } catch (failure) {
      if (isCurrent(id) && !signal.aborted) {
        setPanel({
          ...base,
          busy: false,
          passage: { range },
          error: messageOf(failure),
        });
      }
    }
  }

  async function translateSentence(term: ReadingTerm) {
    const update = (sentence: NonNullable<ReaderPanelState["sentence"]>) =>
      setPanel((current) =>
        current?.term?.id === term.id ? { ...current, sentence } : current,
      );
    update({ busy: true });
    try {
      const data = await api<{ translation: string }>(vocabulary, {
        action: "translate",
        chapter: term.chapter,
        paragraph: term.paragraph,
        start: term.offset,
        endParagraph: term.paragraph,
        end: term.offset + term.quote.length,
      });
      update({ busy: false, translation: data.translation });
    } catch (failure) {
      update({ busy: false, error: messageOf(failure) });
    }
  }

  return { lookup, translatePassage, translateSentence };
}

export type WordLookup = ReturnType<typeof useWordLookup>;
