"use client";

import { useEffect, useState } from "react";
import { studyCount } from "./study-count";
import {
  activityDate,
  establishedReviewDays,
  type ActivityReport,
} from "../../../src/domain/activity";

const daysOfWeek = ["L", "M", "X", "J", "V", "S", "D"];
const month = new Intl.DateTimeFormat("es", {
  month: "short",
  timeZone: "UTC",
});
const dateLabel = new Intl.DateTimeFormat("es", {
  dateStyle: "long",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

function elapsed(ms: number | null | undefined) {
  if (ms == null) return "Sin registro";
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  return `${number.format(ms / 60000)} min`;
}

export function ActivityCalendar({
  detailed = false,
  deckId = "",
  pending,
}: {
  detailed?: boolean;
  deckId?: string;
  pending?: number;
}) {
  // The server resolves "today" in the learner's zone; the client never guesses it.
  const [chosenYear, setYear] = useState<number>();
  const [report, setReport] = useState<ActivityReport>();
  const [error, setError] = useState("");
  const [selectedDay, setSelectedDay] = useState("");
  const reportedYear = report ? Number(report.today.slice(0, 4)) : undefined;
  const year = chosenYear ?? reportedYear;
  const currentYear = reportedYear ?? year ?? 0;

  useEffect(() => {
    const abort = new AbortController();
    const query = new URLSearchParams({
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (chosenYear) query.set("year", String(chosenYear));
    if (deckId) query.set("deck", deckId);
    fetch(`/api/activity?${query}`, { signal: abort.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudo cargar la actividad.");
        setReport(await response.json());
        setError("");
      })
      .catch((failure: Error) => {
        if (!abort.signal.aborted) setError(failure.message);
      });
    return () => abort.abort();
  }, [chosenYear, deckId]);

  if (year === undefined) {
    return (
      <section className="activity-section" aria-labelledby="activity-title">
        <div className="learning-section-head">
          <h2 id="activity-title">Actividad de estudio</h2>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  const days = new Map(report?.days.map((day) => [day.date, day]));
  const first = new Date(Date.UTC(year, 0, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const length = (Date.UTC(year + 1, 0, 1) - first.getTime()) / 86400000;
  const slots = Array.from(
    { length },
    (_, index) => new Date(Date.UTC(year, 0, index + 1)),
  );
  const weeks = Math.ceil((length + offset) / 7);
  const total = report?.days.reduce((sum, day) => sum + day.reviews, 0) ?? 0;
  const studied = days.size;
  const period =
    report && year === currentYear
      ? Math.floor((Date.parse(report.today) - first.getTime()) / 86400000) + 1
      : length;
  const tooltip = (date: Date) => {
    const day = days.get(activityDate(date, "UTC"));
    return [
      dateLabel.format(date),
      studyCount(day?.reviews ?? 0, "review"),
      studyCount(day?.newCards ?? 0, "studied"),
      ...(day?.activeMs != null ? [elapsed(day.activeMs)] : []),
    ].join(" · ");
  };

  return (
    <section className="activity-section" aria-labelledby="activity-title">
      <div className="learning-section-head">
        <div>
          <h2 id="activity-title">Actividad de estudio</h2>
          {report && (
            <p className="muted">
              {studyCount(total, "review")} en {year}
            </p>
          )}
        </div>
        <div className="year-control" aria-label="Año del calendario">
          <button
            className="secondary compact"
            aria-label="Año anterior"
            disabled={year <= (report?.firstYear ?? currentYear)}
            onClick={() => {
              setYear(year - 1);
              setSelectedDay("");
            }}
          >
            ‹
          </button>
          <span>{year}</span>
          <button
            className="secondary compact"
            aria-label="Año siguiente"
            disabled={year >= currentYear}
            onClick={() => {
              setYear(year + 1);
              setSelectedDay("");
            }}
          >
            ›
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="alert">
          {error}
        </p>
      ) : !report ? (
        <p className="muted" role="status">
          Cargando actividad…
        </p>
      ) : (
        <>
          <div className="calendar-scroll">
            <div
              className="calendar-grid"
              style={{
                gridTemplateColumns: `1.35rem repeat(${weeks}, var(--day-size))`,
              }}
            >
              {slots
                .filter((date) => date.getUTCDate() === 1)
                .map((date) => (
                  <span
                    key={date.getUTCMonth()}
                    className="calendar-month"
                    style={{
                      gridColumn:
                        Math.floor(
                          (offset +
                            Math.round(
                              (date.getTime() - first.getTime()) / 86400000,
                            )) /
                            7,
                        ) + 2,
                      gridRow: 1,
                    }}
                  >
                    {month.format(date)}
                  </span>
                ))}
              {daysOfWeek.map((day, index) => (
                <span
                  key={index}
                  className="calendar-weekday"
                  style={{ gridColumn: 1, gridRow: index + 2 }}
                >
                  {index % 2 === 0 ? day : ""}
                </span>
              ))}
              {slots.map((date, index) => {
                const key = activityDate(date, "UTC");
                const reviews = days.get(key)?.reviews ?? 0;
                const intensity =
                  reviews === 0
                    ? 0
                    : reviews < 4
                      ? 1
                      : reviews < 9
                        ? 2
                        : reviews < 16
                          ? 3
                          : 4;
                const style = {
                  gridColumn: Math.floor((index + offset) / 7) + 2,
                  gridRow: ((index + offset) % 7) + 2,
                };
                return (
                  <button
                    type="button"
                    key={key}
                    className={`calendar-day heat-${intensity}${key === report.today ? " calendar-today" : ""}`}
                    style={style}
                    aria-current={key === report.today ? "date" : undefined}
                    aria-label={tooltip(date)}
                    title={tooltip(date)}
                    tabIndex={key === report.today || reviews > 0 ? 0 : -1}
                    onClick={() => setSelectedDay(tooltip(date))}
                  />
                );
              })}
            </div>
          </div>
          <div className="calendar-caption">
            <span className="muted" aria-live="polite">
              {selectedDay ||
                (!total
                  ? "Tu primer repaso aparecerá aquí."
                  : "Selecciona un día para ver sus repasos.")}
            </span>
            <span className="calendar-legend">
              Menos{" "}
              {[0, 1, 2, 3, 4].map((level) => (
                <i key={level} className={`heat-${level}`} />
              ))}{" "}
              Más
            </span>
          </div>
          <dl className="learning-metrics">
            <div>
              <dt>Repasos por día</dt>
              <dd>{number.format(total / period)}</dd>
              <small>Incluye días sin actividad</small>
            </div>
            <div>
              <dt>Días estudiados</dt>
              <dd>
                {studied}{" "}
                <small>· {number.format((studied * 100) / period)} %</small>
              </dd>
            </div>
            <div>
              <dt>Racha actual</dt>
              <dd>{studyCount(report.currentStreak, "day")}</dd>
              {!report.todayActivity && report.currentStreak > 0 && (
                <small>Falta el repaso de hoy</small>
              )}
            </div>
            <div>
              <dt>Mejor racha</dt>
              <dd>{studyCount(report.bestStreak, "day")}</dd>
            </div>
            <div>
              <dt>Tarjetas estudiadas hoy</dt>
              <dd>{report.todayActivity?.cards ?? 0}</dd>
            </div>
            <div>
              <dt>Tiempo activo hoy</dt>
              <dd>{elapsed(report.todayActivity?.activeMs)}</dd>
            </div>
          </dl>
          {detailed && (
            <dl className="learning-metrics">
              <div>
                <dt>Nuevas estudiadas en {year}</dt>
                <dd>
                  {report.days.reduce((sum, day) => sum + day.newCards, 0)}
                </dd>
              </div>
              <div>
                <dt>Pendientes hoy</dt>
                <dd>{pending ?? 0}</dd>
              </div>
              <div>
                <dt>Tarjetas afianzadas</dt>
                <dd>{report.establishedCards}</dd>
                <small>Intervalo de {establishedReviewDays} días o más</small>
              </div>
              {(
                [
                  ["again", "Otra vez"],
                  ["hard", "Difícil"],
                  ["good", "Bien"],
                  ["easy", "Fácil"],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <dt>
                    {label} en {year}
                  </dt>
                  <dd>{report.ratings[key] ?? 0}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </section>
  );
}
