"use client";

import type { Notebook } from "../../../../src/modules/annotations";
import type { CSSProperties } from "react";
import type { ReaderSelection } from "./use-reader-selection";

/** Touch selection toolbar: meaning for short spans, translation for any. */
export function SelectionChipBar({
  selection,
  book,
}: {
  book: Notebook;
  selection: ReaderSelection;
}) {
  const chip = selection.chip;
  if (!chip) return null;
  const { range, rect, words } = chip;
  const keepSelection = (event: { preventDefault: () => void }) =>
    event.preventDefault();
  return (
    <div
      className="reader-selection-chip"
      role="toolbar"
      aria-label="Acciones de la selección"
      style={
        {
          "--chip-left": `${rect.left + rect.width / 2}px`,
          "--chip-top": `${rect.bottom + 10}px`,
        } as CSSProperties
      }
    >
      {words <= selection.maxExpressionWords &&
        range.paragraph === range.endParagraph && (
          <button
            type="button"
            onPointerDown={keepSelection}
            onClick={() => selection.lookupSelection(chip)}
          >
            Significado
          </button>
        )}
      <button
        type="button"
        onPointerDown={keepSelection}
        onClick={() => selection.translatePassage(chip)}
      >
        Traducir
      </button>
      <button
        type="button"
        onPointerDown={keepSelection}
        onClick={() =>
          book.mark(
            {
              startParagraph: range.paragraph,
              startOffset: range.start,
              endParagraph: range.endParagraph,
              endOffset: range.end,
            },
            "note",
          )
        }
      >
        Anotar
      </button>
    </div>
  );
}
