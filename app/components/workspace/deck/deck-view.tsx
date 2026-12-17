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
import { CardFilterBar, filterCards, NO_FILTERS } from "./card-filters";
import { errorMessage, request } from "../request";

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
  const [filters, setFilters] = useState(NO_FILTERS);
  const [editing, setEditing] = useState(initialCardId);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [busyCardId, setBusyCardId] = useState("");
  const [error, setError] = useState("");
  const [moving, setMoving] = useState("");
  const visible = filterCards(deck, filters);
  const canMove = library.some(
    (item) => item.id !== deck.id && item.stage === "completed",
  );

  /** Sends one card mutation, then reloads the deck. */
  async function cardAction(
    cardId: string,
    body: Record<string, string>,
    after?: () => void,
  ) {
    setBusyCardId(cardId);
    setError("");
    try {
      await request(`/api/decks/${deck.id}`, "PATCH", { ...body, cardId });
      after?.();
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyCardId("");
    }
  }

  const closeEditorFor = (cardId: string) => () => {
    if (editing === cardId) setEditing("");
  };
  const reorder = (cardId: string, direction: "up" | "down") =>
    cardAction(cardId, { action: "reorderCard", direction });
  const removeCard = (cardId: string) =>
    cardAction(cardId, { action: "deleteCard" }, () => {
      setConfirmDeleteId("");
      closeEditorFor(cardId)();
    });
  const move = (cardId: string, target: string) =>
    cardAction(cardId, { action: "moveCard", target }, () => {
      setMoving("");
      closeEditorFor(cardId)();
    });

  return (
    <>
      <CardFilterBar filters={filters} onChange={setFilters} />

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
              {canMove && (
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
