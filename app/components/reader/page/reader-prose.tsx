"use client";

import {
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  NotePin,
  markedText,
  type Notebook,
} from "../../../../src/modules/annotations";
import { readingWords, type ReadingTerm } from "../../../../src/domain/reading";
import type { ReaderPanelState } from "../lookup/reader-lookup-panel";
import { spanInPassage } from "../selection/reader-selection";

type Word = ReturnType<typeof readingWords>[number];

interface ProseProps {
  book: Notebook;
  first: number;
  paragraphs: string[];
  termsByParagraph: Map<number, ReadingTerm[]>;
  highlights: boolean;
  panel: ReaderPanelState | undefined;
  speakingParagraph: number | undefined;
  contextual: (paragraph: number, start: number, end: number) => boolean;
  figures: (at: number) => ReactNode;
  onSelect: (
    event: MouseEvent<HTMLButtonElement>,
    paragraph: number,
    word: Word,
  ) => void;
  onPointerDown: (pointerType: string) => void;
  onPointerUp: () => void;
}

/** Left/right arrows move focus between the words of a paragraph. */
function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const holder = event.currentTarget.parentElement;
  const sibling =
    event.key === "ArrowLeft"
      ? holder?.previousElementSibling
      : holder?.nextElementSibling;
  sibling?.querySelector("button")?.focus();
  event.preventDefault();
}

function Paragraph({
  index,
  text,
  props,
}: {
  index: number;
  text: string;
  props: ProseProps;
}) {
  const { panel, highlights } = props;
  const range = panel?.passage?.range ?? panel?.selectedRange;
  const marks = props.book.groups.get(index);
  const notes = marks
    ?.filter(
      ({ item }) =>
        item.startParagraph === index &&
        (item.kind === "note" || item.note || item.drawing?.length),
    )
    .map((m) => m.item);

  const marked = (props.termsByParagraph.get(index) ?? []).filter(
    (term) => term.status !== "consulted",
  );
  // Paint the same inline box for letters, spaces and punctuation. Buttons
  // otherwise fill the line height and leave a step at every word boundary.
  function renderSlice(start: number, end: number) {
    const render = (from: number, to: number) =>
      markedText(text.slice(from, to), from, marks);
    if (!range || !spanInPassage(range, index, start, end))
      return render(start, end);
    const from =
      range.paragraph === index ? Math.max(start, range.start) : start;
    const to = range.endParagraph === index ? Math.min(end, range.end) : end;
    return (
      <>
        {render(start, from)}
        <span className="reader-selected-text">{render(from, to)}</span>
        {render(to, end)}
      </>
    );
  }

  const words = readingWords(text);
  const tail = words.at(-1)?.end ?? 0;
  return (
    <p
      data-paragraph={index}
      data-speaking={props.speakingParagraph === index ? "true" : undefined}
    >
      {notes?.length ? (
        <NotePin items={notes} onOpen={props.book.open} />
      ) : null}
      {words.map((word, i) => {
        const gapStart = i ? words[i - 1].end : 0;
        const term = marked.find(
          (item) => item.start <= word.start && item.end >= word.end,
        );
        const status = highlights ? (term?.status ?? "") : "";
        const selected =
          !range &&
          panel?.where.paragraph === index &&
          panel.where.start <= word.start &&
          panel.where.end >= word.end;
        return (
          <span key={word.start}>
            {renderSlice(gapStart, word.start)}
            <button
              type="button"
              tabIndex={i === 0 ? 0 : -1}
              className="reader-token"
              data-start={word.start}
              data-context={
                props.contextual(index, word.start, word.end) || undefined
              }
              data-status={status || undefined}
              aria-pressed={selected}
              data-passage={
                spanInPassage(range, index, word.start, word.end) || undefined
              }
              onClick={(event) => props.onSelect(event, index, word)}
              onKeyDown={moveFocus}
            >
              {renderSlice(word.start, word.end)}
            </button>
          </span>
        );
      })}
      {renderSlice(tail, text.length)}
    </p>
  );
}

/** The chapter text: every word is a button that opens its lookup. */
export function ReaderProse(props: ProseProps) {
  return (
    <div
      className="reader-prose"
      lang="en"
      onPointerDown={(event) =>
        props.onPointerDown(event.pointerType || "mouse")
      }
      onPointerUp={() => window.setTimeout(props.onPointerUp, 0)}
    >
      {props.paragraphs.map((text, index) => (
        <Fragment key={index}>
          {props.figures(index)}
          {index >= props.first && (
            <Paragraph index={index} text={text} props={props} />
          )}
        </Fragment>
      ))}
      {props.figures(props.paragraphs.length)}
    </div>
  );
}
