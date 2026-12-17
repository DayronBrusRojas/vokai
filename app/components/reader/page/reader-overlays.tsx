"use client";
import {
  AnnotationTools,
  NotebookDialog,
  type Notebook,
} from "../../../../src/modules/annotations";
import { SelectionChipBar } from "../selection/selection-chip";
import { ReaderLookupPanel } from "../lookup/reader-lookup-panel";
import type { useReaderLookup } from "../lookup/use-reader-lookup";
import type { LookupDestination } from "../lookup/lookup-term-actions";
import { AudiobookBar } from "../audio/audiobook-bar";
import type { useReaderAudiobook } from "../audio/reader-audiobook";

export function ReaderOverlays({
  book,
  lookup,
  destination,
  audiobook,
  showAudioBar,
  setShowAudioBar,
  paragraphCount,
}: {
  book: Notebook;
  lookup: ReturnType<typeof useReaderLookup>;
  destination: LookupDestination;
  audiobook: ReturnType<typeof useReaderAudiobook>;
  showAudioBar: boolean;
  setShowAudioBar: (show: boolean) => void;
  paragraphCount: number;
}) {
  const { selection, words, actions, panel } = lookup;
  const current = panel.panel;
  const range =
    current?.passage?.range ?? current?.selectedRange ?? current?.where;
  const tools = range ? (
    <AnnotationTools
      book={book}
      anchor={{
        startParagraph: range.paragraph,
        startOffset: range.start,
        endParagraph:
          "endParagraph" in range ? range.endParagraph : range.paragraph,
        endOffset: range.end,
      }}
    />
  ) : undefined;
  return (
    <>
      <NotebookDialog book={book} />
      {book.loadFailed && (
        <button
          type="button"
          className="reader-notice secondary"
          style={{ pointerEvents: "auto" }}
          onClick={book.reload}
        >
          Reintentar cargar anotaciones
        </button>
      )}
      {lookup.notice && (
        <p className="reader-notice" role="status">
          {lookup.notice}
        </p>
      )}
      {!panel.panel && <SelectionChipBar selection={selection} book={book} />}
      <ReaderLookupPanel
        panel={panel.panel}
        cardRef={panel.cardRef}
        headingRef={panel.headingRef}
        onClose={panel.close}
        words={words}
        selection={selection}
        actions={actions}
        destination={destination}
        annotationTools={tools}
      />
      {showAudioBar && (
        <AudiobookBar
          audiobook={audiobook}
          paragraphCount={paragraphCount}
          onClose={() => setShowAudioBar(false)}
        />
      )}
    </>
  );
}
