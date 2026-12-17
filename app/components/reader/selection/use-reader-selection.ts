"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import {
  readingWords,
  type ReadingLocation,
  type ReadingTerm,
} from "../../../../src/domain/reading";
import { readSelectionIn, type SelectionChip } from "./reader-selection";
import { useTouchSelection } from "./use-touch-selection";
import type { LookupPanel } from "../lookup/use-lookup-panel";
import type { WordLookup } from "../lookup/use-word-lookup";

const DOUBLE_TAP_MS = 450;
const SELECTION_SETTLE_MS = 450;
const MAX_EXPRESSION_WORDS = 8;

type Word = ReturnType<typeof readingWords>[number];
type Span = { paragraph: number; start: number; end: number };

const countWords = (text: string) => readingWords(text).length;

/**
 * Turns taps, double taps and selections into lookups: one tap reads the
 * dictionary, a double tap resolves the word in its sentence, and a mouse
 * selection or a sideways touch drag becomes an expression or a passage.
 */
export function useReaderSelection({
  article,
  chapter,
  paragraphs,
  terms,
  panel,
  words,
}: {
  article: RefObject<HTMLElement | null>;
  chapter: number;
  paragraphs: string[];
  terms: ReadingTerm[];
  panel: LookupPanel;
  words: WordLookup;
}) {
  const [chip, setChip] = useState<SelectionChip>();
  const [contextSpans, setContextSpans] = useState<Span[]>([]);
  const anchor = useRef<ReadingLocation>(null);
  const lastTap = useRef<{ key: string; time: number } | null>(null);
  const pointerType = useRef("mouse");
  const touch = useTouchSelection({
    paragraphs,
    countWords,
    onFinish: (selection) => {
      panel.close();
      setChip(selection);
    },
  });

  // Browsers that still produce a native touch selection (stylus, keyboard)
  // get the toolbar once the selection settles.
  useEffect(() => {
    let timer = 0;
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (pointerType.current === "mouse") return;
        // Only a real native selection replaces the toolbar; a drag made
        // with useTouchSelection has no DOM selection to read.
        const native = readSelectionIn(article.current, countWords);
        if (native) setChip(native);
      }, SELECTION_SETTLE_MS);
    };
    document.addEventListener("selectionchange", settle);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", settle);
    };
  }, [article]);

  // A tap outside the toolbar dismisses a touch selection.
  useEffect(() => {
    if (!chip) return;
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest(".reader-selection-chip")
      )
        setChip(undefined);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [chip]);

  /** Words resolved from their sentence (double tap or connected agent). */
  const contextual = useMemo(() => {
    const spans = new Map<number, [number, number][]>();
    const add = ({ paragraph, start, end }: Span) =>
      spans.set(paragraph, [...(spans.get(paragraph) ?? []), [start, end]]);
    contextSpans.forEach(add);
    for (const term of terms) {
      const source = term.resolution?.source;
      if (
        term.chapter === chapter &&
        (source === "context" || source === "agent")
      )
        add(term);
    }
    return (paragraph: number, start: number, end: number) =>
      spans.get(paragraph)?.some(([from, to]) => from <= start && to >= end) ??
      false;
  }, [chapter, contextSpans, terms]);

  function clearSelection() {
    window.getSelection()?.removeAllRanges();
    setChip(undefined);
  }

  function lookupInContext(where: ReadingLocation, rect: DOMRect) {
    clearSelection();
    setContextSpans((current) => [
      ...current.filter(
        (span) =>
          span.paragraph !== where.paragraph ||
          span.end <= where.start ||
          span.start >= where.end,
      ),
      { paragraph: where.paragraph, start: where.start, end: where.end },
    ]);
    const form = paragraphs[where.paragraph].slice(where.start, where.end);
    void words.lookup(where, form, rect, true);
  }

  function select(
    event: MouseEvent<HTMLButtonElement>,
    paragraph: number,
    word: Word,
  ) {
    if (touch.justDragged(event.timeStamp)) return;
    setChip(undefined);
    const here = { chapter, paragraph, start: word.start, end: word.end };
    const tap = `${paragraph}:${word.start}`;
    const double =
      lastTap.current?.key === tap &&
      event.timeStamp - lastTap.current.time < DOUBLE_TAP_MS;
    lastTap.current = double ? null : { key: tap, time: event.timeStamp };
    const rect = event.currentTarget.getBoundingClientRect();
    if (double) {
      panel.setTrigger(event.currentTarget);
      return lookupInContext(here, rect);
    }
    if (window.getSelection()?.toString().trim()) return;
    panel.setTrigger(event.currentTarget);
    const last = anchor.current;
    const where =
      event.shiftKey && last?.paragraph === paragraph
        ? {
            ...here,
            start: Math.min(last.start, word.start),
            end: Math.max(last.end, word.end),
          }
        : here;
    anchor.current = here;
    const form = paragraphs[paragraph].slice(where.start, where.end);
    void words.lookup(where, form, rect);
  }

  /** Looks up a short selection inside one paragraph as an expression. */
  function lookupSelection(selection: SelectionChip) {
    const { range } = selection;
    if (range.paragraph !== range.endParagraph) return false;
    const inRange = readingWords(paragraphs[range.paragraph]).filter(
      (word) => word.end > range.start && word.start < range.end,
    );
    if (!inRange.length || inRange.length > MAX_EXPRESSION_WORDS) return false;
    const where = {
      chapter,
      paragraph: range.paragraph,
      start: inRange[0].start,
      end: inRange.at(-1)!.end,
    };
    clearSelection();
    const form = paragraphs[range.paragraph].slice(where.start, where.end);
    void words.lookup(where, form, selection.rect, false, range);
    return true;
  }

  function translatePassage(selection: SelectionChip) {
    setChip(undefined);
    void words.translatePassage(selection);
  }

  /** Mouse selection: short spans are looked up, longer passages translated. */
  function finishMouseSelection() {
    if (pointerType.current !== "mouse") return;
    const selection = readSelectionIn(article.current, countWords);
    if (
      selection &&
      (/[.!?;,:]/.test(selection.text) || !lookupSelection(selection))
    )
      translatePassage(selection);
  }

  return {
    chip,
    touch,
    clearSelection,
    contextual,
    setPointerType: (type: string) => {
      pointerType.current = type;
    },
    select,
    lookupInContext,
    lookupSelection,
    translatePassage,
    finishMouseSelection,
    maxExpressionWords: MAX_EXPRESSION_WORDS,
  };
}

export type ReaderSelection = ReturnType<typeof useReaderSelection>;
