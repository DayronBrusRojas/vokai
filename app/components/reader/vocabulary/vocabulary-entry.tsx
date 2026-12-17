"use client";

import type { ReadingTerm } from "../../../../src/domain/reading";
import type { VocabularyActions } from "./use-vocabulary-actions";

function badge(term: ReadingTerm) {
  if (term.status === "known") return "Conocida";
  if (term.deckIds?.length) return "En el mazo";
  return term.prepared ? "Lista para añadir" : "Guardada · preparando";
}

function EditMeaning({
  term,
  actions,
}: {
  term: ReadingTerm;
  actions: VocabularyActions;
}) {
  return (
    <details>
      <summary>Editar vocabulario</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const meaning = new FormData(event.currentTarget).get("meaning");
          void actions.termAction(term, "save", String(meaning ?? ""));
        }}
      >
        <label>
          Significado
          <input
            name="meaning"
            defaultValue={term.meaning ?? term.resolution?.meaning}
            maxLength={140}
            required
          />
        </label>
        <div className="learning-actions">
          <button className="secondary compact">Guardar corrección</button>
          <button
            type="button"
            className="secondary compact"
            onClick={() => void actions.termAction(term, "remove")}
          >
            Quitar del vocabulario
          </button>
        </div>
      </form>
    </details>
  );
}

export function VocabularyEntry({
  term,
  actions,
  onOpenPassage,
  onDeck,
}: {
  term: ReadingTerm;
  actions: VocabularyActions;
  onOpenPassage: (term: ReadingTerm) => void;
  onDeck: (id: string) => void;
}) {
  const deckId = term.deckIds?.[0];
  return (
    <li>
      <div className="vocabulary-entry-title">
        <strong lang="en">{term.resolution?.lemma ?? term.form}</strong>
        <span className="vocabulary-badge">{badge(term)}</span>
      </div>
      <p>{term.meaning ?? term.resolution?.meaning}</p>
      <blockquote lang="en">{term.quote}</blockquote>
      <div className="learning-actions">
        <button
          type="button"
          className="secondary compact"
          onClick={() => onOpenPassage(term)}
        >
          Ver aparición
        </button>
        <button
          type="button"
          className="secondary compact"
          disabled={actions.speaking}
          onClick={() => void actions.pronounce(term)}
        >
          Escuchar
        </button>
        {deckId && (
          <button
            type="button"
            className="secondary compact"
            onClick={() => onDeck(deckId)}
          >
            Abrir mazo
          </button>
        )}
      </div>
      {term.status !== "known" && <EditMeaning term={term} actions={actions} />}
    </li>
  );
}
