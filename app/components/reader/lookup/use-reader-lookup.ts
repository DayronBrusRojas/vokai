"use client";

import { useState, type RefObject } from "react";
import type { ReadingTerm, ReadingView } from "../../../../src/domain/reading";
import { useReaderSelection } from "../selection/use-reader-selection";
import {
  usePreparationStatus,
  useReadingTerms,
} from "../vocabulary/use-reading-terms";
import { useVocabularyActions } from "../vocabulary/use-vocabulary-actions";
import { useLookupPanel } from "./use-lookup-panel";
import { useWordLookup } from "./use-word-lookup";

/**
 * Everything the learner does with words in the reader: terms of the
 * reading, the lookup card, selections and vocabulary actions.
 */
export function useReaderLookup({
  reading,
  chapter,
  article,
  vocabulary,
  wordsOpen,
  onDeck,
  onChapter,
}: {
  reading: ReadingView;
  chapter: number;
  article: RefObject<HTMLElement | null>;
  vocabulary: string;
  wordsOpen: boolean;
  onDeck: (id: string) => void;
  onChapter: (chapter: number, location: ReadingTerm) => void;
}) {
  const [notice, setNotice] = useState("");
  const [target, setTarget] = useState(reading.deckId ?? "");
  const paragraphs = reading.chapter?.paragraphs ?? [];
  const terms = useReadingTerms(reading);
  const { setTerms } = terms;
  usePreparationStatus(
    vocabulary,
    wordsOpen && terms.saved.length > 0,
    setTerms,
  );
  const panel = useLookupPanel();
  const words = useWordLookup({
    lookup: panel,
    vocabulary,
    chapter,
    paragraphs,
    setTerms,
  });
  const selection = useReaderSelection({
    article,
    chapter,
    paragraphs,
    terms: terms.terms,
    panel,
    words,
  });
  const actions = useVocabularyActions({
    vocabulary,
    readingTitle: reading.title,
    target,
    panel,
    setTerms,
    setNotice,
    onDeck,
  });
  /** Scrolls to a saved occurrence, switching chapter when needed. */
  function openPassage(term: ReadingTerm) {
    if (term.chapter !== chapter) return onChapter(term.chapter, term);
    const token = article.current?.querySelector<HTMLButtonElement>(
      `[data-paragraph="${term.paragraph}"] [data-start="${term.start}"]`,
    );
    token?.scrollIntoView({ block: "center" });
    token?.focus({ preventScroll: true });
  }

  return {
    openPassage,
    terms,
    panel,
    words,
    selection,
    actions,
    notice,
    setNotice,
    target,
    setTarget,
  };
}
