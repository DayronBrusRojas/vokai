"use client";

import { useState } from "react";
import {
  stages,
  type DeckDetail,
  type DeckSummary,
} from "../../../src/domain/decks";

const counts = [
  { key: "newCount", label: "Nuevas", color: "new" },
  { key: "learningCount", label: "Aprendiendo", color: "learning" },
  { key: "reviewCount", label: "Por repasar", color: "review" },
] as const;

export function MazoList({
  library,
  loading,
  error,
  onOpen,
  onCreate,
  onGenerate,
  onManual,
  onDelete,
  onExplore,
  onDetails,
}: {
  library: DeckSummary[];
  loading: boolean;
  error: string;
  onOpen: (id: string, study?: boolean) => void;
  onCreate: () => void;
  onGenerate: () => void;
  onManual: () => void;
  onDelete: (id: string) => Promise<void>;
  onExplore: (id: string) => void;
  onDetails: (id: string) => void;
}) {
  const [menu, setMenu] = useState("");
  const [deleting, setDeleting] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="learning-page">
      <div className="learning-section-head">
        <h1>Mazos</h1>
        <div className="learning-actions">
          <button className="secondary" onClick={onCreate}>
            Crear mazo vacío
          </button>
          <button
            className="secondary"
            onClick={onManual}
            disabled={!library.some((deck) => deck.stage === "completed")}
          >
            Añadir tarjeta
          </button>
          <button className="primary" onClick={onGenerate}>
            Crear desde una lectura
          </button>
        </div>
      </div>
      {(error || failure) && (
        <p className="alert" role="alert">
          {error || failure}
        </p>
      )}
      {loading ? (
        <p className="muted">Cargando mazos…</p>
      ) : !library.length ? (
        <p className="learning-empty">
          Crea un mazo vacío o genera tarjetas a partir de una lectura.
        </p>
      ) : (
        <ul className="deck-collection">
          {library.map((deck) => (
            <li key={deck.id}>
              <div className="deck-collection-title">
                <button className="mazo-title" onClick={() => onOpen(deck.id)}>
                  {deck.title}
                </button>
                {deck.readingTitle && deck.readingTitle !== deck.title && (
                  <small>{deck.readingTitle}</small>
                )}
                {deck.lastReviewedAt && (
                  <small>
                    Último repaso ·{" "}
                    {new Intl.DateTimeFormat("es", {
                      day: "numeric",
                      month: "short",
                    }).format(new Date(deck.lastReviewedAt))}
                  </small>
                )}
                {deck.stage !== "completed" && (
                  <small>{stages[deck.stage]}</small>
                )}
              </div>
              <dl className="deck-collection-counts">
                <div>
                  <dt>Total</dt>
                  <dd>{deck.total}</dd>
                </div>
                {counts
                  .filter(({ key }) => key !== "learningCount")
                  .map(({ key, label, color }) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd className={deck[key] ? `count-${color}` : "muted"}>
                        {deck[key]}
                      </dd>
                    </div>
                  ))}
              </dl>
              <div className="deck-collection-actions">
                {Boolean(!deck.targetDeckId && deck.due) && (
                  <button
                    className="primary compact"
                    onClick={() => onOpen(deck.id, true)}
                  >
                    Estudiar
                  </button>
                )}
                <div
                  className="mazo-menu"
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setMenu("");
                  }}
                >
                  <button
                    className="secondary compact"
                    aria-label={`Acciones de ${deck.title}`}
                    aria-expanded={menu === deck.id}
                    onClick={() => setMenu(menu === deck.id ? "" : deck.id)}
                  >
                    ···
                  </button>
                  {menu === deck.id && (
                    <div className="mazo-popover">
                      {deck.stage === "completed" && (
                        <>
                          <button onClick={() => onDetails(deck.id)}>
                            Renombrar o editar descripción
                          </button>
                          <button onClick={() => onExplore(deck.id)}>
                            Explorar tarjetas
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => {
                          setDeleting(deck.id);
                          setMenu("");
                        }}
                      >
                        Eliminar mazo
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <section className="delete-confirm" role="alert">
          <p>
            ¿Eliminar «{library.find((deck) => deck.id === deleting)?.title}» y
            sus repasos?
          </p>
          <div className="learning-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setDeleting("")}
            >
              Cancelar
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFailure("");
                try {
                  await onDelete(deleting);
                  setDeleting("");
                } catch (cause) {
                  setFailure(
                    cause instanceof Error
                      ? cause.message
                      : "No se pudo eliminar el mazo.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Eliminar mazo
            </button>
          </div>
        </section>
      )}
    </section>
  );
}

export function MazoDetail({
  deck,
  onStudy,
  onExplore,
  onManual,
  onGenerate,
  onUpdate,
  onRead,
  busy: starting,
}: {
  deck: DeckDetail;
  busy: boolean;
  onStudy: () => void;
  onExplore: () => void;
  onManual: () => void;
  onGenerate: () => void;
  onUpdate: (title: string, description: string) => Promise<void>;
  onRead: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const imagePending = deck.cards.filter(
    (card) => card.imageStatus === "pending",
  ).length;
  const sourceCredits = [
    ...new Set(
      deck.cards.flatMap(({ sourceCredits }) =>
        sourceCredits
          ? [
              sourceCredits.author && `Autoría: ${sourceCredits.author}`,
              sourceCredits.translator &&
                `Traducción: ${sourceCredits.translator}`,
              ...(sourceCredits.attributions ?? []),
            ].filter((item): item is string => Boolean(item))
          : [],
      ),
    ),
  ];
  return (
    <section className="learning-page mazo-detail">
      <h1>{deck.title}</h1>
      {(deck.readingTitle || deck.sourceUrl) && (
        <p className="muted">
          {deck.readingId ? (
            <button
              className="secondary compact"
              type="button"
              onClick={() => onRead(deck.readingId!)}
            >
              {deck.readingTitle
                ? `Leer «${deck.readingTitle}»`
                : "Continuar lectura"}
            </button>
          ) : deck.sourceUrl ? (
            <a href={deck.sourceUrl} target="_blank" rel="noreferrer">
              {deck.readingTitle || "Abrir lectura de origen"}
            </a>
          ) : (
            deck.readingTitle
          )}
        </p>
      )}
      {deck.description && (
        <p className="mazo-description">{deck.description}</p>
      )}
      {imagePending > 0 && (
        <p className="muted">
          {imagePending}{" "}
          {imagePending === 1
            ? "ilustración pendiente"
            : "ilustraciones pendientes"}
        </p>
      )}
      <dl className="mazo-detail-counts">
        <div>
          <dt>Tarjetas totales</dt>
          <dd>{deck.total}</dd>
        </div>
        {counts.map(({ key, label, color }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd className={deck[key] ? `count-${color}` : "muted"}>
              {deck[key]}
            </dd>
          </div>
        ))}
      </dl>
      <button
        className="primary"
        onClick={onStudy}
        disabled={!deck.due || starting}
      >
        Comenzar a estudiar
      </button>
      {!deck.due && (
        <p className="muted">
          {deck.total
            ? "Ya completaste las tarjetas disponibles por ahora."
            : "Añade tarjetas para comenzar a estudiar."}
        </p>
      )}
      <div className="learning-actions mazo-secondary">
        <button className="secondary" onClick={onExplore}>
          Explorar tarjetas
        </button>
        <button className="secondary" onClick={onManual}>
          Añadir tarjeta
        </button>
        <button className="secondary" onClick={onGenerate}>
          Crear más tarjetas
        </button>
        <button
          className="secondary"
          onClick={() => setEditing(!editing)}
          aria-expanded={editing}
        >
          Editar mazo
        </button>
      </div>
      {editing && (
        <form
          className="learning-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            try {
              await onUpdate(
                String(data.get("title")),
                String(data.get("description")),
              );
              setEditing(false);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo guardar el mazo.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Nombre
            <input
              name="title"
              required
              maxLength={100}
              defaultValue={deck.title}
            />
          </label>
          <label>
            Descripción
            <textarea
              name="description"
              maxLength={2000}
              rows={3}
              defaultValue={deck.description}
            />
          </label>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            Guardar cambios
          </button>
        </form>
      )}
      {sourceCredits.length > 0 && (
        <details className="deck-sources">
          <summary>Fuentes y créditos del pasaje</summary>
          <ul>
            {sourceCredits.map((credit) => (
              <li key={credit}>{credit}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
