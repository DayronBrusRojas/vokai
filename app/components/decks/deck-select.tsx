"use client";

import { useId, useState } from "react";
import type { DeckSummary } from "../../../src/domain/decks";
import { deckOptionLabel } from "../../../src/domain/deck-option";
import { SelectMenu } from "../ui/select-menu";

export function DeckSelect({
  decks,
  label = "Mazo",
  empty = "Selecciona un mazo",
  name,
  value,
  onChange,
  required,
  completedOnly = true,
}: {
  decks: DeckSummary[];
  label?: string;
  empty?: string;
  name?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  completedOnly?: boolean;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const current = value ?? selected;
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const query = normalize(search.trim());
  const eligible = completedOnly
    ? decks.filter((item) => item.stage === "completed")
    : decks;
  const options = eligible.map((item) => ({
    item,
    label: deckOptionLabel(item),
  }));
  const matches = options.filter((option) =>
    normalize(option.label).includes(query),
  );
  return (
    <div className="deck-select">
      {options.length >= 8 && (
        <label htmlFor={id + "-search"}>
          Buscar mazo
          <input
            id={id + "-search"}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      )}
      <SelectMenu
        label={label}
        name={name}
        required={required}
        value={current}
        options={[
          { value: "", label: empty },
          ...options
            .filter(
              (option) =>
                option.item.id === current || matches.includes(option),
            )
            .map((option) => ({
              value: option.item.id,
              label: options.some(
                (other) =>
                  other.item.id !== option.item.id &&
                  other.label === option.label,
              )
                ? deckOptionLabel(option.item, true)
                : option.label,
            })),
        ]}
        onChange={(next) => {
          setSelected(next);
          onChange?.(next);
        }}
      />
      {query && matches.length === 0 && (
        <small role="status">Ningún mazo coincide.</small>
      )}
    </div>
  );
}
