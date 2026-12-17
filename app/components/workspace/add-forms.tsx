"use client";

import { ArrowLeft } from "lucide-react";
import type { FormEvent } from "react";
import type { DeckSummary } from "../../../src/domain/decks";
import { DeckSelect } from "../decks/deck-select";

type Submit = (event: FormEvent<HTMLFormElement>) => void;

function FormAlert({ error }: { error: string }) {
  return error ? (
    <p className="alert" role="alert">
      {error}
    </p>
  ) : null;
}

function BackToDecks({ onBack }: { onBack: () => void }) {
  return (
    <button className="back" onClick={onBack}>
      <ArrowLeft className="inline-icon" size="1em" aria-hidden /> Mazos
    </button>
  );
}

export function AddChooser({
  onGenerate,
  onImport,
}: {
  onGenerate: () => void;
  onImport: () => void;
}) {
  return (
    <section className="reading-library">
      <h1>Añadir</h1>
      <div className="reading-entry-options">
        <button className="reading-list-button" onClick={onGenerate}>
          <strong>Generar un mazo</strong>
          <small>Tarjetas automáticas a partir de un texto.</small>
        </button>
        <button className="reading-list-button" onClick={onImport}>
          <strong>Importar una lectura</strong>
          <small>Lectura y selección de vocabulario.</small>
        </button>
      </div>
    </section>
  );
}

export function EmptyDeckForm({
  busy,
  error,
  onSubmit,
  onBack,
}: {
  busy: boolean;
  error: string;
  onSubmit: Submit;
  onBack: () => void;
}) {
  return (
    <section className="learning-page">
      <BackToDecks onBack={onBack} />
      <h1>Crear mazo</h1>
      <form className="learning-form" onSubmit={onSubmit}>
        <label>
          Nombre
          <input name="title" maxLength={100} required />
        </label>
        <FormAlert error={error} />
        <button className="primary" disabled={busy}>
          Crear mazo
        </button>
      </form>
    </section>
  );
}

const MANUAL_INPUTS = [
  ["lemma", "Lema", 120],
  ["originalForm", "Forma en la oración", 120],
  ["partOfSpeech", "Categoría gramatical", 60],
  ["gloss", "Definición en inglés", 500],
  ["translation", "Significado en español", 500],
] as const;
const MANUAL_TEXTAREAS = [
  ["source", "Oración original"],
  ["sourceTranslation", "Traducción de la oración"],
  ["example", "Ejemplo en inglés"],
  ["exampleTranslation", "Traducción del ejemplo"],
] as const;

export function ManualCardForm({
  library,
  target,
  onTarget,
  busy,
  error,
  onSubmit,
  onBack,
}: {
  library: DeckSummary[];
  target: string;
  onTarget: (id: string) => void;
  busy: boolean;
  error: string;
  onSubmit: Submit;
  onBack: () => void;
}) {
  return (
    <section className="learning-page">
      <BackToDecks onBack={onBack} />
      <h1>Añadir tarjeta</h1>
      <form className="learning-form" onSubmit={onSubmit}>
        <DeckSelect
          decks={library}
          name="deckId"
          value={target}
          onChange={onTarget}
          required
        />
        {MANUAL_INPUTS.map(([name, label, maxLength]) => (
          <label key={name}>
            {label}
            <input name={name} required maxLength={maxLength} />
          </label>
        ))}
        {MANUAL_TEXTAREAS.map(([name, label]) => (
          <label key={name}>
            {label}
            <textarea name={name} required maxLength={600} rows={2} />
          </label>
        ))}
        <FormAlert error={error} />
        <button className="primary" disabled={busy}>
          Guardar tarjeta
        </button>
      </form>
    </section>
  );
}
