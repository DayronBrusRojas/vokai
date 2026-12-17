"use client";

import { DeckSelect } from "../../decks/deck-select";
import { GRAMMAR_ES } from "../../../../src/domain/learning-labels";
import { useState } from "react";
import {
  type DeckDetail,
  type DeckSummary,
} from "../../../../src/domain/decks";
import { CardEditor } from "../../decks/card-editor";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { SelectMenu } from "../../ui/select-menu";
import { errorMessage, request } from "../request";

const difficultyLabels = { low: "Baja", medium: "Media", high: "Alta" };

const DIFFICULTY_FILTERS = [
  { value: "", label: "Todas" },
  ...Object.entries(difficultyLabels).map(([value, label]) => ({
    value,
    label,
  })),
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

export function DeckView({
  deck,
  library,
  initialCardId,
  onRefresh,
}: {
  deck: DeckDetail;
  library: DeckSummary[];
  initialCardId: string;
  onRefresh: () => Promise<DeckDetail>;
}) {
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [frequency, setFrequency] = useState("");
  const [mediaFilter, setMediaFilter] = useState("");
  const [learning, setLearning] = useState("");
  const [editing, setEditing] = useState(initialCardId);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [busyCardId, setBusyCardId] = useState("");
  const [error, setError] = useState("");
  const [moving, setMoving] = useState("");

  const visible = deck.cards.filter((card) => {
    const query = search.toLowerCase().trim();
    const matchesQuery =
      !query ||
      card.lemma.toLowerCase().includes(query) ||
      card.originalForm.toLowerCase().includes(query) ||
      card.translation.toLowerCase().includes(query) ||
      card.gloss.toLowerCase().includes(query) ||
      card.tags.some((t) => t.toLowerCase().includes(query));
    if (!matchesQuery) return false;
    if (difficulty && card.difficulty !== difficulty) return false;
    if (frequency && card.classification.frequency.origin !== frequency)
      return false;
    if (mediaFilter === "with-image" && card.imageStatus !== "attached")
      return false;
    if (mediaFilter === "pending" && card.imageStatus !== "pending")
      return false;
    if (mediaFilter === "no-image" && card.imageStatus === "attached")
      return false;
    if (mediaFilter === "no-audio" && card.audioStatus === "ready")
      return false;
    const interval = deck.reviewStates[card.id];
    if (
      learning &&
      learning !==
        (interval === undefined
          ? "new"
          : interval === 0
            ? "learning"
            : "review")
    )
      return false;
    return true;
  });

  async function reorder(cardId: string, direction: "up" | "down") {
    setBusyCardId(cardId);
    setError("");
    try {
      await request(`/api/decks/${deck.id}`, "PATCH", {
        action: "reorderCard",
        cardId,
        direction,
      });
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyCardId("");
    }
  }

  async function removeCard(cardId: string) {
    setBusyCardId(cardId);
    setError("");
    try {
      await request(`/api/decks/${deck.id}`, "PATCH", {
        action: "deleteCard",
        cardId,
      });
      setConfirmDeleteId("");
      if (editing === cardId) setEditing("");
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyCardId("");
    }
  }

  async function move(cardId: string, target: string) {
    setBusyCardId(cardId);
    setError("");
    try {
      await request(`/api/decks/${deck.id}`, "PATCH", {
        action: "moveCard",
        cardId,
        target,
      });
      setMoving("");
      if (editing === cardId) setEditing("");
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyCardId("");
    }
  }

  return (
    <>
      <div className="filters">
        <label>
          Buscar
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Palabra, traducción o etiqueta"
          />
        </label>
        <SelectMenu
          label="Dificultad"
          value={difficulty}
          options={DIFFICULTY_FILTERS}
          onChange={setDifficulty}
        />
        <SelectMenu
          label="Frecuencia"
          value={frequency}
          options={FREQUENCY_FILTERS}
          onChange={setFrequency}
        />
        <SelectMenu
          label="Imagen"
          value={mediaFilter}
          options={MEDIA_FILTERS}
          onChange={setMediaFilter}
        />
        <SelectMenu
          label="Estado de aprendizaje"
          value={learning}
          options={LEARNING_FILTERS}
          onChange={setLearning}
        />
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {!visible.length && (
        <p className="muted">Ninguna tarjeta coincide con los filtros.</p>
      )}

      {visible.map((card, idx) => (
        <article className="card-row" key={card.id}>
          <div className="card-row-content">
            <div className="explorer-card-name">
              <button
                lang="en"
                className="mazo-title"
                onClick={() => setEditing(editing === card.id ? "" : card.id)}
              >
                {card.originalForm}
              </button>
              <span>{card.translation}</span>
              <small className="muted">
                {GRAMMAR_ES[card.partOfSpeech] ?? card.partOfSpeech}
              </small>
            </div>
            <div className="card-row-actions">
              <div
                className="reorder-group"
                role="group"
                aria-label="Reordenar"
              >
                <button
                  type="button"
                  className="icon-only"
                  disabled={idx === 0 || busyCardId === card.id}
                  aria-label={`Subir ${card.lemma}`}
                  title="Mover arriba"
                  onClick={() => void reorder(card.id, "up")}
                >
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-only"
                  disabled={
                    idx === visible.length - 1 || busyCardId === card.id
                  }
                  aria-label={`Bajar ${card.lemma}`}
                  title="Mover abajo"
                  onClick={() => void reorder(card.id, "down")}
                >
                  <ArrowDown size={16} aria-hidden />
                </button>
              </div>
              <button
                type="button"
                className="secondary compact"
                onClick={() => {
                  setError("");
                  setEditing(editing === card.id ? "" : card.id);
                }}
              >
                {editing === card.id ? "Cerrar" : "Editar"}
              </button>
              {library.some(
                (item) => item.id !== deck.id && item.stage === "completed",
              ) && (
                <button
                  className="secondary compact"
                  onClick={() => setMoving(moving === card.id ? "" : card.id)}
                  aria-expanded={moving === card.id}
                >
                  Mover
                </button>
              )}
              {confirmDeleteId === card.id ? (
                <div className="confirm-inline">
                  <button
                    type="button"
                    className="ghost-danger"
                    disabled={busyCardId === card.id}
                    onClick={() => void removeCard(card.id)}
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setConfirmDeleteId("")}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="icon-only"
                  aria-label={`Eliminar ${card.lemma}`}
                  title="Eliminar tarjeta"
                  onClick={() => setConfirmDeleteId(card.id)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>

          {moving === card.id && (
            <form
              className="learning-form"
              onSubmit={(event) => {
                event.preventDefault();
                void move(
                  card.id,
                  String(new FormData(event.currentTarget).get("target")),
                );
              }}
            >
              <DeckSelect
                decks={library.filter((item) => item.id !== deck.id)}
                label="Mazo de destino"
                name="target"
                required
              />
              <button className="secondary" disabled={busyCardId === card.id}>
                Confirmar movimiento
              </button>
            </form>
          )}

          {editing === card.id && (
            <div className="editor">
              <CardEditor
                deckId={deck.id}
                card={card}
                onUpdated={onRefresh}
                onClose={() => setEditing("")}
              />
            </div>
          )}
        </article>
      ))}
    </>
  );
}
