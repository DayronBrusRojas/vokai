"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  stages,
  type DeckDetail,
  type DeckSummary,
  type Rating,
  type StudyCard,
} from "../src/domain/decks";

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
  if (!response.ok)
    throw new Error(data.error || "La solicitud no se pudo completar.");
  return data;
}
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Ocurrió un error.";
const ready = (stage: DeckSummary["stage"]) =>
  stage === "completed" || stage === "error";

type View = "library" | "create" | "deck" | "study" | "settings";
type ProviderInfo = { id: string; model: string; connected: boolean };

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
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }, []);
  const refreshDeck = useCallback(async (id: string) => {
    const result = await request<DeckDetail>("/api/decks/" + id);
    setDeck(result);
    return result;
  }, []);

  useEffect(() => {
    if (view !== "library") return;
    const initial = setTimeout(() => {
      void refreshLibrary();
    }, 0);
    const timer = setInterval(() => {
      void refreshLibrary();
    }, 3000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [view, refreshLibrary]);

  useEffect(() => {
    if (view !== "deck" || !deckId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const result = await request<DeckDetail>("/api/decks/" + deckId);
        if (active) {
          setDeck(result);
          setError("");
          if (!ready(result.stage)) timer = setTimeout(tick, 1500);
        }
      } catch (failure) {
        if (active) {
          setError(message(failure));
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
  function openDeck(id: string) {
    setDeck(undefined);
    setDeckId(id);
    navigate("deck");
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const kind = fields.get("sourceKind");
    const source =
      kind === "url"
        ? { kind, url: fields.get("source") }
        : { kind: "text", text: fields.get("source") };
    try {
      const result = await request<{ id: string }>("/api/decks", "POST", {
        requestId: crypto.randomUUID(),
        title: fields.get("title"),
        source,
        level: fields.get("level"),
        maxCards: Number(fields.get("count")),
        voice: fields.get("voice"),
        speed: Number(fields.get("speed")),
      });
      openDeck(result.id);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  async function retry() {
    setBusy(true);
    try {
      await request("/api/decks/" + deckId, "PATCH", { action: "retry" });
      setError("");
      await refreshDeck(deckId);
      setPollVersion((version) => version + 1);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <header className="header">
        <div className="header-inner">
          <button className="logo" onClick={() => navigate("library")}>
            <span className="logo-mark" aria-hidden="true">
              V
            </span>{" "}
            vokai<span className="logo-dot">.</span>
          </button>
          <nav aria-label="Principal">
            <button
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
              className={view === "settings" ? "nav-active" : ""}
              onClick={() => navigate("settings")}
            >
              Ajustes
            </button>
          </nav>
          <button
            className="primary compact"
            onClick={() => navigate("create")}
          >
            ＋ Nuevo deck
          </button>
        </div>
      </header>
      <main>
        {view === "library" && (
          <>
            <section className="intro">
              <div>
                <p className="eyebrow">INGLÉS PARA HISPANOHABLANTES</p>
                <h1>
                  Tu biblioteca<span className="dot">.</span>
                </h1>
                <p className="lead">
                  Convierte lo que lees en lo que aprendes.
                </p>
              </div>
              <div className="stats">
                <strong>
                  {library.reduce((sum, item) => sum + item.due, 0)}
                </strong>
                <span>por repasar</span>
              </div>
            </section>
            <section className="library">
              <div className="section-title">
                <h2>Mis decks</h2>
                <span>
                  {library.length} {library.length === 1 ? "deck" : "decks"}
                </span>
              </div>
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              {loading ? (
                <p className="muted">Abriendo biblioteca…</p>
              ) : library.length ? (
                <div className="deck-list">
                  {library.map((item) => (
                    <button
                      className="deck-row"
                      key={item.id}
                      onClick={() => openDeck(item.id)}
                    >
                      <span className="level">{item.level}</span>
                      <span className="deck-name">
                        <strong>{item.title}</strong>
                        <small>
                          {item.stage === "completed"
                            ? item.total +
                              (item.total === 1 ? " tarjeta" : " tarjetas")
                            : stages[item.stage]}
                        </small>
                      </span>
                      <span className="due">
                        {item.stage === "completed"
                          ? item.due + " por repasar"
                          : ""}
                      </span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  ))}
                </div>
              ) : (
                !error && (
                  <div className="empty">
                    <h3>Empieza con algo que leíste</h3>
                    <p>
                      Pega un fragmento en inglés para crear tu primer deck.
                    </p>
                    <button
                      className="primary"
                      onClick={() => navigate("create")}
                    >
                      Crear mi primer deck
                    </button>
                  </div>
                )
              )}
            </section>
          </>
        )}
        {view === "create" && (
          <CreateForm
            urlEnabled={urlEnabled}
            busy={busy}
            onSubmit={create}
            error={error}
            onBack={() => navigate("library")}
          />
        )}
        {view === "settings" && <Settings />}
        {view === "deck" && (
          <>
            <button className="back" onClick={() => navigate("library")}>
              ← Biblioteca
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
                <section className="panel" aria-live="polite">
                  <p className="eyebrow">GENERACIÓN</p>
                  <h1>{deck.title}</h1>
                  <h2>{stages[deck.stage]}</h2>
                  {deck.stage === "error" ? (
                    <>
                      <p className="alert">{deck.error}</p>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => void retry()}
                      >
                        Reintentar
                      </button>
                    </>
                  ) : (
                    <>
                      <progress
                        value={
                          deck.progress.total ? deck.progress.done : undefined
                        }
                        max={deck.progress.total || 1}
                        aria-label="Progreso de tarjetas"
                      />
                      {deck.progress.total > 0 && (
                        <p className="muted">
                          {deck.progress.done} de {deck.progress.total} en esta
                          etapa
                        </p>
                      )}
                    </>
                  )}
                </section>
              )
            ) : (
              !error && <p>Abriendo deck…</p>
            )}
          </>
        )}
        {view === "study" && deck && (
          <Study key={deck.id} deck={deck} onBack={() => navigate("deck")} />
        )}
      </main>
      <footer>
        <span>READ. LEARN. REMEMBER.</span>
        <span>Vokai</span>
      </footer>
    </div>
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
  const [kind, setKind] = useState("text");
  return (
    <>
      <button className="back" onClick={onBack}>
        ← Biblioteca
      </button>
      <section className="heading">
        <p className="eyebrow">MATERIAL DE ESTUDIO</p>
        <h1>
          Crear deck<span className="dot">.</span>
        </h1>
      </section>
      <form className="panel form" onSubmit={onSubmit}>
        <label>
          Título
          <input
            name="title"
            placeholder="Por ejemplo, el capítulo de hoy"
            maxLength={100}
            required
          />
        </label>
        {urlEnabled && (
          <label>
            Origen
            <select
              name="sourceKind"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="text">Texto pegado</option>
              <option value="url">URL pública habilitada</option>
            </select>
          </label>
        )}
        {kind === "text" ? (
          <label>
            Texto en inglés
            <textarea
              name="source"
              rows={7}
              placeholder="Pega aquí un párrafo o fragmento en inglés…"
              minLength={20}
              maxLength={7000}
              required
            />
            <small>Entre 20 y 7.000 caracteres.</small>
          </label>
        ) : (
          <label>
            URL pública
            <input
              name="source"
              type="url"
              placeholder="https://…"
              maxLength={2048}
              required
            />
          </label>
        )}
        <div className="form-grid">
          <label>
            Nivel
            <select name="level" defaultValue="B1">
              {["A1", "A2", "B1", "B2", "C1", "C2"].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
          <label>
            Máximo de tarjetas
            <input
              name="count"
              type="number"
              min={1}
              max={12}
              defaultValue={3}
              required
            />
          </label>
        </div>
        <details>
          <summary>Preferencias de audio</summary>
          <div className="form-grid">
            <label>
              Voz
              <select name="voice">
                <option value="af_heart">Inglés estadounidense</option>
                <option value="bf_emma">Inglés británico</option>
              </select>
            </label>
            <label>
              Velocidad
              <select name="speed" defaultValue="1">
                <option value="0.8">0,8×</option>
                <option value="1">1×</option>
                <option value="1.2">1,2×</option>
              </select>
            </label>
          </div>
        </details>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Enviando…" : "Generar deck →"}
        </button>
      </form>
    </>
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
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const visible = deck.cards.filter(
    (card) =>
      (card.lemma + " " + card.translation)
        .toLowerCase()
        .includes(search.toLowerCase().trim()) &&
      (!difficulty || card.difficulty === difficulty) &&
      (!frequency || card.classification.frequency.origin === frequency),
  );
  async function save(event: FormEvent<HTMLFormElement>, card: StudyCard) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      await request("/api/decks/" + deck.id, "PATCH", {
        action: "edit",
        cardId: card.id,
        edit: {
          revision: card.revision,
          translation: fields.get("translation"),
          sourceTranslation: fields.get("sourceTranslation"),
          example: fields.get("example"),
          exampleTranslation: fields.get("exampleTranslation"),
        },
      });
      await onRefresh();
      setEditing("");
    } catch (failure) {
      setError(message(failure));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="intro detail-head">
        <div>
          <p className="eyebrow">
            NIVEL {deck.level} · {deck.total}{" "}
            {deck.total === 1 ? "TARJETA" : "TARJETAS"}
          </p>
          <h1>{deck.title}</h1>
          <p className="muted">
            {deck.due} por repasar{" "}
            {deck.sourceUrl && (
              <>
                {" "}
                ·{" "}
                <a href={deck.sourceUrl} target="_blank" rel="noreferrer">
                  Ver fuente
                </a>
              </>
            )}
          </p>
        </div>
        <button className="primary" onClick={onStudy} disabled={!deck.due}>
          Estudiar →
        </button>
      </div>
      <div className="filters">
        <label>
          Buscar
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Palabra o traducción"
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
      </div>
      {!visible.length && (
        <p className="muted">Ninguna tarjeta coincide con los filtros.</p>
      )}
      {visible.map((card) => (
        <article className="card-row" key={card.id}>
          <div>
            <h2 lang="en">{card.lemma}</h2>
            <p>{card.translation}</p>
            <small className="muted">
              Dificultad {difficultyLabels[card.difficulty].toLowerCase()}{" "}
              estimada ·{" "}
              {card.audioStatus === "ready"
                ? "3 audios"
                : card.audioStatus === "partial"
                  ? "Audio parcial"
                  : "Sin audio guardado"}{" "}
              · {card.imageStatus === "attached" ? "Con imagen" : "Sin imagen"}
            </small>
          </div>
          <button
            className="secondary"
            onClick={() => {
              setError("");
              setEditing(editing === card.id ? "" : card.id);
            }}
          >
            {editing === card.id ? "Cancelar" : "Editar"}
          </button>
          {editing === card.id && (
            <form
              className="form editor"
              onSubmit={(event) => void save(event, card)}
            >
              <label>
                Traducción
                <input
                  name="translation"
                  required
                  maxLength={500}
                  defaultValue={card.translation}
                />
              </label>
              <label>
                Traducción de la oración original
                <input
                  name="sourceTranslation"
                  required
                  maxLength={600}
                  defaultValue={card.evidence.translation}
                />
              </label>
              <label>
                Ejemplo en inglés
                <input
                  name="example"
                  required
                  maxLength={600}
                  defaultValue={card.examples[0].text}
                />
              </label>
              <label>
                Traducción del ejemplo
                <input
                  name="exampleTranslation"
                  required
                  maxLength={600}
                  defaultValue={card.examples[0].translation}
                />
              </label>
              {error && (
                <p role="alert" className="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={saving}>
                Guardar
              </button>
            </form>
          )}
        </article>
      ))}
    </>
  );
}

const ratings: [Rating, string][] = [
  ["again", "Otra vez"],
  ["hard", "Difícil"],
  ["good", "Bien"],
  ["easy", "Fácil"],
];
function Study({ deck, onBack }: { deck: DeckDetail; onBack: () => void }) {
  const remaining = deck.cards.filter((card) => deck.dueIds.includes(card.id));
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const previousRequest = useRef<{ eventId: string; rating: Rating } | null>(
    null,
  );
  const [retryRating, setRetryRating] = useState<Rating>();
  const card = remaining[index];

  async function rate(rating: Rating) {
    setPending(true);
    setError("");
    const action = previousRequest.current ?? {
      eventId: crypto.randomUUID(),
      rating,
    };
    previousRequest.current = action;
    try {
      await request("/api/decks/" + deck.id, "PATCH", {
        action: "review",
        cardId: card.id,
        ...action,
      });
      previousRequest.current = null;
      setRetryRating(undefined);
      setReveal(false);
      setIndex(index + 1);
    } catch (failure) {
      setRetryRating(action.rating);
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button className="back" onClick={onBack}>
        ← {deck.title}
      </button>
      {card ? (
        <section className="study panel" key={card.id}>
          <div className="study-meta">
            <span>REPASO</span>
            <span>
              {index + 1} / {remaining.length}
            </span>
          </div>
          <h1 lang="en">{card.originalForm}</h1>
          <blockquote lang="en">{card.evidence.text}</blockquote>
          <Audio
            deck={deck.id}
            card={card}
            role="word"
            text={card.originalForm}
            label="Palabra"
          />
          {!reveal ? (
            <button className="primary wide" onClick={() => setReveal(true)}>
              Mostrar respuesta
            </button>
          ) : (
            <div className="answer">
              <h2>{card.translation}</h2>
              <p lang="en">{card.gloss}</p>
              <p>{card.evidence.translation}</p>
              <Audio
                deck={deck.id}
                card={card}
                role="source"
                text={card.evidence.text}
                label="Oración original"
              />
              <p lang="en">
                <strong>{card.examples[0].text}</strong>
              </p>
              <p>{card.examples[0].translation}</p>
              <Audio
                deck={deck.id}
                card={card}
                role="example"
                text={card.examples[0].text}
                label="Ejemplo"
              />
              {card.image?.assetKey && (
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      "/api/decks/" + deck.id + "/media/" + card.image.assetKey
                    }
                    alt={card.visual?.concept || card.image.title}
                  />
                  <figcaption>
                    <a
                      href={card.image.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {card.image.creator} · {card.image.license}
                    </a>
                  </figcaption>
                </figure>
              )}
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              <div className="ratings">
                {ratings.map(([rating, label]) => (
                  <button
                    key={rating}
                    disabled={
                      pending || Boolean(retryRating && retryRating !== rating)
                    }
                    className={rating === "good" ? "primary" : "secondary"}
                    onClick={() => void rate(rating)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="panel empty">
          <h1>
            Repaso terminado<span className="dot">.</span>
          </h1>
          <p>
            {index}{" "}
            {index === 1 ? "tarjeta registrada." : "tarjetas registradas."}
          </p>
          <button className="primary" onClick={onBack}>
            Volver al deck
          </button>
        </section>
      )}
    </>
  );
}
function Audio({
  deck,
  card,
  role,
  text,
  label,
}: {
  deck: string;
  card: StudyCard;
  role: "word" | "source" | "example";
  text: string;
  label: string;
}) {
  const clip = card.audio?.find((item) => item.role === role);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  function speak() {
    if (!("speechSynthesis" in window)) {
      setNote("La voz del dispositivo no está disponible.");
      return;
    }
    const voice = speechSynthesis
      .getVoices()
      .find(
        (item) => item.lang.toLowerCase().startsWith("en") && item.localService,
      );
    if (!voice) {
      setNote("El dispositivo no tiene una voz local en inglés.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    setNote(
      "Voz local del dispositivo. Se lee sin los ajustes de pronunciación de Kokoro.",
    );
  }
  return (
    <div className="audio">
      {clip && !failed ? (
        <>
          <small>{label} · Kokoro</small>
          <audio
            aria-label={label}
            controls
            preload="none"
            src={"/api/decks/" + deck + "/media/" + clip.assetKey}
            onError={() => setFailed(true)}
          />
        </>
      ) : (
        <>
          <button className="secondary" onClick={speak}>
            Voz del dispositivo · {label.toLowerCase()}
          </button>
          {note && <small role="status">{note}</small>}
        </>
      )}
    </div>
  );
}

function Settings() {
  const [provider, setProvider] = useState<ProviderInfo>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function check() {
    setBusy(true);
    setError("");
    try {
      setProvider(await request("/api/provider"));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="heading">
        <p className="eyebrow">PREFERENCIAS</p>
        <h1>
          Ajustes<span className="dot">.</span>
        </h1>
      </section>
      <section className="panel form">
        <h2>Proveedor de IA</h2>
        <p>llama.cpp local · vocabulario y salida estructurada</p>
        {provider && (
          <p role="status">
            {provider.connected ? "Conectado" : "Sin conexión"} ·{" "}
            {provider.model}
          </p>
        )}
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void check()}
        >
          {busy ? "Comprobando…" : "Comprobar conexión"}
        </button>
        <small>El proveedor y el modelo se configuran en el servidor.</small>
      </section>
    </>
  );
}
