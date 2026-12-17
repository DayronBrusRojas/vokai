"use client";

import { useState } from "react";
import type { DeckDetail, DeckSummary } from "../../../../src/domain/decks";
import { CardEditor } from "../../decks/card-editor";
import { DeckSelect } from "../../decks/deck-select";
import { ReadingStatistics } from "../../reader/library/reading-statistics";
import { ActivityCalendar } from "../../study/activity-calendar";
import { DeckView } from "./deck-view";

export function StatsView({ library }: { library: DeckSummary[] }) {
  const [deckId, setDeckId] = useState("");
  const pending = library
    .filter((item) => !deckId || item.id === deckId)
    .reduce((sum, item) => sum + item.due, 0);
  return (
    <section className="learning-page">
      <h1>Estadísticas</h1>
      <DeckSelect
        decks={library}
        value={deckId}
        onChange={setDeckId}
        empty="Todos los mazos"
      />
      <ActivityCalendar
        key={deckId}
        detailed
        deckId={deckId}
        pending={pending}
      />
      <ReadingStatistics />
    </section>
  );
}

export function ExploreView({
  library,
  deck,
  deckId,
  error,
  editingCard,
  onSelect,
  onRefresh,
}: {
  library: DeckSummary[];
  deck: DeckDetail | undefined;
  deckId: string;
  error: string;
  editingCard: string;
  onSelect: (id: string) => void;
  onRefresh: (id: string) => Promise<DeckDetail>;
}) {
  return (
    <section className="learning-page">
      <h1>Explorar tarjetas</h1>
      <DeckSelect decks={library} value={deckId} onChange={onSelect} />
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {deck?.id === deckId && deck.stage === "completed" && (
        <DeckView
          key={deck.id}
          deck={deck}
          library={library}
          initialCardId={editingCard}
          onRefresh={() => onRefresh(deck.id)}
        />
      )}
    </section>
  );
}

export function StudyCardEditor({
  deck,
  cardId,
  onRefresh,
  onClose,
}: {
  deck: DeckDetail;
  cardId: string;
  onRefresh: (id: string) => Promise<DeckDetail>;
  onClose: () => void;
}) {
  const card = deck.cards.find((item) => item.id === cardId);
  if (!card) return null;
  return (
    <CardEditor
      key={card.id}
      card={card}
      deckId={deck.id}
      onUpdated={() => onRefresh(deck.id)}
      onClose={onClose}
    />
  );
}
