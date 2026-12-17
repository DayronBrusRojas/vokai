"use client";

import type { CSSProperties, RefObject } from "react";
import { X } from "lucide-react";
import { preliminaryGloss } from "../../../../src/domain/reader-lexicon";
import type {
  ReadingLocation,
  ReadingTerm,
} from "../../../../src/domain/reading";
import type { ReaderSelection } from "../selection/use-reader-selection";
import type { PassageRange } from "../selection/reader-selection";
import type { SelectionMeaning } from "../../../../src/modules/selection-meaning/policy";
import { PassageMeaning } from "./passage-meaning";
import type { VocabularyActions } from "../vocabulary/use-vocabulary-actions";
import { LookupTerm } from "./lookup-term";
import type { LookupDestination } from "./lookup-term-actions";
import type { WordLookup } from "./use-word-lookup";

export type ReaderPanelState = {
  selectedRange?: PassageRange;
  where: ReadingLocation;
  form: string;
  rect: DOMRect;
  term?: ReadingTerm;
  error?: string;
  busy: boolean;
  sentenceTranslation?: string | null;
  specific?: boolean;
  passage?: {
    range: PassageRange;
    translation?: string;
    meaning?: SelectionMeaning;
  };
  sentence?: { busy: boolean; translation?: string; error?: string };
};

function busyLabel(panel: ReaderPanelState) {
  if (panel.passage) return "Traduciendo pasaje…";
  return panel.specific
    ? "Resolviendo sentido en la oración…"
    : "Buscando sentido…";
}

/** Floating card with the meaning of a word or the translation of a passage. */
export function ReaderLookupPanel({
  panel,
  cardRef,
  headingRef,
  onClose,
  words,
  selection,
  actions,
  destination,
  annotationTools,
}: {
  panel: ReaderPanelState | undefined;
  cardRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  words: WordLookup;
  selection: ReaderSelection;
  actions: VocabularyActions;
  destination: LookupDestination;
  annotationTools?: React.ReactNode;
}) {
  if (!panel) return null;
  const { term } = panel;
  const resolution = term?.resolution;
  const gloss = panel.busy ? preliminaryGloss(panel.form) : undefined;

  function retry(state: ReaderPanelState) {
    if (state.passage) {
      return selection.translatePassage({
        range: state.passage.range,
        text: state.form,
        rect: state.rect,
        words: 0,
      });
    }
    void words.lookup(state.where, state.form, state.rect, state.specific);
  }

  return (
    <aside
      className="reader-lookup panel"
      data-mode={panel.passage ? "passage" : undefined}
      ref={cardRef}
      role="dialog"
      aria-labelledby="lookup-heading"
      style={
        {
          "--lookup-left": `${panel.rect.left}px`,
        } as CSSProperties
      }
    >
      <div className="reader-panel-head">
        <div>
          <h2
            id="lookup-heading"
            ref={headingRef}
            tabIndex={-1}
            lang={panel.passage ? undefined : "en"}
            className={panel.passage ? "visually-hidden" : undefined}
          >
            {panel.passage
              ? "Traducción del pasaje"
              : (resolution?.lemma ?? panel.form)}
          </h2>
        </div>
        <button
          type="button"
          className="reader-lookup-close"
          onClick={onClose}
          aria-label="Cerrar consulta"
          title="Cerrar"
        >
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      {panel.busy && (
        <>
          {gloss && <p className="muted">Glosa preliminar · {gloss}</p>}
          <p role="status">{busyLabel(panel)}</p>
        </>
      )}
      {panel.error && (
        <>
          <p className="alert" role="alert">
            {panel.error}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => retry(panel)}
          >
            Reintentar
          </button>
        </>
      )}
      {panel.passage?.translation && (
        <PassageMeaning
          translation={panel.passage.translation}
          meaning={panel.passage.meaning}
          onStudy={
            panel.passage.range.paragraph ===
              panel.passage.range.endParagraph &&
            panel.form.trim().split(/s+/).length <= selection.maxExpressionWords
              ? () =>
                  selection.lookupSelection({
                    range: panel.passage!.range,
                    text: panel.form,
                    rect: panel.rect,
                    words: 0,
                  })
              : undefined
          }
        />
      )}
      {panel.sentenceTranslation !== undefined && (
        <>
          {panel.sentenceTranslation && (
            <div className="lookup-sentence">
              <p className="reader-term-meta">Traducción de la oración</p>
              <p>{panel.sentenceTranslation}</p>
            </div>
          )}
          <button
            type="button"
            className="secondary compact"
            onClick={() => selection.lookupInContext(panel.where, panel.rect)}
          >
            Consultar sentido en contexto
          </button>
        </>
      )}
      {term && resolution && (
        <>
          <LookupTerm
            key={term.id}
            destination={destination}
            panel={panel}
            term={term}
            resolution={resolution}
            actions={actions}
            onTranslateSentence={(item) => void words.translateSentence(item)}
            onLookupContext={selection.lookupInContext}
            onLookupExpression={(where, form, rect) =>
              void words.lookup(where, form, rect)
            }
          />
        </>
      )}
      {annotationTools != null && annotationTools}
    </aside>
  );
}
