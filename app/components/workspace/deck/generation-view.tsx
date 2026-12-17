"use client";

import { useState } from "react";
import { stages, type DeckDetail } from "../../../../src/domain/decks";
import { DeckGenerationDetails } from "../../agents/generation-usage";
import { RefreshCw } from "lucide-react";
import { isTerminalStage } from "../create/analysis-progress";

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
  const metrics = deck.progress.metrics;
  const cardsDone =
    deck.progress.cardsCompleted ??
    metrics?.cardsCompleted ??
    deck.cards.length;
  const audiosDone =
    deck.progress.audiosGenerated ?? metrics?.audiosGenerated ?? 0;
  const imagesDone = deck.progress.imagesFound ?? metrics?.imagesFound ?? 0;
  const warnings = deck.progress.warnings ?? metrics?.warnings ?? [];
  const requested = deck.cardsRequested ?? deck.progress.total;
  const selected = metrics?.candidatesSelected;
  const active = !isTerminalStage(deck.stage);
  const elapsedSeconds =
    (metrics?.linguisticCompletedMs ?? metrics?.totalMs ?? 0) / 1000;
  const cardsPerMinute =
    cardsDone && elapsedSeconds ? (60 * cardsDone) / elapsedSeconds : 0;
  const mediaFinished = deck.cards.filter(
    (card) =>
      card.mediaCheckpoint?.image &&
      card.mediaCheckpoint?.audio &&
      card.audioStatus === "ready" &&
      ["attached", "omitted"].includes(card.imageStatus),
  ).length;
  const imagePending = deck.cards.filter(
    (card) => card.mediaCheckpoint?.image === false,
  ).length;
  const audioPending = deck.cards.filter(
    (card) => card.mediaCheckpoint?.audio === false,
  ).length;
  const imageWork = active ? deck.progress.mediaWork?.image : undefined;
  const audioWork = active ? deck.progress.mediaWork?.audio : undefined;
  const mediaChecked = (medium: "image" | "audio") =>
    deck.cards.filter((card) => card.mediaCheckpoint?.[medium]).length;
  const stageCounts = [
    ["Vocabulario seleccionado", selected, requested],
    ["Significados y ejemplos", metrics?.meaningsValidated, selected],
    ["Traducciones", metrics?.translationsValidated, selected],
    ["Fonética", metrics?.phoneticsResolved, selected],
    ["Imágenes revisadas", mediaChecked("image"), cardsDone],
    ["Tarjetas con audio procesado", mediaChecked("audio"), cardsDone],
    ["Tarjetas validadas y publicadas", cardsDone, selected],
  ] as const;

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
                <strong>{audiosDone}</strong>
                <span>audios disponibles</span>
              </div>
              <div className="counter-box">
                <strong>{imagesDone}</strong>
                <span>imágenes disponibles</span>
              </div>
            </div>

            <p className="muted">
              Audio en proceso en {audioPending} tarjetas · Imágenes en proceso
              en {imagePending} tarjetas
            </p>
            {active && (
              <p className="muted">
                Puedes seguir leyendo y volver a este mazo más tarde.
              </p>
            )}
            <details className="generation-details">
              <summary>Detalles de preparación</summary>
              <p className="muted">
                {metrics?.providerId === "antigravity"
                  ? "Antigravity"
                  : (metrics?.providerId ?? "Agente pendiente")}
                {metrics?.model ? ` · ${metrics.model}` : ""}
                {metrics?.totalMs === undefined
                  ? ""
                  : ` · ${Math.round(metrics.totalMs / 1000)} s registrados`}
              </p>
              <dl className="learning-metrics">
                <div>
                  <dt>Tarjetas con audio e imagen resueltos</dt>
                  <dd>
                    {mediaFinished} / {cardsDone}
                  </dd>
                </div>
                <div>
                  <dt>Recursos por procesar</dt>
                  <dd>
                    Audio {audioPending} · Imagen {imagePending}
                  </dd>
                </div>
                <div>
                  <dt>Imágenes pendientes de una fuente autorizada</dt>
                  <dd>{metrics?.visualMetrics?.imagesPending ?? 0}</dd>
                </div>
                {cardsPerMinute > 0 && (
                  <div>
                    <dt>Ritmo de publicación</dt>
                    <dd>
                      {cardsPerMinute.toLocaleString("es", {
                        maximumFractionDigits: 1,
                      })}{" "}
                      tarjetas/min
                    </dd>
                  </div>
                )}
                {stageCounts.map(([label, done, total]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {done ?? "Pendiente"}
                      {done !== undefined && total ? ` / ${total}` : ""}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>Candidatos por procesar</dt>
                  <dd>
                    {selected === undefined
                      ? "Pendiente"
                      : Math.max(0, selected - deck.progress.done)}
                  </dd>
                </div>
                {metrics?.recoverableCards !== undefined && (
                  <div>
                    <dt>Tarjetas por reintentar</dt>
                    <dd>{metrics.recoverableCards}</dd>
                  </div>
                )}
              </dl>
            </details>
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
          {!isTerminalStage(deck.stage) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={onPause}
            >
              Pausar generación
            </button>
          )}
          {(deck.stage === "paused" || !isTerminalStage(deck.stage)) &&
            !confirmCancel && (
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
        {confirmCancel &&
          (deck.stage === "paused" || !isTerminalStage(deck.stage)) && (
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

      {deck.cards.length > 0 && (
        <section className="progressive-cards">
          <h3>Tarjetas validadas hasta ahora ({deck.cards.length})</h3>
          <div className="progressive-grid">
            {deck.cards.map((card) => (
              <article className="card-mini" key={card.id}>
                <div className="card-mini-head">
                  <strong lang="en">{card.lemma}</strong>
                  {card.phonetics?.ipa && (
                    <span className="mono">{card.phonetics.ipa}</span>
                  )}
                </div>
                <p>{card.translation}</p>
                <small className="muted">
                  {audioWork === card.id
                    ? "generando audio"
                    : `${card.audio?.length ?? 0} audios`}{" "}
                  ·{" "}
                  {imageWork?.cardId === card.id
                    ? imageWork.action === "generating"
                      ? "generando ilustración"
                      : "buscando imagen"
                    : card.imageStatus === "attached"
                      ? card.image?.source === "generated"
                        ? "ilustración IA"
                        : "con imagen"
                      : card.imageStatus === "omitted"
                        ? "sin imagen prevista"
                        : card.mediaCheckpoint?.image === false
                          ? "imagen por procesar"
                          : card.imageStatus === "pending"
                            ? "ilustración pendiente"
                            : card.imageResolution?.reason?.match(
                                  /tiempo|validarse|descargarse/i,
                                )
                              ? "error de imagen"
                              : "sin coincidencia visual"}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}
      <DeckGenerationDetails deck={deck} />
    </div>
  );
}
