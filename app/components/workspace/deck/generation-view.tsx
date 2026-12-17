"use client";

import { useState } from "react";
import { stages, type DeckDetail } from "../../../../src/domain/decks";
import { DeckGenerationDetails } from "../../agents/generation-usage";
import { RefreshCw } from "lucide-react";
import { PreparationDetails, ProgressiveCards } from "./generation-details";
import { generationSummary } from "./generation-summary";

export function GenerationView({
  deck,
  busy,
  onRetry,
  onPause,
  onCancel,
  onStudy,
  onCreateNew,
}: {
  deck: DeckDetail;
  busy: boolean;
  onRetry: () => void;
  onPause: () => void;
  onCancel: () => void;
  onStudy: () => void;
  onCreateNew: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const summary = generationSummary(deck);
  const { cardsDone, requested, warnings } = summary;
  const cancellable = deck.stage === "paused" || summary.active;

  return (
    <div className="gen-shell">
      <section className="panel" aria-live="polite">
        <h1>{deck.title}</h1>
        <h2 className="gen-stage-title">{stages[deck.stage]}</h2>

        {deck.stage === "cancelled" ? (
          <p className="muted">
            Generación cancelada. Se guardaron {cardsDone} tarjetas validadas.
          </p>
        ) : deck.stage === "error" || deck.stage === "paused" ? (
          <div className="form">
            <p className="alert" role="alert">
              {deck.error ||
                "Se guardaron las tarjetas listas. Puedes reanudar el trabajo cuando quieras."}
            </p>
            <div className="action-bar">
              <button
                type="button"
                className="primary icon-btn"
                disabled={busy}
                onClick={onRetry}
              >
                <RefreshCw size={16} />
                <span>{busy ? "Reanudando…" : "Reanudar"}</span>
              </button>
              <button type="button" className="secondary" onClick={onCreateNew}>
                Probar otro texto o URL
              </button>
            </div>
          </div>
        ) : (
          <>
            <progress
              value={deck.progress.total ? deck.progress.done : undefined}
              max={deck.progress.total || 1}
              aria-label="Candidatos procesados"
            />
            <div className="gen-counters">
              <div className="counter-box">
                <strong>
                  {cardsDone}
                  {requested ? ` / ${requested}` : ""}
                </strong>
                <span>tarjetas listas para estudiar</span>
              </div>
              <div className="counter-box">
                <strong>{summary.audiosDone}</strong>
                <span>audios disponibles</span>
              </div>
              <div className="counter-box">
                <strong>{summary.imagesDone}</strong>
                <span>imágenes disponibles</span>
              </div>
            </div>

            <p className="muted">
              Audio en proceso en {summary.audioPending} tarjetas · Imágenes en
              proceso en {summary.imagePending} tarjetas
            </p>
            <PreparationDetails deck={deck} summary={summary} />
          </>
        )}

        <div className="learning-actions">
          {!deck.targetDeckId && deck.due > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={onStudy}
            >
              Empezar a estudiar
            </button>
          )}
          {summary.active && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={onPause}
            >
              Pausar generación
            </button>
          )}
          {cancellable && !confirmCancel && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
            >
              Cancelar generación
            </button>
          )}
        </div>
        {confirmCancel && cancellable && (
          <div className="delete-confirm">
            <p>
              Se conservarán las tarjetas validadas. Este trabajo dejará de
              generar tarjetas.
            </p>
            <div className="learning-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setConfirmCancel(false)}
              >
                Volver
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => {
                  setConfirmCancel(false);
                  onCancel();
                }}
              >
                Confirmar cancelación
              </button>
            </div>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="subcard warnings-box">
            <strong>Avisos de validación ({warnings.length})</strong>
            <ul>
              {warnings.slice(0, 4).map((w, idx) => (
                <li key={idx}>
                  <small>{w}</small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <ProgressiveCards deck={deck} summary={summary} />
      <DeckGenerationDetails deck={deck} />
    </div>
  );
}
