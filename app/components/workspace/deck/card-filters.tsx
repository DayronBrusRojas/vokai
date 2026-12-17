"use client";

import type { DeckDetail, StudyCard } from "../../../../src/domain/decks";
import { SelectMenu } from "../../ui/select-menu";

export interface CardFilters {
  search: string;
  difficulty: string;
  frequency: string;
  media: string;
  learning: string;
}

export const NO_FILTERS: CardFilters = {
  search: "",
  difficulty: "",
  frequency: "",
  media: "",
  learning: "",
};

const DIFFICULTY_FILTERS = [
  { value: "", label: "Todas" },
  { value: "low", label: "Baja" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
];
const FREQUENCY_FILTERS = [
  { value: "", label: "Todas" },
  { value: "source", label: "Verificada" },
  { value: "estimate", label: "Estimada" },
  { value: "unknown", label: "Sin datos" },
];
const MEDIA_FILTERS = [
  { value: "", label: "Todas" },
  { value: "with-image", label: "Con imagen" },
  { value: "pending", label: "Pendiente de IA" },
  { value: "no-image", label: "Sin imagen" },
  { value: "no-audio", label: "Sin audio completo" },
];
const LEARNING_FILTERS = [
  { value: "", label: "Todos" },
  { value: "new", label: "Nuevas" },
  { value: "learning", label: "Aprendiendo" },
  { value: "review", label: "En repaso" },
];

function matchesMedia(card: StudyCard, media: string) {
  switch (media) {
    case "with-image":
      return card.imageStatus === "attached";
    case "pending":
      return card.imageStatus === "pending";
    case "no-image":
      return card.imageStatus !== "attached";
    case "no-audio":
      return card.audioStatus !== "ready";
    default:
      return true;
  }
}

function learningState(interval: number | undefined) {
  if (interval === undefined) return "new";
  return interval === 0 ? "learning" : "review";
}

export function filterCards(deck: DeckDetail, filters: CardFilters) {
  const query = filters.search.toLowerCase().trim();
  return deck.cards.filter((card) => {
    const text = [
      card.lemma,
      card.originalForm,
      card.translation,
      card.gloss,
      ...card.tags,
    ];
    return (
      (!query || text.some((value) => value.toLowerCase().includes(query))) &&
      (!filters.difficulty || card.difficulty === filters.difficulty) &&
      (!filters.frequency ||
        card.classification.frequency.origin === filters.frequency) &&
      matchesMedia(card, filters.media) &&
      (!filters.learning ||
        filters.learning === learningState(deck.reviewStates[card.id]))
    );
  });
}

export function CardFilterBar({
  filters,
  onChange,
}: {
  filters: CardFilters;
  onChange: (filters: CardFilters) => void;
}) {
  const set = (key: keyof CardFilters) => (value: string) =>
    onChange({ ...filters, [key]: value });
  return (
    <div className="filters">
      <label>
        Buscar
        <input
          value={filters.search}
          onChange={(event) => set("search")(event.target.value)}
          placeholder="Palabra, traducción o etiqueta"
        />
      </label>
      <SelectMenu
        label="Dificultad"
        value={filters.difficulty}
        options={DIFFICULTY_FILTERS}
        onChange={set("difficulty")}
      />
      <SelectMenu
        label="Frecuencia"
        value={filters.frequency}
        options={FREQUENCY_FILTERS}
        onChange={set("frequency")}
      />
      <SelectMenu
        label="Imagen"
        value={filters.media}
        options={MEDIA_FILTERS}
        onChange={set("media")}
      />
      <SelectMenu
        label="Estado de aprendizaje"
        value={filters.learning}
        options={LEARNING_FILTERS}
        onChange={set("learning")}
      />
    </div>
  );
}
