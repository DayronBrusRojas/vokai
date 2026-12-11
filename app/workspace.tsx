"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  stages,
  type DeckDetail,
  type DeckSummary,
  type Stage,
  type VoiceId,
} from "../src/domain/decks";
import { AudioControl } from "./components/audio-player";
import { CardEditor } from "./components/card-editor";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from "./components/icons";
import { SettingsView } from "./components/settings-view";
import { StudyView } from "./components/study-view";

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "La solicitud no se pudo completar.");
  }
  return data;
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Ocurrió un error.";

const isTerminalStage = (stage: Stage) =>
  stage === "completed" || stage === "error";

type View = "library" | "create" | "deck" | "study" | "settings";

const WORKFLOW_STEPS: { key: Stage; label: string }[] = [
  { key: "extracting", label: "Extrayendo y limpiando el texto" },
  { key: "mining", label: "Seleccionando vocabulario útil" },
  { key: "enriching", label: "Desambiguando sentidos y ejemplos" },
  { key: "phonetics", label: "Resolviendo IPA y acento" },
  { key: "images", label: "Buscando imágenes conceptuales" },
  { key: "audio", label: "Generando audios con Kokoro" },
  { key: "saving", label: "Validando y guardando tarjetas" },
];

export function Workspace({ urlEnabled }: { urlEnabled: boolean }) {
  const [view, setView] = useState<View>("library");
  const [library, setLibrary] = useState<DeckSummary[]>([]);
  const [deck, setDeck] = useState<DeckDetail>();
  const [deckId, setDeckId] = useState("");
  const [pollVersion, setPollVersion] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refreshLibrary = useCallback(async () => {
    try {
      setLibrary(await request("/api/decks"));
      setError("");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshDeck = useCallback(async (id: string) => {
    const result = await request<DeckDetail>(`/api/decks/${id}`);
    setDeck(result);
    return result;
  }, []);

  useEffect(() => {
    if (view !== "library") return;
    const timer = setTimeout(() => {
      void refreshLibrary();
    }, 0);
    return () => clearTimeout(timer);
  }, [view, refreshLibrary]);

  const hasActiveDeck = library.some((item) => !isTerminalStage(item.stage));

  useEffect(() => {
    if (view !== "library" || !hasActiveDeck) return;
    const timer = setInterval(() => {
      void refreshLibrary();
    }, 2500);
    return () => clearInterval(timer);
  }, [view, hasActiveDeck, refreshLibrary]);

  useEffect(() => {
    if (view !== "deck" || !deckId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const result = await request<DeckDetail>(`/api/decks/${deckId}`);
        if (active) {
          setDeck(result);
          setError("");
          if (!isTerminalStage(result.stage)) {
            timer = setTimeout(tick, 1500);
          }
        }
      } catch (failure) {
        if (active) {
          setError(errorMessage(failure));
          timer = setTimeout(tick, 3000);
        }
      }
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [view, deckId, pollVersion]);

  function navigate(next: View) {
    setError("");
    setView(next);
  }

  function openDeck(id: string, startStudy = false) {
    setDeck(undefined);
    setDeckId(id);
    if (startStudy) {
      void refreshDeck(id).then(() => navigate("study"));
    } else {
      navigate("deck");
    }
  }

  async function createDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const kind = fields.get("sourceKind");
    const source =
      kind === "url"
        ? { kind: "url", url: fields.get("source") }
        : { kind: "text", text: fields.get("source") };
    try {
      const result = await request<{ id: string }>("/api/decks", "POST", {
        requestId: crypto.randomUUID(),
        title: fields.get("title"),
        source,
        level: fields.get("level"),
        maxCards: Number(fields.get("count")),
        voice: fields.get("voice") as VoiceId,
        speed: Number(fields.get("speed") || 1),
      });
      openDeck(result.id);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function retryGeneration() {
    setBusy(true);
    try {
      await request(`/api/decks/${deckId}`, "PATCH", { action: "retry" });
      setError("");
      await refreshDeck(deckId);
      setPollVersion((version) => version + 1);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function removeDeck(id: string) {
    await request(`/api/decks/${id}`, "DELETE");
    await refreshLibrary();
    if (deckId === id) {
      setDeck(undefined);
      setDeckId("");
    }
  }

  return (
    <div className="shell">
      <header className="header">
        <div className="header-inner">
          <button
            type="button"
            className="logo"
            onClick={() => navigate("library")}
          >
            <span className="logo-mark" aria-hidden="true">
              V
            </span>
            <span>
              vokai<span className="logo-dot">.</span>
            </span>
          </button>
          <nav aria-label="Principal">
            <button
              type="button"
              className={
                view === "library" || view === "deck" || view === "study"
                  ? "nav-active"
                  : ""
              }
              onClick={() => navigate("library")}
            >
              Biblioteca
            </button>
            <button
              type="button"
              className={view === "settings" ? "nav-active" : ""}
              onClick={() => navigate("settings")}
            >
              Ajustes
            </button>
          </nav>
          <button
            type="button"
            className="primary compact icon-btn"
            onClick={() => navigate("create")}
          >
            <PlusIcon size={15} weight="bold" />
            <span>Nuevo deck</span>
          </button>
        </div>
      </header>

      <main>
        {view === "library" && (
          <LibraryView
            library={library}
            loading={loading}
            error={error}
            onOpen={(id) => openDeck(id, false)}
            onStudy={(id) => openDeck(id, true)}
            onCreate={() => navigate("create")}
            onDelete={removeDeck}
          />
        )}

        {view === "create" && (
          <CreateForm
            urlEnabled={urlEnabled}
            busy={busy}
            onSubmit={createDeck}
            error={error}
            onBack={() => navigate("library")}
          />
        )}

        {view === "settings" && <SettingsView />}

        {view === "deck" && (
          <>
            <button
              type="button"
              className="back icon-btn"
              onClick={() => navigate("library")}
            >
              <ArrowLeftIcon size={15} />
              <span>Biblioteca</span>
            </button>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {deck ? (
              deck.stage === "completed" ? (
                <DeckView
                  key={deck.id}
                  deck={deck}
                  onStudy={() => navigate("study")}
                  onRefresh={() => refreshDeck(deck.id)}
                />
              ) : (
                <GenerationView
                  deck={deck}
                  busy={busy}
                  onRetry={() => void retryGeneration()}
                  onCreateNew={() => navigate("create")}
                />
              )
            ) : (
              !error && <p className="muted">Abriendo deck…</p>
            )}
          </>
        )}

        {view === "study" && deck && (
          <StudyView
            key={deck.id}
            deck={deck}
            onBack={() => {
              void refreshDeck(deck.id);
              navigate("deck");
            }}
            onCompleted={() => refreshDeck(deck.id)}
          />
        )}
      </main>

      <footer>
        <span>READ. LEARN. REMEMBER.</span>
        <span>Vokai</span>
      </footer>
    </div>
  );
}

function LibraryView({
  library,
  loading,
  error,
  onOpen,
  onStudy,
  onCreate,
  onDelete,
}: {
  library: DeckSummary[];
  loading: boolean;
  error: string;
  onOpen: (id: string) => void;
  onStudy: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "due" | "active" | "done">(
    "all",
  );
  const [confirmId, setConfirmId] = useState("");
  const [deleting, setDeleting] = useState("");

  const totalDue = library.reduce((sum, item) => sum + item.due, 0);
  const totalNew = library.reduce((sum, item) => sum + item.newCount, 0);

  const visible = library.filter((item) => {
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase().trim()) ||
      item.level.toLowerCase().includes(search.toLowerCase().trim());
    if (!matchesSearch) return false;
    if (filter === "due") return item.stage === "completed" && item.due > 0;
    if (filter === "active") return !isTerminalStage(item.stage);
    if (filter === "done") return item.stage === "completed" && item.due === 0;
    return true;
  });

  async function confirmDelete(id: string) {
    setDeleting(id);
    try {
      await onDelete(id);
      setConfirmId("");
    } finally {
      setDeleting("");
    }
  }

  return (
    <>
      <section className="intro">
        <div>
          <p className="eyebrow">INGLÉS PARA HISPANOHABLANTES</p>
          <h1>
            Tu biblioteca<span className="dot">.</span>
          </h1>
          <p className="lead">Convierte lo que lees en lo que aprendes.</p>
        </div>
        <div className="stats-group">
          <div className="stats">
            <strong>{totalNew}</strong>
            <span>nuevas</span>
          </div>
          <div className="stats">
            <strong>{totalDue}</strong>
            <span>por repasar</span>
          </div>
          <div className="stats">
            <strong>{library.length}</strong>
            <span>{library.length === 1 ? "deck" : "decks"}</span>
          </div>
        </div>
      </section>

      <section className="library">
        <div className="library-toolbar">
          <div className="search-field">
            <SearchIcon size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar deck por título o nivel…"
              aria-label="Buscar decks"
            />
          </div>
          <div className="filter-pills" role="group" aria-label="Filtrar decks">
            {(
              [
                ["all", "Todos"],
                ["due", "Con pendientes"],
                ["active", "En proceso"],
                ["done", "Al día"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`pill-btn ${filter === key ? "active" : ""}`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="muted">Abriendo biblioteca…</p>
        ) : visible.length ? (
          <div className="deck-list">
            {visible.map((item) => (
              <article className="deck-card" key={item.id}>
                <button
                  type="button"
                  className="deck-main-btn"
                  onClick={() => onOpen(item.id)}
                >
                  <span className="level">{item.level}</span>
                  <span className="deck-name">
                    <strong>{item.title}</strong>
                    <small>
                      {item.stage === "completed"
                        ? `${item.total} ${item.total === 1 ? "tarjeta" : "tarjetas"}`
                        : stages[item.stage]}
                    </small>
                  </span>
                </button>

                <div className="deck-counts">
                  {item.stage === "completed" ? (
                    <>
                      {item.newCount > 0 && (
                        <span className="pill pill-new">
                          {item.newCount}{" "}
                          {item.newCount === 1 ? "nueva" : "nuevas"}
                        </span>
                      )}
                      <span
                        className={`pill ${
                          item.due > 0 ? "pill-due" : "pill-verified"
                        }`}
                      >
                        {item.due > 0 ? `${item.due} por repasar` : "Al día"}
                      </span>
                    </>
                  ) : (
                    <span className="pill pill-estimate">
                      {stages[item.stage]}
                    </span>
                  )}
                </div>

                <div className="deck-actions">
                  {item.stage === "completed" && item.due > 0 && (
                    <button
                      type="button"
                      className="primary compact icon-btn"
                      onClick={() => onStudy(item.id)}
                    >
                      <span>Estudiar</span>
                      <ArrowRightIcon size={14} weight="bold" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary compact"
                    onClick={() => onOpen(item.id)}
                  >
                    {item.stage === "completed" ? "Abrir" : "Ver estado"}
                  </button>
                  {confirmId === item.id ? (
                    <div className="confirm-inline">
                      <button
                        type="button"
                        className="ghost-danger"
                        disabled={deleting === item.id}
                        onClick={() => void confirmDelete(item.id)}
                      >
                        {deleting === item.id ? "Borrando…" : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => setConfirmId("")}
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="icon-only"
                      aria-label={`Eliminar ${item.title}`}
                      title="Eliminar deck"
                      onClick={() => setConfirmId(item.id)}
                    >
                      <TrashIcon size={15} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : library.length ? (
          <div className="empty">
            <h3>Ningún deck coincide con ese filtro</h3>
            <p>Prueba otra búsqueda o cambia el estado del filtro.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
            >
              Mostrar todos
            </button>
          </div>
        ) : (
          !error && (
            <div className="empty">
              <h3>Empieza con algo que leíste</h3>
              <p>
                Pega un capítulo o artículo en inglés para preparar tus primeras
                tarjetas con audio, fonética e imagen conceptual.
              </p>
              <button type="button" className="primary" onClick={onCreate}>
                Crear mi primer deck
              </button>
            </div>
          )
        )}
      </section>
    </>
  );
}

function CreateForm({
  urlEnabled,
  busy,
  onSubmit,
  error,
  onBack,
}: {
  urlEnabled: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error: string;
  onBack: () => void;
}) {
  const [kind, setKind] = useState<"text" | "url">("text");
  const [count, setCount] = useState(8);

  return (
    <>
      <button type="button" className="back icon-btn" onClick={onBack}>
        <ArrowLeftIcon size={15} />
        <span>Biblioteca</span>
      </button>
      <section className="heading">
        <p className="eyebrow">MATERIAL DE ESTUDIO</p>
        <h1>
          Crear deck<span className="dot">.</span>
        </h1>
        <p className="lead">
          Introduce el texto o artículo y Vokai preparará las tarjetas listas
          para repasar.
        </p>
      </section>

      <form className="panel form" onSubmit={onSubmit}>
        <label>
          Título del deck
          <input
            name="title"
            placeholder="Ej. Capítulo 3 · La puerta del farol"
            maxLength={100}
            required
          />
        </label>

        {urlEnabled && (
          <div className="segmented" role="group" aria-label="Tipo de fuente">
            <input type="hidden" name="sourceKind" value={kind} />
            <button
              type="button"
              className={kind === "text" ? "seg-btn active" : "seg-btn"}
              aria-pressed={kind === "text"}
              onClick={() => setKind("text")}
            >
              Texto pegado
            </button>
            <button
              type="button"
              className={kind === "url" ? "seg-btn active" : "seg-btn"}
              aria-pressed={kind === "url"}
              onClick={() => setKind("url")}
            >
              URL de artículo público
            </button>
          </div>
        )}

        {kind === "text" ? (
          <label>
            Texto en inglés
            <textarea
              name="source"
              rows={7}
              placeholder="Pega aquí un párrafo, escena o capítulo en inglés…"
              minLength={20}
              maxLength={7000}
              required
            />
            <small>Entre 20 y 7.000 caracteres.</small>
          </label>
        ) : (
          <label>
            URL pública (HTTPS)
            <input
              name="source"
              type="url"
              placeholder="https://en.wikipedia.org/wiki/…"
              maxLength={2048}
              required
            />
            <small>
              Extrae el contenido principal sin scripts. Si el sitio requiere
              sesión o bloquea descargas, usa Texto pegado.
            </small>
          </label>
        )}

        <div className="form-grid">
          <label>
            Tu nivel de inglés
            <select name="level" defaultValue="B1">
              <option value="A1">A1 · Principiante</option>
              <option value="A2">A2 · Básico</option>
              <option value="B1">B1 · Intermedio</option>
              <option value="B2">B2 · Intermedio alto</option>
              <option value="C1">C1 · Avanzado</option>
              <option value="C2">C2 · Maestría</option>
            </select>
          </label>

          <label>
            Cantidad de tarjetas (1–12)
            <div className="count-picker">
              {[5, 8, 12].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`pill-btn ${count === preset ? "active" : ""}`}
                  onClick={() => setCount(preset)}
                >
                  {preset === 5
                    ? "5 · Rápido"
                    : preset === 8
                      ? "8 · Equilibrado"
                      : "12 · Capítulo"}
                </button>
              ))}
              <input
                name="count"
                type="number"
                min={1}
                max={12}
                value={count}
                onChange={(e) =>
                  setCount(
                    Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                  )
                }
                aria-label="Cantidad exacta de tarjetas"
                required
              />
            </div>
          </label>
        </div>

        <label>
          Acento y voz de pronunciación (Kokoro)
          <select name="voice" defaultValue="af_heart">
            <option value="af_heart">
              Estados Unidos (en-US) · Heart (femenina)
            </option>
            <option value="am_michael">
              Estados Unidos (en-US) · Michael (masculina)
            </option>
            <option value="bf_emma">
              Reino Unido (en-GB) · Emma (femenina)
            </option>
            <option value="bm_george">
              Reino Unido (en-GB) · George (masculina)
            </option>
          </select>
        </label>

        <details>
          <summary>Opciones avanzadas</summary>
          <div className="form-grid">
            <label>
              Velocidad de síntesis inicial
              <select name="speed" defaultValue="1">
                <option value="0.85">0,85× (más pausada)</option>
                <option value="1">1× (natural)</option>
                <option value="1.15">1,15× (ágil)</option>
              </select>
            </label>
            <div className="muted advanced-note">
              <small>
                El modelo de IA activo se configura en la pestaña Ajustes.
              </small>
            </div>
          </div>
        </details>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="primary icon-btn" disabled={busy}>
          <span>{busy ? "Iniciando generación…" : "Generar deck"}</span>
          <ArrowRightIcon size={16} weight="bold" />
        </button>
      </form>
    </>
  );
}

function GenerationView({
  deck,
  busy,
  onRetry,
  onCreateNew,
}: {
  deck: DeckDetail;
  busy: boolean;
  onRetry: () => void;
  onCreateNew: () => void;
}) {
  const currentStepIdx = WORKFLOW_STEPS.findIndex((s) => s.key === deck.stage);
  const metrics = deck.progress.metrics;
  const cardsDone =
    deck.progress.cardsCompleted ??
    metrics?.cardsCompleted ??
    deck.cards.length;
  const audiosDone =
    deck.progress.audiosGenerated ?? metrics?.audiosGenerated ?? 0;
  const imagesDone = deck.progress.imagesFound ?? metrics?.imagesFound ?? 0;
  const warnings = deck.progress.warnings ?? metrics?.warnings ?? [];

  return (
    <div className="gen-shell">
      <section className="panel" aria-live="polite">
        <p className="eyebrow">GENERACIÓN EN PROGRESO</p>
        <h1>{deck.title}</h1>
        <h2 className="gen-stage-title">{stages[deck.stage]}</h2>

        {deck.stage === "error" ? (
          <div className="form">
            <p className="alert" role="alert">
              {deck.error}
            </p>
            <div className="action-bar">
              <button
                type="button"
                className="primary icon-btn"
                disabled={busy}
                onClick={onRetry}
              >
                <RefreshIcon />
                <span>{busy ? "Reintentando…" : "Reintentar"}</span>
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
              aria-label="Progreso de tarjetas"
            />
            <div className="gen-counters">
              <div className="counter-box">
                <strong>{cardsDone}</strong>
                <span>tarjetas listas</span>
              </div>
              <div className="counter-box">
                <strong>{audiosDone}</strong>
                <span>audios Kokoro</span>
              </div>
              <div className="counter-box">
                <strong>{imagesDone}</strong>
                <span>imágenes</span>
              </div>
            </div>

            <ol className="stepper">
              {WORKFLOW_STEPS.map((step, idx) => {
                const done = currentStepIdx > idx;
                const active = currentStepIdx === idx;
                return (
                  <li
                    key={step.key}
                    className={
                      done ? "step done" : active ? "step active" : "step"
                    }
                  >
                    <span className="step-dot" aria-hidden="true">
                      {done ? <CheckIcon size={12} weight="bold" /> : idx + 1}
                    </span>
                    <span>{step.label}</span>
                  </li>
                );
              })}
            </ol>

            {metrics?.providerId && (
              <small className="muted">
                Proveedor: {metrics.providerId} · {metrics.model}
              </small>
            )}
          </>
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
                  {card.audio?.length ?? 0} audios ·{" "}
                  {card.imageStatus === "attached"
                    ? "con imagen"
                    : "solo texto"}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const difficultyLabels = { low: "Baja", medium: "Media", high: "Alta" };

function DeckView({
  deck,
  onStudy,
  onRefresh,
}: {
  deck: DeckDetail;
  onStudy: () => void;
  onRefresh: () => Promise<DeckDetail>;
}) {
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [frequency, setFrequency] = useState("");
  const [mediaFilter, setMediaFilter] = useState("");
  const [editing, setEditing] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [busyCardId, setBusyCardId] = useState("");
  const [error, setError] = useState("");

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
    if (mediaFilter === "no-image" && card.imageStatus === "attached")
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

  const metrics = deck.progress.metrics;

  return (
    <>
      <div className="intro detail-head">
        <div>
          <p className="eyebrow">
            NIVEL {deck.level} · {deck.total}{" "}
            {deck.total === 1 ? "TARJETA" : "TARJETAS"}
          </p>
          <h1>{deck.title}</h1>
          <div className="badge-row">
            {deck.newCount > 0 && (
              <span className="pill pill-new">{deck.newCount} nuevas</span>
            )}
            <span
              className={`pill ${deck.due > 0 ? "pill-due" : "pill-verified"}`}
            >
              {deck.due} por repasar
            </span>
            {deck.sourceUrl && (
              <a
                className="pill pill-link"
                href={deck.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Ver fuente ↗
              </a>
            )}
            {metrics?.totalMs && (
              <span className="pill">
                Generado en {(metrics.totalMs / 1000).toFixed(1)} s
                {metrics.providerId ? ` · ${metrics.providerId}` : ""}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="primary icon-btn"
          onClick={onStudy}
          disabled={!deck.due}
        >
          <span>{deck.due ? `Estudiar (${deck.due})` : "Sin pendientes"}</span>
          <ArrowRightIcon size={16} weight="bold" />
        </button>
      </div>

      <div className="filters">
        <label>
          Buscar
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Palabra, traducción o etiqueta"
          />
        </label>
        <label>
          Dificultad
          <select
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
          >
            <option value="">Todas</option>
            {Object.entries(difficultyLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Frecuencia
          <select
            value={frequency}
            onChange={(event) => setFrequency(event.target.value)}
          >
            <option value="">Todas</option>
            <option value="source">Verificada</option>
            <option value="estimate">Estimada</option>
            <option value="unknown">Sin datos</option>
          </select>
        </label>
        <label>
          Imagen
          <select
            value={mediaFilter}
            onChange={(event) => setMediaFilter(event.target.value)}
          >
            <option value="">Todas</option>
            <option value="with-image">Con imagen</option>
            <option value="no-image">Sin imagen</option>
          </select>
        </label>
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
            <div className="card-row-main">
              {card.image?.assetKey && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="card-thumb"
                  src={`/api/decks/${deck.id}/media/${card.image.assetKey}`}
                  alt={card.visual?.concept || card.image.title}
                />
              )}
              <div className="card-summary">
                <div className="card-title-line">
                  <h2 lang="en">{card.originalForm}</h2>
                  {card.lemma.toLowerCase() !==
                    card.originalForm.toLowerCase() && (
                    <span className="muted" lang="en">
                      ({card.lemma})
                    </span>
                  )}
                  <span className="pill">{card.partOfSpeech}</span>
                  {card.phonetics?.ipa && (
                    <span className="ipa-chip mono">{card.phonetics.ipa}</span>
                  )}
                  {card.phonetics && (
                    <span
                      className={`pill ${
                        card.phonetics.verification === "verified"
                          ? "pill-verified"
                          : "pill-estimate"
                      }`}
                    >
                      {card.phonetics.accent === "en-GB" ? "UK" : "US"} ·{" "}
                      {card.phonetics.verification === "verified"
                        ? "CMUdict"
                        : card.phonetics.verification === "estimated"
                          ? "Estimada"
                          : "Sin fuente"}
                    </span>
                  )}
                </div>
                <p className="card-translation">
                  <strong>{card.translation}</strong>{" "}
                  <span className="muted" lang="en">
                    · {card.gloss}
                  </span>
                </p>
                <p className="card-quote" lang="en">
                  «{card.evidence.text}»
                </p>
                <div className="card-quick-audio">
                  <AudioControl
                    deckId={deck.id}
                    card={card}
                    role="word"
                    text={card.originalForm}
                    label="Palabra"
                    compact
                  />
                  <AudioControl
                    deckId={deck.id}
                    card={card}
                    role="source"
                    text={card.evidence.text}
                    label="Oración"
                    compact
                  />
                </div>
                <small className="muted">
                  Dificultad {difficultyLabels[card.difficulty].toLowerCase()}{" "}
                  estimada · {card.audio?.length ?? 0} audios ·{" "}
                  {card.imageStatus === "attached"
                    ? `Imagen (${card.image?.license || "libre"})`
                    : "Sin imagen"}
                </small>
              </div>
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
                  ↑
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
                  ↓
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
                  <TrashIcon size={15} />
                </button>
              )}
            </div>
          </div>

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
