"use client";

import { useRef, type MouseEvent, type ReactNode } from "react";

const DOUBLE_TAP_MS = 450;

/** Calls `onDouble` on a double tap or double click; keyboard acts at once. */
function useDoubleTap(onDouble: () => void) {
  const last = useRef(0);
  return (event: MouseEvent) => {
    // A keyboard-activated click has no pointer detail.
    if (event.detail === 0 || event.timeStamp - last.current < DOUBLE_TAP_MS) {
      last.current = 0;
      onDouble();
      return;
    }
    last.current = event.timeStamp;
  };
}

/**
 * End of a paragraph (its final punctuation and some room after it). A
 * double tap switches the paragraph between English and Spanish.
 */
export function ParagraphEnd({
  spanish,
  pending,
  onToggle,
  children,
}: {
  spanish: boolean;
  pending: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const tap = useDoubleTap(onToggle);
  return (
    <button
      type="button"
      tabIndex={-1}
      className="reader-paragraph-end"
      aria-label={spanish ? "Ver párrafo en inglés" : "Ver párrafo en español"}
      aria-busy={pending || undefined}
      onClick={tap}
    >
      {children}
    </button>
  );
}

/** A paragraph shown in Spanish in place of the English text. */
export function SpanishParagraph({
  index,
  text,
  speaking,
  onToggle,
}: {
  index: number;
  text: string;
  speaking: boolean;
  onToggle: () => void;
}) {
  const tap = useDoubleTap(onToggle);
  const body = text.trimEnd();
  const end = body.search(/[.!?…»”"')\]]*$/u);
  return (
    <p
      data-paragraph={index}
      data-speaking={speaking ? "true" : undefined}
      className="reader-spanish"
      lang="es"
      onClick={(event) => {
        if (!(event.target as Element).closest(".reader-paragraph-end"))
          tap(event);
      }}
    >
      {body.slice(0, end)}
      <ParagraphEnd spanish pending={false} onToggle={onToggle}>
        {body.slice(end)}
      </ParagraphEnd>
    </p>
  );
}
