"use client";

import { useEffect, useState } from "react";
import type { ReadingSummary } from "../../../../src/domain/reading";
import { api, messageOf } from "../reading-api";

/** Reading library; skipped while a reading is open. */
export function useReadingList(openId = "") {
  const [items, setItems] = useState<ReadingSummary[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (openId) return;
    let active = true;
    void api<ReadingSummary[]>("/api/readings")
      .then((result) => {
        if (active) setItems(result);
      })
      .catch((failure) => {
        if (active) setError(messageOf(failure));
      });
    return () => {
      active = false;
    };
  }, [openId]);
  return { items, error };
}

function metrics(reading: ReadingSummary) {
  return [
    ["Ocurrencias", reading.metadata?.words],
    ["Formas diferentes", reading.metadata?.uniqueWords],
    ["Consultas resueltas por ubicación", reading.consulted],
    ["Sentidos conocidos", reading.known],
    ["Sentidos guardados", reading.saved],
    ["Ocurrencias sin clasificar", reading.unclassified],
    ["Progreso de lectura", `${Math.round(reading.position.fraction * 100)} %`],
    ["Tiempo con actividad", `${Math.round(reading.activeMs / 60000)} min`],
    ["Tarjetas de esta lectura", reading.generated],
  ] as const;
}

export function ReadingStatistics() {
  const { items, error } = useReadingList();
  const imported = items?.filter((reading) => reading.metadata) ?? [];
  return (
    <section className="panel reading-stats">
      <h2>Lectura y vocabulario</h2>
      {error && <p role="alert">{error}</p>}
      {imported.map((reading) => (
        <details key={reading.id}>
          <summary>{reading.title}</summary>
          <dl className="learning-metrics">
            {metrics(reading).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
      {items && !imported.length && (
        <p className="muted">
          Tus lecturas aparecerán aquí después de importarlas.
        </p>
      )}
    </section>
  );
}
