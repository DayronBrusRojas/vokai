"use client";

import { useState } from "react";
import {
  usePreferences,
  RestoreSettings,
} from "../../../src/modules/preferences";
import { SelectMenu, type SelectMenuOption } from "../ui/select-menu";

import type { DeckPreferences } from "../../../src/modules/preferences/policy";
export type StudyOptions = Pick<
  DeckPreferences,
  "order" | "newLimit" | "reviewLimit"
>;

const STUDY_ORDERS: SelectMenuOption<StudyOptions["order"]>[] = [
  { value: "deck", label: "Orden del mazo" },
  { value: "new", label: "Nuevas primero" },
  { value: "review", label: "Repasos primero" },
];

export function MazoOptions({
  id,
  total,
  onPractice,
}: {
  id: string;
  total: number;
  onPractice: (count: number) => void;
}) {
  const { effective, update, flush } = usePreferences(`deck:${id}`);
  const [draft, setOptions] = useState<Partial<StudyOptions>>({});
  const options = { ...effective, ...draft };
  const [saved, setSaved] = useState(false);

  return (
    <>
      <details className="mazo-options">
        <summary>Opciones de estudio</summary>
        <form
          className="learning-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!Object.keys(draft).length) return;
            void update(draft)
              .then(flush)
              .then(() => {
                setOptions({});
                setSaved(true);
              })
              .catch(() => setSaved(false));
          }}
          onChange={() => setSaved(false)}
        >
          <label>
            Nuevas por día
            <input
              type="number"
              min={0}
              max={10000}
              required
              value={options.newLimit}
              onChange={(event) =>
                setOptions({ ...draft, newLimit: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Repasos programados por día
            <input
              type="number"
              min={0}
              max={10000}
              required
              value={options.reviewLimit}
              onChange={(event) =>
                setOptions({
                  ...draft,
                  reviewLimit: Number(event.target.value),
                })
              }
            />
          </label>
          <SelectMenu
            label="Orden"
            value={options.order}
            options={STUDY_ORDERS}
            onChange={(order) => {
              setSaved(false);
              setOptions({ ...draft, order });
            }}
          />
          <button className="secondary">Guardar preferencias</button>
          {saved && <p role="status">Preferencias guardadas.</p>}
        </form>
        <RestoreSettings deckId={id} />
      </details>
      {total > 0 && (
        <details className="mazo-options">
          <summary>Estudio personalizado</summary>
          <form
            className="learning-form"
            onSubmit={(event) => {
              event.preventDefault();
              onPractice(
                Number(new FormData(event.currentTarget).get("count")),
              );
            }}
          >
            <label>
              Tarjetas
              <input
                name="count"
                type="number"
                min={1}
                max={total}
                required
                defaultValue={Math.min(total, 10)}
              />
            </label>
            <p className="muted">
              Práctica adicional. El calendario y las fechas programadas siguen
              igual.
            </p>
            <button className="secondary">Comenzar práctica</button>
          </form>
        </details>
      )}
    </>
  );
}
