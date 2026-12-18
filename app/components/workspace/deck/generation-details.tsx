"use client";

import type { DeckDetail } from "../../../../src/domain/decks";
import { imageStatusLabel, type GenerationSummary } from "./generation-summary";

const rate = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

function providerLabel(summary: GenerationSummary) {
  const { metrics } = summary;
  const provider =
    metrics?.providerId === "antigravity"
      ? "Antigravity"
      : metrics?.providerId === "codex"
        ? "OpenAI Codex"
        : (metrics?.providerId ?? "Agente pendiente");
  const model = metrics?.model ? ` · ${metrics.model}` : "";
  const time =
    metrics?.totalMs === undefined
      ? ""
      : ` · ${Math.round(metrics.totalMs / 1000)} s registrados`;
  return provider + model + time;
}

export function PreparationDetails({
  deck,
  summary,
}: {
  deck: DeckDetail;
  summary: GenerationSummary;
}) {
  const { metrics, selected } = summary;
  return (
    <details className="generation-details">
      <summary>Detalles de preparación</summary>
      <p className="muted">{providerLabel(summary)}</p>
      <dl className="learning-metrics">
        <div>
          <dt>Tarjetas con audio e imagen resueltos</dt>
          <dd>
            {summary.mediaFinished} / {summary.cardsDone}
          </dd>
        </div>
        <div>
          <dt>Recursos por procesar</dt>
          <dd>
            Audio {summary.audioPending} · Imagen {summary.imagePending}
          </dd>
        </div>
        <div>
          <dt>Imágenes pendientes de una fuente autorizada</dt>
          <dd>{metrics?.visualMetrics?.imagesPending ?? 0}</dd>
        </div>
        {summary.cardsPerMinute > 0 && (
          <div>
            <dt>Ritmo de publicación</dt>
            <dd>{rate.format(summary.cardsPerMinute)} tarjetas/min</dd>
          </div>
        )}
        {summary.stageCounts.map(([label, done, total]) => (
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
  );
}

export function ProgressiveCards({
  deck,
  summary,
}: {
  deck: DeckDetail;
  summary: GenerationSummary;
}) {
  if (!deck.cards.length) return null;
  return (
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
              {summary.audioWork === card.id
                ? "generando audio"
                : `${card.audio?.length ?? 0} audios`}{" "}
              · {imageStatusLabel(card, summary.imageWork)}
            </small>
          </article>
        ))}
      </div>
    </section>
  );
}
