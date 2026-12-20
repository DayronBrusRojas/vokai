"use client";

import { useEffect, useState } from "react";
import type { ActivityReport } from "../../../src/domain/activity";
import type { DeckSummary } from "../../../src/domain/decks";
import type { ReadingSummary } from "../../../src/domain/reading";

export function LearningHome({
  decks,
  loading,
  error,
  onCreate,
  onImport,
  onRead,
  onDeck,
  onLibrary,
}: {
  decks: DeckSummary[];
  loading: boolean;
  error: string;
  onCreate: () => void;
  onImport: () => void;
  onRead: (id: string) => void;
  onDeck: (id: string, study?: boolean) => void;
  onLibrary: () => void;
}) {
  const [reading, setReading] = useState<ReadingSummary>();
  const [activity, setActivity] = useState<ActivityReport>();
  useEffect(() => {
    const abort = new AbortController();
    const config = { cache: "no-store" as const, signal: abort.signal };
    void fetch("/api/readings", config)
      .then(async (response) => {
        if (!response.ok) return;
        const readings: ReadingSummary[] = await response.json();
        setReading(readings.find((item) => item.metadata));
      })
      .catch(() => {});
    const query = new URLSearchParams({
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    void fetch(`/api/activity?${query}`, config)
      .then(async (response) => {
        if (response.ok) setActivity(await response.json());
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  const available = decks.filter((deck) => deck.due > 0 && !deck.targetDeckId);
  const due = available.reduce((sum, deck) => sum + deck.due, 0);
  return (
    <section className="learning-home">
      <header className="learning-home-header">
        <div>
          <h1>Tu espacio de lectura</h1>
        </div>
        <div className="learning-actions">
          <button className="primary" onClick={onCreate}>
            Crear un mazo
          </button>
          <button className="secondary" onClick={onImport}>
            Importar lectura
          </button>
        </div>
      </header>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="learning-home-feature">
        <div>
          <h2>Continuar leyendo</h2>
          {reading ? (
            <>
              <p className="home-reading-title">{reading.title}</p>
              <progress
                max={1}
                value={reading.position.fraction}
                aria-label="Progreso de la lectura"
              />
              <p className="muted">
                {Math.round(reading.position.fraction * 100)} % leído ·{" "}
                {reading.saved}{" "}
                {reading.saved === 1 ? "selección" : "selecciones"}
              </p>
              <button className="secondary" onClick={() => onRead(reading.id)}>
                Abrir lectura
              </button>
            </>
          ) : (
            <p>Aún no hay lecturas.</p>
          )}
        </div>
        <div>
          <h2>Repasos de hoy</h2>
          {loading ? (
            <p>Cargando tarjetas…</p>
          ) : (
            <p className="home-reading-title">
              {due} {due === 1 ? "tarjeta disponible" : "tarjetas disponibles"}
            </p>
          )}
          {activity && (
            <p>
              {activity.todayActivity?.reviews ?? 0}{" "}
              {activity.todayActivity?.reviews === 1
                ? "repaso hecho"
                : "repasos hechos"}{" "}
              hoy · {activity.currentStreak}{" "}
              {activity.currentStreak === 1 ? "día" : "días"} de racha
            </p>
          )}
          {available[0] && (
            <button
              className="secondary"
              onClick={() => onDeck(available[0].id, true)}
            >
              Estudiar
            </button>
          )}
        </div>
      </div>
      <section className="learning-home-recent" aria-label="Mazos recientes">
        <div className="learning-section-head">
          <h2>Mazos recientes</h2>
          <button className="secondary compact" onClick={onLibrary}>
            Todos los mazos
          </button>
        </div>
        {decks.length > 0 ? (
          <ul>
            {decks.slice(0, 3).map((deck) => (
              <li key={deck.id}>
                <button onClick={() => onDeck(deck.id)}>{deck.title}</button>
                <span>
                  {deck.total} {deck.total === 1 ? "tarjeta" : "tarjetas"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          !loading && <p>Cuando prepares un mazo, aparecerá aquí.</p>
        )}
      </section>
    </section>
  );
}
