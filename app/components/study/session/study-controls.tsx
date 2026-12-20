"use client";

import type { DeckDetail, Rating } from "../../../../src/domain/decks";
import { nextReview } from "../../../../src/domain/review";
import { studyCount } from "../study-count";

export const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "again", label: "Otra vez", key: "1" },
  { rating: "hard", label: "Difícil", key: "2" },
  { rating: "good", label: "Bien", key: "3" },
  { rating: "easy", label: "Fácil", key: "4" },
];

type Remaining = { new: number; learning: number; review: number };

function intervalHint(rating: Rating, interval: number) {
  const now = new Date();
  const next = nextReview(now, rating, interval);
  if (next.intervalDays) {
    return studyCount(next.intervalDays, "day");
  }
  return `${Math.round((next.dueAt.getTime() - now.getTime()) / 60000)} min`;
}

function Ratings({
  interval,
  pending,
  retryRating,
  onRate,
}: {
  interval: number;
  pending: boolean;
  retryRating?: Rating;
  onRate: (rating: Rating) => void;
}) {
  return (
    <div className="ratings" role="group" aria-label="Cuánto recordaste">
      {RATINGS.map(({ rating, label, key }) => (
        <button
          type="button"
          key={rating}
          disabled={pending || Boolean(retryRating && retryRating !== rating)}
          className="rating-btn secondary"
          onClick={() => onRate(rating)}
        >
          <span className="rating-label">
            <kbd className="kbd">{key}</kbd> {label}
          </span>
          <small>{intervalHint(rating, interval)}</small>
        </button>
      ))}
    </div>
  );
}

export function StudyControls({
  index,
  total,
  remaining,
  practice,
  reveal,
  interval,
  review,
  onEdit,
  onReveal,
  onNext,
}: {
  index: number;
  total: number;
  remaining: Remaining;
  practice: boolean;
  reveal: boolean;
  interval: number;
  review: {
    pending: boolean;
    error: string;
    retryRating?: Rating;
    rate: (rating: Rating) => Promise<void>;
  };
  onEdit?: () => void;
  onReveal: () => void;
  onNext: () => void;
}) {
  return (
    <div className="study-controls">
      {review.error && (
        <p className="alert" role="alert">
          {review.error}
        </p>
      )}
      <div className="study-controls-meta">
        <span>
          Tarjeta {index + 1} de {total}
        </span>
        {!practice && (
          <span className="study-counts">
            <span className={remaining.new ? "count-new" : ""}>
              {studyCount(remaining.new, "new")}
            </span>
            <span className={remaining.learning ? "count-learning" : ""}>
              {remaining.learning} aprendiendo
            </span>
            <span className={remaining.review ? "count-review" : ""}>
              {remaining.review} por repasar
            </span>
          </span>
        )}
        {onEdit && (
          <button className="back" disabled={review.pending} onClick={onEdit}>
            Editar <kbd className="kbd">E</kbd>
          </button>
        )}
      </div>
      <progress
        className="study-progress"
        aria-label="Progreso de la sesión"
        value={index}
        max={total}
      />
      {reveal && practice ? (
        <button className="primary wide" onClick={onNext}>
          Siguiente tarjeta
        </button>
      ) : reveal ? (
        <Ratings
          interval={interval}
          pending={review.pending}
          retryRating={review.retryRating}
          onRate={(rating) => void review.rate(rating)}
        />
      ) : (
        <button className="primary wide" onClick={onReveal}>
          Mostrar respuesta <kbd className="kbd on-brand">Espacio</kbd>
        </button>
      )}
    </div>
  );
}

export function StudyCompletion({
  deck,
  practice,
  studied,
  total,
  nextDue,
  onBack,
  onRead,
}: {
  deck: DeckDetail;
  practice: boolean;
  studied: number;
  total: number;
  nextDue?: string;
  onBack: () => void;
  onRead: (id: string) => void;
}) {
  return (
    <section className="panel empty study-completion">
      <h1>
        {practice ? "Práctica terminada" : "Repaso terminado"}
        <span className="dot">.</span>
      </h1>
      <p>
        {studied} de {total}{" "}
        {studied === 1 ? "tarjeta estudiada" : "tarjetas estudiadas"} en esta
        sesión.
      </p>
      {nextDue && (
        <p>
          Próximo repaso de esta sesión:{" "}
          {new Intl.DateTimeFormat("es", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(nextDue))}
          .
        </p>
      )}
      <button type="button" className="primary" onClick={onBack}>
        Volver al mazo
      </button>
      {deck.readingId && (
        <button
          type="button"
          className="secondary"
          onClick={() => onRead(deck.readingId!)}
        >
          Continuar leyendo
        </button>
      )}
    </section>
  );
}
