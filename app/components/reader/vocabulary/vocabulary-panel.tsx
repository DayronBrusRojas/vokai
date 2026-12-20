"use client";

import { useState } from "react";
import type { DeckSummary } from "../../../../src/domain/decks";
import type { ReadingTerm, ReadingView } from "../../../../src/domain/reading";
import { DeckSelect } from "../../decks/deck-select";
import type { VocabularyActions } from "./use-vocabulary-actions";
import { VocabularyEntry } from "./vocabulary-entry";

type WordFilter = "saved" | "known" | "pending" | "deck";

const FILTERS: [WordFilter, string][] = [
  ["saved", "Guardadas"],
  ["pending", "Pendientes"],
  ["deck", "En el mazo"],
  ["known", "Conocidas"],
];

const MAX_PREPARED = 100;

export interface VocabularyTarget {
  id: string;
  name: string | undefined;
  linked: ReadingView["linkedDecks"][number] | undefined;
  pending: ReadingTerm[];
  onChange: (id: string) => void;
}

/** Deck that receives saved senses and the words still missing from it. */
export function vocabularyTarget(
  reading: ReadingView,
  decks: DeckSummary[],
  saved: ReadingTerm[],
  id: string,
): Omit<VocabularyTarget, "onChange"> {
  const linked = reading.linkedDecks.find((deck) => deck.id === id);
  return {
    id,
    linked,
    name: linked?.title ?? decks.find((deck) => deck.id === id)?.title,
    pending: saved.filter((term) => !term.deckIds?.includes(id)),
  };
}

function matches(term: ReadingTerm, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return [
    term.form,
    term.resolution?.lemma,
    term.meaning ?? term.resolution?.meaning,
  ].some((value) => value?.toLocaleLowerCase().includes(needle));
}

function Destination({
  reading,
  decks,
  target,
  actions,
  onDeck,
}: {
  reading: ReadingView;
  decks: DeckSummary[];
  target: VocabularyTarget;
  actions: VocabularyActions;
  onDeck: (id: string) => void;
}) {
  const existing = target.id && target.id !== "new";
  const linkedFirst = [...decks].sort(
    (a, b) =>
      Number(reading.linkedDecks.some((deck) => deck.id === b.id)) -
      Number(reading.linkedDecks.some((deck) => deck.id === a.id)),
  );
  return (
    <div className="vocabulary-destination">
      <p className="product-eyebrow">Mazo de destino</p>
      <strong>
        {target.name ??
          (target.id === "new" ? "Otro mazo de esta lectura" : reading.title)}
      </strong>
      {existing && (
        <small>
          {target.pending.length} para añadir
          {target.linked ? ` · ${target.linked.total} tarjetas en el mazo` : ""}
        </small>
      )}
      {decks.some((deck) => deck.stage === "completed") && (
        <details>
          <summary>Elegir otro destino</summary>
          <DeckSelect
            label="Destino"
            decks={linkedFirst}
            empty="Crear otro mazo"
            value={target.id === "new" ? "" : target.id}
            onChange={(id) => target.onChange(id || "new")}
          />
        </details>
      )}
      {existing && !target.pending.length ? (
        <button
          type="button"
          className="primary"
          onClick={() => onDeck(target.id)}
        >
          {target.linked?.stage === "completed"
            ? "Abrir mazo para estudiar"
            : "Ver mazo"}
        </button>
      ) : (
        <button
          type="button"
          className="primary"
          onClick={() => void actions.prepare()}
          disabled={actions.preparing || !target.pending.length}
        >
          {actions.preparing
            ? "Preparando…"
            : target.name
              ? "Añadir palabras nuevas"
              : "Crear mazo"}
        </button>
      )}
      {target.pending.length > MAX_PREPARED && (
        <small>Se prepararán las primeras 100 palabras pendientes.</small>
      )}
    </div>
  );
}

export function VocabularyPanel({
  reading,
  decks,
  saved,
  known,
  target,
  actions,
  onOpenPassage,
  onDeck,
  onClose,
}: {
  reading: ReadingView;
  decks: DeckSummary[];
  saved: ReadingTerm[];
  known: ReadingTerm[];
  target: VocabularyTarget;
  actions: VocabularyActions;
  onOpenPassage: (term: ReadingTerm) => void;
  onDeck: (id: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<WordFilter>("saved");
  const byFilter: Record<WordFilter, ReadingTerm[]> = {
    saved,
    known,
    pending: target.pending,
    deck: saved.filter((term) => term.deckIds?.length),
  };
  const visible = byFilter[filter].filter((term) => matches(term, search));
  return (
    <aside className="reader-words panel" aria-label="Mi vocabulario">
      <div className="reader-panel-head">
        <div>
          <p className="product-eyebrow">Esta lectura</p>
          <h2>Mi vocabulario</h2>
        </div>
        <button type="button" className="secondary compact" onClick={onClose}>
          Cerrar
        </button>
      </div>
      <p className="reader-term-meta">
        {saved.length} {saved.length === 1 ? "guardada" : "guardadas"} ·{" "}
        {known.length} {known.length === 1 ? "conocida" : "conocidas"}
      </p>
      <Destination
        reading={reading}
        decks={decks}
        target={target}
        actions={actions}
        onDeck={onDeck}
      />
      <label className="vocabulary-search">
        Buscar en el vocabulario
        <input
          type="search"
          placeholder="Palabra o significado"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div
        className="vocabulary-filter"
        role="group"
        aria-label="Estado de vocabulario"
      >
        {FILTERS.map(([value, label]) => (
          <button
            type="button"
            className="secondary compact"
            key={value}
            aria-pressed={value === filter}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {!visible.length && (
        <p className="muted">
          {saved.length || known.length
            ? "No hay palabras con este filtro."
            : "Consulta una palabra de la lectura para guardarla aquí."}
        </p>
      )}
      <ul className="vocabulary-entries">
        {visible.map((term) => (
          <VocabularyEntry
            key={term.senseKey ?? term.id}
            term={term}
            actions={actions}
            onOpenPassage={onOpenPassage}
            onDeck={onDeck}
          />
        ))}
      </ul>
    </aside>
  );
}
