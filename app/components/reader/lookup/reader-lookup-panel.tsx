"use client";

import type { CSSProperties, RefObject } from "react";
import { GRAMMAR_ES } from "../../../../src/domain/learning-labels";
import { preliminaryGloss } from "../../../../src/domain/reader-lexicon";
import type { ReadingLocation, ReadingTerm } from "../../../../src/domain/reading";
import type { PassageRange, SelectionChip } from "./reader-selection";

export type ReaderPanelState = {
  where: ReadingLocation;
  form: string;
  rect: DOMRect;
  above: boolean;
  bottomOffset: number;
  term?: ReadingTerm;
  error?: string;
  busy: boolean;
  sentenceTranslation?: string | null;
  specific?: boolean;
  passage?: { range: PassageRange; translation?: string };
  sentence?: { busy: boolean; translation?: string; error?: string };
};

type ReaderLookupPanelProps = {
  panel: ReaderPanelState;
  readingTitle: string;
  target: string;
  targetName?: string;
  includedIn: string[];
  isSaved: boolean;
  preparing: boolean;
  speaking: boolean;
  lookupCard: RefObject<HTMLElement | null>;
  lookupHeading: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  onRetryPassage: (chip: SelectionChip) => void;
  onRetryLookup: (
    where: ReadingLocation,
    form: string,
    rect: DOMRect,
    specific?: boolean,
  ) => void;
  onLookupContext: (where: ReadingLocation, rect: DOMRect) => void;
  onLookupExpression: (
    where: ReadingLocation,
    form: string,
    rect: DOMRect,
  ) => void;
  onTranslateSentence: (term: ReadingTerm) => void;
  onPronounce: (term: ReadingTerm) => void;
  onTermAction: (
    term: ReadingTerm,
    action: "save" | "known",
    meaning?: string,
  ) => void;
  onPrepare: (termId: string) => void;
  onOpenDeck: (deckId: string) => void;
  onOpenWords: () => void;
};

export function ReaderLookupPanel({
  panel,
  readingTitle,
  target,
  targetName,
  includedIn,
  isSaved,
  preparing,
  speaking,
  lookupCard,
  lookupHeading,
  onClose,
  onRetryPassage,
  onRetryLookup,
  onLookupContext,
  onLookupExpression,
  onTranslateSentence,
  onPronounce,
  onTermAction,
  onPrepare,
  onOpenDeck,
  onOpenWords,
}: ReaderLookupPanelProps) {
  const resolution = panel.term?.resolution;
  const isContextualSource =
    resolution?.source === "context" || resolution?.source === "agent";

  return (
    <aside
      className="reader-lookup panel"
      data-mode={panel.passage ? "passage" : undefined}
      data-above={panel.above || undefined}
      ref={lookupCard}
      role="dialog"
      aria-labelledby="lookup-heading"
      style={
        {
          "--lookup-left": `${panel.rect.left}px`,
          "--lookup-top": `${panel.rect.bottom + 12}px`,
          "--lookup-bottom": `${panel.bottomOffset}px`,
        } as CSSProperties
      }
    >
      <div className="reader-panel-head">
        <div>
          <p className="product-eyebrow">En este pasaje</p>
          <h2 id="lookup-heading" ref={lookupHeading} tabIndex={-1} lang="en">
            {panel.passage ? "Traducción" : (resolution?.lemma ?? panel.form)}
          </h2>
        </div>
        <button type="button" className="secondary compact" onClick={onClose}>
          Cerrar
        </button>
      </div>

      {panel.busy && (
        <>
          {preliminaryGloss(panel.form) && (
            <p className="muted">
              Glosa preliminar · {preliminaryGloss(panel.form)}
            </p>
          )}
          <p role="status">
            {panel.passage
              ? "Traduciendo pasaje…"
              : panel.specific
                ? "Resolviendo sentido en la oración…"
                : "Buscando sentido…"}
          </p>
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
            onClick={() =>
              panel.passage
                ? onRetryPassage({
                    range: panel.passage.range,
                    text: panel.form,
                    rect: panel.rect,
                    words: 0,
                  })
                : onRetryLookup(
                    panel.where,
                    panel.form,
                    panel.rect,
                    panel.specific,
                  )
            }
          >
            Reintentar
          </button>
        </>
      )}

      {panel.passage && (
        <div className="lookup-passage">
          <blockquote lang="en">{panel.form}</blockquote>
          {panel.passage.translation && (
            <p className="lookup-passage-translation">
              {panel.passage.translation}
            </p>
          )}
        </div>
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
            onClick={() => onLookupContext(panel.where, panel.rect)}
          >
            Consultar sentido en contexto
          </button>
        </>
      )}

      {panel.term && resolution && (
        <>
          <div className="reader-meaning-row">
            <p className="reader-meaning">
              {panel.term.meaning ?? resolution.meaning}
            </p>
            {resolution.source && (
              <span className="vocabulary-badge">
                {resolution.source === "dictionary"
                  ? "Diccionario Vokai"
                  : resolution.source === "agent"
                    ? "Agente IA"
                    : resolution.source === "context"
                      ? "IA en contexto"
                      : "Preparado"}
              </span>
            )}
          </div>
          <p className="reader-term-meta">
            {panel.term.ipa
              ? `/${panel.term.ipa.replaceAll("/", "")}/`
              : panel.term.form}
            {" · "}
            {GRAMMAR_ES[resolution.partOfSpeech]}
          </p>
          {resolution.gloss && (
            <p className="reader-term-gloss" lang="en">
              {resolution.gloss}
            </p>
          )}
          {isContextualSource ? (
            <div className="lookup-sentence">
              <p className="reader-term-meta">Traducción de la oración</p>
              <p>{resolution.translation}</p>
            </div>
          ) : !resolution.translation.startsWith("Sentido en contexto:") ? (
            <details className="lookup-translation">
              <summary>Traducción de la oración</summary>
              <p>{resolution.translation}</p>
            </details>
          ) : panel.sentence?.translation ? (
            <div className="lookup-sentence">
              <p className="reader-term-meta">Traducción de la oración</p>
              <p>{panel.sentence.translation}</p>
            </div>
          ) : null}
          {panel.sentence?.error && (
            <p className="alert" role="alert">
              {panel.sentence.error}
            </p>
          )}
          {!isContextualSource && (
            <div className="lookup-context-actions">
              {resolution.translation.startsWith("Sentido en contexto:") &&
                !panel.sentence?.translation && (
                  <button
                    type="button"
                    className="secondary compact"
                    disabled={panel.sentence?.busy}
                    onClick={() => onTranslateSentence(panel.term!)}
                  >
                    {panel.sentence?.busy
                      ? "Traduciendo…"
                      : "Traducir oración completa"}
                  </button>
                )}
              <button
                type="button"
                className="secondary compact"
                onClick={() => onLookupContext(panel.where, panel.rect)}
              >
                Reinterpretar en la oración
              </button>
            </div>
          )}
          {resolution.expression && (
            <button
              type="button"
              className="secondary compact"
              onClick={() => {
                const phrase = resolution.expression!;
                const start =
                  panel.term!.offset + panel.term!.quote.indexOf(phrase);
                onLookupExpression(
                  { ...panel.where, start, end: start + phrase.length },
                  phrase,
                  panel.rect,
                );
              }}
            >
              Consultar expresión «{resolution.expression}»
            </button>
          )}
          {resolution.dictionarySenses &&
          resolution.dictionarySenses.length > 1 ? (
            <details className="lookup-senses">
              <summary>
                Más significados en el diccionario (
                {resolution.dictionarySenses.length})
              </summary>
              <ul className="lookup-sense-list">
                {resolution.dictionarySenses.map((sense, i) => (
                  <li key={i}>
                    <div>
                      <strong>{sense.meaning}</strong>{" "}
                      <span className="reader-term-meta">
                        · {GRAMMAR_ES[sense.partOfSpeech]}
                      </span>
                      {sense.gloss && <small lang="en">{sense.gloss}</small>}
                    </div>
                    <button
                      type="button"
                      className="secondary compact"
                      onClick={() =>
                        onTermAction(panel.term!, "save", sense.meaning)
                      }
                    >
                      Usar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            resolution.otherMeanings.length > 0 && (
              <details className="lookup-senses">
                <summary>Más significados</summary>
                <p>{resolution.otherMeanings.join(" · ")}</p>
              </details>
            )
          )}
          <div className="lookup-actions">
            <button
              type="button"
              className="secondary compact"
              disabled={speaking}
              onClick={() => onPronounce(panel.term!)}
            >
              {speaking ? "Preparando audio…" : "Escuchar"}
            </button>
            {includedIn.includes(target) ? (
              <button
                type="button"
                className="primary"
                onClick={() => onOpenDeck(target)}
              >
                Abrir {targetName ?? "tu mazo"}
              </button>
            ) : isSaved && targetName && target !== "new" ? (
              <button
                type="button"
                className="primary"
                disabled={preparing}
                onClick={() => onPrepare(panel.term!.id)}
              >
                {preparing ? "Preparando…" : `Añadir al mazo ${targetName}`}
              </button>
            ) : isSaved ? (
              <button type="button" className="primary" onClick={onOpenWords}>
                Ver mi vocabulario
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => onTermAction(panel.term!, "save")}
              >
                Guardar palabra
              </button>
            )}
            <button
              type="button"
              className="secondary compact"
              disabled={panel.term.status === "known"}
              onClick={() => onTermAction(panel.term!, "known")}
            >
              {panel.term.status === "known"
                ? "Sentido conocido"
                : "Marcar este sentido como conocido"}
            </button>
          </div>
          <p className="lookup-state" role="status">
            {includedIn.includes(target)
              ? "Ya está en tu mazo."
              : isSaved
                ? `Guardada en el vocabulario de ${readingTitle}.`
                : panel.term.status === "known"
                  ? "Este significado está marcado como conocido."
                  : ""}
          </p>
        </>
      )}
    </aside>
  );
}
