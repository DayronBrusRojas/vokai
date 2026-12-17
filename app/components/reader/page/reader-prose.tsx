"use client";

import { Fragment, type KeyboardEvent, type ReactNode } from "react";
import {
  NotePin,
  markedText,
  type Notebook,
} from "../../../../src/modules/annotations";
import { readingWords, type ReadingTerm } from "../../../../src/domain/reading";
import type { ReaderPanelState } from "../lookup/reader-lookup-panel";
import { spanInPassage } from "../selection/reader-selection";
import type { ReaderSelection } from "../selection/use-reader-selection";
import type { ChapterTranslation } from "./use-chapter-translation";
import { ParagraphEnd, SpanishParagraph } from "./paragraph-language";

interface ProseProps {
  book: Notebook;
  first: number;
  paragraphs: string[];
  termsByParagraph: Map<number, ReadingTerm[]>;
  highlights: boolean;
  panel: ReaderPanelState | undefined;
  speakingParagraph: number | undefined;
  figures: (at: number) => ReactNode;
  /** Taps, double taps, mouse selections and touch drags. */
  selection: ReaderSelection;
  /** Spanish in place of English, per chapter or per paragraph. */
  translation: ChapterTranslation;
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
  const { panel, highlights, selection } = props;
  // A touch drag in progress or waiting in the toolbar wins over the card.
  const range =
    selection.touch.live ??
    selection.chip?.range ??
    panel?.passage?.range ??
    panel?.selectedRange;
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
                selection.contextual(index, word.start, word.end) || undefined
              }
              data-status={status || undefined}
              aria-pressed={selected}
              data-passage={
                spanInPassage(range, index, word.start, word.end) || undefined
              }
              onClick={(event) => selection.select(event, index, word)}
              onKeyDown={moveFocus}
            >
              {renderSlice(word.start, word.end)}
            </button>
          </span>
        );
      })}
      <ParagraphEnd
        spanish={false}
        pending={props.translation.pending(index)}
        onToggle={() => props.translation.toggleParagraph(index)}
      >
        {renderSlice(tail, text.length)}
      </ParagraphEnd>
    </p>
  );
}

function ProseParagraph(item: {
  index: number;
  text: string;
  props: ProseProps;
}) {
  const { translation, speakingParagraph } = item.props;
  const spanish = translation.spanish(item.index);
  return spanish ? (
    <SpanishParagraph
      index={item.index}
      text={spanish}
      speaking={speakingParagraph === item.index}
      onToggle={() => translation.toggleParagraph(item.index)}
    />
  ) : (
    <Paragraph {...item} />
  );
}

/** The chapter text: every word is a button that opens its lookup. */
export function ReaderProse(props: ProseProps) {
  const { selection } = props;
  const touch = selection.touch.handlers;
  return (
    <div
      className="reader-prose"
      lang="en"
      onPointerDown={(event) => {
        selection.setPointerType(event.pointerType || "mouse");
        touch.onPointerDown(event);
      }}
      onPointerMove={touch.onPointerMove}
      onPointerUp={(event) => {
        touch.onPointerUp(event);
        window.setTimeout(selection.finishMouseSelection, 0);
      }}
      onPointerCancel={touch.onPointerCancel}
      onContextMenu={(event) => {
        // Touch selection is ours: no browser copy/search menu on words.
        const type = (event.nativeEvent as PointerEvent).pointerType;
        if (
          type === "touch" ||
          type === "pen" ||
          (!type && matchMedia("(pointer: coarse)").matches)
        )
          event.preventDefault();
      }}
    >
      {props.paragraphs.map((text, index) => (
        <Fragment key={index}>
          {props.figures(index)}
          {index >= props.first && (
            <ProseParagraph index={index} text={text} props={props} />
          )}
        </Fragment>
      ))}
      {props.figures(props.paragraphs.length)}
    </div>
  );
}
