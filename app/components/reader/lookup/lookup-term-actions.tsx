"use client";

import type { ReadingTerm } from "../../../../src/domain/reading";
import type { VocabularyActions } from "../vocabulary/use-vocabulary-actions";

export interface LookupDestination {
  readingTitle: string;
  target: string;
  targetName?: string;
  includedIn: string[];
  isSaved: boolean;
  onOpenDeck: (deckId: string) => void;
  onOpenWords: () => void;
}

function stateLine(term: ReadingTerm, destination: LookupDestination) {
  if (destination.includedIn.includes(destination.target)) {
    return "Ya está en tu mazo.";
  }
  if (destination.isSaved) {
    return `Guardada en el vocabulario de ${destination.readingTitle}.`;
  }
  return term.status === "known"
    ? "Este significado está marcado como conocido."
    : "";
}

function PrimaryAction({
  term,
  destination,
  actions,
}: {
  term: ReadingTerm;
  destination: LookupDestination;
  actions: VocabularyActions;
}) {
  const { target, targetName, isSaved } = destination;
  if (destination.includedIn.includes(target)) {
    return (
      <button
        type="button"
        className="primary"
        onClick={() => destination.onOpenDeck(target)}
      >
        Abrir {targetName ?? "tu mazo"}
      </button>
    );
  }
  if (isSaved && targetName && target !== "new") {
    return (
      <button
        type="button"
        className="primary"
        disabled={actions.preparing}
        onClick={() => void actions.prepare(term.id)}
      >
        {actions.preparing ? "Preparando…" : `Añadir al mazo ${targetName}`}
      </button>
    );
  }
  if (isSaved) {
    return (
      <button
        type="button"
        className="primary"
        onClick={destination.onOpenWords}
      >
        Ver mi vocabulario
      </button>
    );
  }
  return (
    <button
      type="button"
      className="primary"
      onClick={() => void actions.termAction(term, "save")}
    >
      Guardar palabra
    </button>
  );
}

export function LookupTermActions({
  term,
  destination,
  children,
  actions,
}: {
  term: ReadingTerm;
  destination: LookupDestination;
  children: React.ReactNode;
  actions: VocabularyActions;
}) {
  const known = term.status === "known";
  return (
    <>
      <div className="lookup-actions">
        <button
          type="button"
          className="secondary compact"
          disabled={actions.speaking}
          onClick={() => void actions.pronounce(term)}
        >
          {actions.speaking ? "Preparando audio…" : "Escuchar"}
        </button>
        <PrimaryAction
          term={term}
          destination={destination}
          actions={actions}
        />
      </div>
      {known || destination.isSaved ? (
        <p className="lookup-state" role="status">
          {stateLine(term, destination)}
        </p>
      ) : null}
      <details className="lookup-more-actions">
        <summary>Más opciones</summary>
        {children}
        <div>
          <button
            type="button"
            className="secondary compact"
            disabled={known}
            onClick={() => void actions.termAction(term, "known")}
          >
            {known ? "Sentido conocido" : "Marcar este sentido como conocido"}
          </button>
        </div>
      </details>
    </>
  );
}
