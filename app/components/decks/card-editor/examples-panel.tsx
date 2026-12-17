import { RefreshCw } from "lucide-react";
import type { CardEditorDraft } from "./draft";
import type { createCardEdits } from "./edits";

export function ExamplesPanel({
  draft,
  actions,
  saving,
  busyAction,
}: {
  draft: Pick<CardEditorDraft, "examples" | "setExamples">;
  actions: Pick<
    ReturnType<typeof createCardEdits>,
    "saveTextChanges" | "regenerateField"
  >;
  saving: boolean;
  busyAction: string;
}) {
  const { examples, setExamples } = draft;
  const { saveTextChanges, regenerateField } = actions;
  return (
    <form className="form" onSubmit={(e) => void saveTextChanges(e)}>
      {examples.map((ex, idx) => (
        <div className="subcard" key={idx}>
          <div className="subcard-head">
            <strong>Ejemplo {idx + 1}</strong>
            {examples.length > 1 && (
              <button
                type="button"
                className="ghost-danger"
                onClick={() =>
                  setExamples(examples.filter((_, i) => i !== idx))
                }
              >
                Quitar
              </button>
            )}
          </div>
          <label>
            Oración en inglés
            <input
              value={ex.text}
              onChange={(e) => {
                const next = [...examples];
                next[idx] = { ...next[idx], text: e.target.value };
                setExamples(next);
              }}
              required
              maxLength={600}
            />
          </label>
          <label>
            Traducción al español
            <input
              value={ex.translation}
              onChange={(e) => {
                const next = [...examples];
                next[idx] = { ...next[idx], translation: e.target.value };
                setExamples(next);
              }}
              required
              maxLength={600}
            />
          </label>
        </div>
      ))}
      <div className="action-bar">
        <button className="primary" disabled={saving || Boolean(busyAction)}>
          {saving ? "Guardando…" : "Guardar ejemplos"}
        </button>
        {examples.length < 4 && (
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setExamples([...examples, { text: "", translation: "" }])
            }
          >
            + Añadir ejemplo
          </button>
        )}
        <button
          type="button"
          className="secondary icon-btn"
          disabled={Boolean(busyAction)}
          onClick={() => void regenerateField("example")}
        >
          <RefreshCw size={16} />
          <span>
            {busyAction === "regen-example"
              ? "Generando…"
              : "Regenerar ejemplo 1"}
          </span>
        </button>
      </div>
    </form>
  );
}
