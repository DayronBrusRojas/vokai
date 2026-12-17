import { RefreshCw } from "lucide-react";
import type { StudyCard } from "../../../../src/domain/decks";
import { SelectMenu, type SelectMenuOption } from "../../ui/select-menu";
const DIFFICULTIES: SelectMenuOption<"low" | "medium" | "high">[] = [
  { value: "low", label: "Baja" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
];
import type { CardEditorDraft } from "./draft";
import type { createCardEdits } from "./edits";

export function MeaningPanel({
  draft,
  actions,
  saving,
  busyAction,
  card,
  onClose,
}: {
  draft: Pick<
    CardEditorDraft,
    | "lemma"
    | "setLemma"
    | "originalForm"
    | "setOriginalForm"
    | "partOfSpeech"
    | "setPartOfSpeech"
    | "difficulty"
    | "setDifficulty"
    | "translation"
    | "setTranslation"
    | "gloss"
    | "setGloss"
    | "sourceText"
    | "setSourceText"
    | "sourceTranslation"
    | "setSourceTranslation"
    | "tagsText"
    | "setTagsText"
  >;
  actions: Pick<
    ReturnType<typeof createCardEdits>,
    "saveTextChanges" | "regenerateField"
  >;
  saving: boolean;
  busyAction: string;
  card: StudyCard;
  onClose: () => void;
}) {
  const {
    lemma,
    setLemma,
    originalForm,
    setOriginalForm,
    partOfSpeech,
    setPartOfSpeech,
    difficulty,
    setDifficulty,
    translation,
    setTranslation,
    gloss,
    setGloss,
    sourceText,
    setSourceText,
    sourceTranslation,
    setSourceTranslation,
    tagsText,
    setTagsText,
  } = draft;
  const { saveTextChanges, regenerateField } = actions;
  return (
    <form className="form" onSubmit={(e) => void saveTextChanges(e)}>
      <div className="form-grid">
        <label>
          Lema (forma base)
          <input
            value={lemma}
            onChange={(e) => setLemma(e.target.value)}
            required
            maxLength={120}
          />
        </label>
        <label>
          Forma en el texto
          <input
            value={originalForm}
            onChange={(e) => setOriginalForm(e.target.value)}
            required
            maxLength={120}
          />
        </label>
      </div>
      <div className="form-grid">
        <label>
          Categoría gramatical
          <input
            value={partOfSpeech}
            onChange={(e) => setPartOfSpeech(e.target.value)}
            required
            maxLength={60}
          />
        </label>
        <SelectMenu
          label="Dificultad"
          value={difficulty}
          options={DIFFICULTIES}
          onChange={setDifficulty}
        />
      </div>
      <label>
        Traducción al español
        <input
          value={translation}
          onChange={(e) => setTranslation(e.target.value)}
          required
          maxLength={500}
        />
      </label>
      <label>
        Significado contextual (inglés)
        <input
          value={gloss}
          onChange={(e) => setGloss(e.target.value)}
          required
          maxLength={500}
        />
      </label>
      <label>
        Oración original del texto
        <textarea
          rows={2}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          required
          maxLength={600}
        />
        {card.evidence.originalQuote &&
          card.evidence.originalQuote !== sourceText && (
            <small>
              Cita original conservada: «{card.evidence.originalQuote}»
            </small>
          )}
      </label>
      <label>
        Traducción de la oración original
        <textarea
          rows={2}
          value={sourceTranslation}
          onChange={(e) => setSourceTranslation(e.target.value)}
          required
          maxLength={600}
        />
      </label>
      <label>
        Etiquetas (separadas por coma)
        <input
          value={tagsText}
          onChange={(e) => setTagsText(e.target.value)}
          placeholder="verb, novela, B1"
          maxLength={160}
        />
      </label>
      <div className="action-bar">
        <button className="primary" disabled={saving || Boolean(busyAction)}>
          {saving ? "Guardando…" : "Guardar cambios"}
        </button>
        <button
          type="button"
          className="secondary icon-btn"
          disabled={Boolean(busyAction)}
          onClick={() => void regenerateField("meaning")}
        >
          <RefreshCw size={16} />
          <span>
            {busyAction === "regen-meaning"
              ? "Regenerando…"
              : "Regenerar significado"}
          </span>
        </button>
        <button
          type="button"
          className="secondary icon-btn"
          disabled={Boolean(busyAction)}
          onClick={() => void regenerateField("translation")}
        >
          <RefreshCw size={16} />
          <span>
            {busyAction === "regen-translation"
              ? "Traduciendo…"
              : "Regenerar traducciones"}
          </span>
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </form>
  );
}
