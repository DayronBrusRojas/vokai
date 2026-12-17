"use client";

import { useRef, useState, type PointerEvent } from "react";
import type { PassageRange, SelectionChip } from "./reader-selection";

/** Horizontal travel that turns a touch on a word into a selection drag. */
const DRAG_START_PX = 10;
/** A click right after a drag belongs to the drag, not to a word tap. */
const CLICK_GRACE_MS = 400;

type Point = { paragraph: number; start: number; end: number };

function tokenAt(x: number, y: number): Point | undefined {
  const token = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>(".reader-token");
  const paragraph = token?.closest<HTMLElement>("[data-paragraph]");
  if (!token || !paragraph) return undefined;
  const start = Number(token.dataset.start);
  return {
    paragraph: Number(paragraph.dataset.paragraph),
    start,
    end: start + (token.textContent?.length ?? 0),
  };
}

function between(a: Point, b: Point): PassageRange {
  const [first, last] =
    a.paragraph < b.paragraph ||
    (a.paragraph === b.paragraph && a.start <= b.start)
      ? [a, b]
      : [b, a];
  return {
    paragraph: first.paragraph,
    start: first.start,
    endParagraph: last.paragraph,
    end: last.end,
  };
}

function passageText(paragraphs: string[], range: PassageRange) {
  return paragraphs
    .slice(range.paragraph, range.endParagraph + 1)
    .map((text, index, all) =>
      text.slice(
        index === 0 ? range.start : 0,
        index === all.length - 1 ? range.end : undefined,
      ),
    )
    .join("\n")
    .trim();
}

/**
 * Touch and pen selection without the browser's long press: a sideways
 * drag that starts on a word underlines every word up to the finger, and
 * a vertical drag still scrolls the page.
 */
export function useTouchSelection({
  paragraphs,
  countWords,
  onFinish,
}: {
  paragraphs: string[];
  countWords: (text: string) => number;
  onFinish: (selection: SelectionChip) => void;
}) {
  const [live, setLive] = useState<PassageRange>();
  const gesture = useRef<{
    x: number;
    y: number;
    anchor: Point;
    dragging: boolean;
    range?: PassageRange;
  } | null>(null);
  const draggedAt = useRef(0);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    gesture.current = null;
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    const anchor = tokenAt(event.clientX, event.clientY);
    if (anchor)
      gesture.current = {
        x: event.clientX,
        y: event.clientY,
        anchor,
        dragging: false,
      };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const state = gesture.current;
    if (!state) return;
    if (!state.dragging) {
      const dx = Math.abs(event.clientX - state.x);
      const dy = Math.abs(event.clientY - state.y);
      if (dy > DRAG_START_PX && dy >= dx) {
        gesture.current = null; // The page is scrolling.
        return;
      }
      if (dx < DRAG_START_PX) return;
      state.dragging = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const point = tokenAt(event.clientX, event.clientY);
    if (!point) return;
    const range = between(state.anchor, point);
    if (
      state.range &&
      state.range.paragraph === range.paragraph &&
      state.range.start === range.start &&
      state.range.endParagraph === range.endParagraph &&
      state.range.end === range.end
    )
      return;
    state.range = range;
    setLive(range);
  }

  function onPointerEnd(event: PointerEvent<HTMLElement>) {
    const state = gesture.current;
    gesture.current = null;
    if (!state?.dragging) return;
    draggedAt.current = event.timeStamp;
    setLive(undefined);
    const range = state.range ?? between(state.anchor, state.anchor);
    const text = passageText(paragraphs, range);
    if (!text || event.type === "pointercancel") return;
    const marked = event.currentTarget.querySelectorAll<HTMLElement>(
      "[data-passage], [data-live]",
    );
    const rect =
      marked.length > 0
        ? marked[marked.length - 1].getBoundingClientRect()
        : new DOMRect(event.clientX, event.clientY, 0, 0);
    onFinish({ range, text, rect, words: countWords(text) });
  }

  return {
    live,
    /** True for the synthetic click a drag may leave behind. */
    justDragged: (timeStamp: number) =>
      timeStamp - draggedAt.current < CLICK_GRACE_MS,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  };
}

export type TouchSelection = ReturnType<typeof useTouchSelection>;
