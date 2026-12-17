"use client";

import {
  LookupTermActions,
  type LookupDestination,
} from "./lookup-term-actions";
import { GRAMMAR_ES } from "../../../../src/domain/learning-labels";
import type {
  ReadingLocation,
  ReadingTerm,
} from "../../../../src/domain/reading";
import type { VocabularyActions } from "../vocabulary/use-vocabulary-actions";
import type { ReaderPanelState } from "./reader-lookup-panel";

type Resolution = NonNullable<ReadingTerm["resolution"]>;

const SOURCE_LABELS: Record<string, string> = {
  dictionary: "Diccionario Vokai",
  agent: "Agente IA",
  context: "IA en contexto",
};
const CONTEXT_PREFIX = "Sentido en contexto:";

function SentenceTranslation({ text }: { text: string }) {
  return (
    <div className="lookup-sentence">
      <p className="reader-term-meta">Traducción de la oración</p>
      <p>{text}</p>
    </div>
  );
}

function SentenceSection({
  panel,
  resolution,
  contextual,
}: {
  panel: ReaderPanelState;
  resolution: Resolution;
  contextual: boolean;
}) {
  if (contextual) return <SentenceTranslation text={resolution.translation} />;
  if (!resolution.translation.startsWith(CONTEXT_PREFIX)) {
    return (
      <details className="lookup-translation">
        <summary>Traducción de la oración</summary>
        <p>{resolution.translation}</p>
      </details>
    );
  }
  return panel.sentence?.translation ? (
    <SentenceTranslation text={panel.sentence.translation} />
  ) : null;
}

function OtherSenses({
  term,
  resolution,
  actions,
}: {
  term: ReadingTerm;
  resolution: Resolution;
  actions: VocabularyActions;
}) {
  const senses = resolution.dictionarySenses ?? [];
  if (senses.length > 1) {
    return (
      <details className="lookup-senses">
        <summary>Más significados en el diccionario ({senses.length})</summary>
        <ul className="lookup-sense-list">
          {senses.map((sense, index) => (
            <li key={index}>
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
                  void actions.termAction(term, "save", sense.meaning)
                }
              >
                Usar
              </button>
            </li>
          ))}
        </ul>
      </details>
    );
  }
  if (!resolution.otherMeanings.length) return null;
  return (
    <details className="lookup-senses">
      <summary>Más significados</summary>
      <p>{resolution.otherMeanings.join(" · ")}</p>
    </details>
  );
}

/** Meaning, pronunciation and sentence context of the looked-up word. */
export function LookupTerm({
  panel,
  destination,
  term,
  resolution,
  actions,
  onTranslateSentence,
  onLookupContext,
  onLookupExpression,
}: {
  panel: ReaderPanelState;
  destination: LookupDestination;
  term: ReadingTerm;
  resolution: Resolution;
  actions: VocabularyActions;
  onTranslateSentence: (term: ReadingTerm) => void;
  onLookupContext: (where: ReadingLocation, rect: DOMRect) => void;
  onLookupExpression: (
    where: ReadingLocation,
    form: string,
    rect: DOMRect,
  ) => void;
}) {
  const contextual =
    resolution.source === "context" || resolution.source === "agent";
  const needsSentence =
    resolution.translation.startsWith(CONTEXT_PREFIX) &&
    !panel.sentence?.translation;
  const expression = resolution.expression;
  return (
    <>
      <p className="reader-meaning">{term.meaning ?? resolution.meaning}</p>
      <p className="reader-term-meta">
        {term.ipa &&
          term.form.toLowerCase() !== resolution.lemma.toLowerCase() && (
            <strong lang="en">{term.form} </strong>
          )}
        {term.ipa ? `/${term.ipa.replaceAll("/", "")}/` : term.form}
        {" · "}
        {GRAMMAR_ES[resolution.partOfSpeech]}
      </p>
      {expression && (
        <button
          type="button"
          className="lookup-expression"
          onClick={() => {
            const start = term.offset + term.quote.indexOf(expression);
            onLookupExpression(
              { ...panel.where, start, end: start + expression.length },
              expression,
              panel.rect,
            );
          }}
        >
          Ver expresión «{expression}»
        </button>
      )}
      <SentenceSection
        panel={panel}
        resolution={resolution}
        contextual={contextual}
      />
      {panel.sentence?.error && (
        <p className="alert" role="alert">
          {panel.sentence.error}
        </p>
      )}
      <LookupTermActions
        term={term}
        actions={actions}
        destination={destination}
      >
        {!contextual && (
          <div className="lookup-context-actions">
            {needsSentence && (
              <button
                type="button"
                className="secondary compact"
                disabled={panel.sentence?.busy}
                onClick={() => onTranslateSentence(term)}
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
              Revisar significado en contexto
            </button>
          </div>
        )}
        {resolution.gloss && (
          <p className="reader-term-gloss" lang="en">
            {resolution.gloss}
          </p>
        )}
        <OtherSenses term={term} resolution={resolution} actions={actions} />
        {term.pronunciations?.length ? (
          <details className="lookup-translation">
            <summary>
              Pronunciación · Inglés de EE. UU. ({term.pronunciations.length})
            </summary>
            {term.pronunciations.map((item, i) => (
              <p key={item.audioUrl}>
                <button
                  type="button"
                  className="secondary compact"
                  disabled={actions.speaking}
                  onClick={() => void actions.pronounce(term, i)}
                >
                  Escuchar {item.ipa}
                </button>{" "}
                {item.senseHint}
                <br />
                <small>Aprox. en español · {item.spanishApprox}</small>
              </p>
            ))}
            <small>Fuente · CMUdict</small>
          </details>
        ) : null}
        {resolution.source && (
          <small className="reader-term-meta">
            {SOURCE_LABELS[resolution.source] ?? "Preparado"}
          </small>
        )}
      </LookupTermActions>
    </>
  );
}
