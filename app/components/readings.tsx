"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
} from "react";
import { analysisStages } from "../../src/domain/document";
import {
  maxReadingCharacters,
  readingWords,
  type ReadingLocation,
  type ReaderLookupOutcome,
  type ReadingSummary,
  type ReadingTerm,
  type ReadingView,
} from "../../src/domain/reading";
import { preliminaryGloss } from "../../src/domain/reader-lexicon";
import type { DeckSummary } from "../../src/domain/decks";
import { loadAudioSettings } from "./maze-options";
import { GRAMMAR_ES } from "../../src/domain/learning-labels";

import { DeckSelect } from "./deck-select";
import { LearningSwitch } from "./learning-controls";
import { ReadingFilePicker } from "./reading-file-picker";

type ReadingMode = "url" | "text" | "file";
const locationKey = (location: ReadingLocation) =>
  `${location.chapter}:${location.paragraph}:${location.start}:${location.end}`;
const termKey = (term: ReadingTerm) => locationKey(term);

function startLookupMeasurement(endpoint: string) {
  const started = performance.now();
  const eventId = crypto.randomUUID();
  return (outcome: ReaderLookupOutcome, agentRequested: boolean) => {
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        action: "lookup-metric",
        eventId,
        outcome,
        agentRequested,
        durationMs: Math.min(600_000, Math.round(performance.now() - started)),
      }),
    }).catch(() => {});
  };
}
const readingStages = {
  ...analysisStages,
  classifying: "Limpiando elementos ajenos",
  language: "Organizando párrafos",
  preview: "Preparando el lector",
};

async function api<T>(
  path: string,
  body?: object | FormData,
  method = "POST",
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    signal,
    ...(body
      ? {
          method,
          body: body instanceof FormData ? body : JSON.stringify(body),
          headers:
            body instanceof FormData
              ? undefined
              : { "Content-Type": "application/json" },
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(data.error || "La lectura no está disponible."),
      {
        status: response.status,
        agentRequested: data.agentRequested === true,
      },
    );
  return data;
}

function useReadingList(openId = "") {
  const [items, setItems] = useState<ReadingSummary[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (openId) return;
    let active = true;
    void api<ReadingSummary[]>("/api/readings")
      .then((r) => {
        if (active) setItems(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [openId]);
  return { items, error };
}

export function ReadingStatistics() {
  const { items, error } = useReadingList();
  return (
    <section className="panel reading-stats">
      <h2>Lectura y vocabulario</h2>
      {error && <p role="alert">{error}</p>}
      {items
        ?.filter((r) => r.metadata)
        .map((r) => (
          <details key={r.id}>
            <summary>{r.title}</summary>
            <dl className="learning-metrics">
              <div>
                <dt>Ocurrencias</dt>
                <dd>{r.metadata?.words}</dd>
              </div>
              <div>
                <dt>Formas diferentes</dt>
                <dd>{r.metadata?.uniqueWords}</dd>
              </div>
              <div>
                <dt>Consultas resueltas por ubicación</dt>
                <dd>{r.consulted}</dd>
              </div>
              <div>
                <dt>Sentidos conocidos</dt>
                <dd>{r.known}</dd>
              </div>
              <div>
                <dt>Sentidos guardados</dt>
                <dd>{r.saved}</dd>
              </div>
              <div>
                <dt>Ocurrencias sin clasificar</dt>
                <dd>{r.unclassified}</dd>
              </div>
              <div>
                <dt>Progreso de lectura</dt>
                <dd>{Math.round(r.position.fraction * 100)} %</dd>
              </div>
              <div>
                <dt>Tiempo con actividad</dt>
                <dd>{Math.round(r.activeMs / 60000)} min</dd>
              </div>
              <div>
                <dt>Tarjetas de esta lectura</dt>
                <dd>{r.generated}</dd>
              </div>
            </dl>
          </details>
        ))}
      {items && !items.some((r) => r.metadata) && (
        <p className="muted">
          Tus lecturas aparecerán aquí después de importarlas.
        </p>
      )}
    </section>
  );
}

export function ReadingWorkspace({
  urlEnabled,
  initialImport,
  initialReading,
  initialPassage,
  decks,
  onDeck,
}: {
  urlEnabled: boolean;
  initialImport?: boolean;
  initialReading?: string;
  initialPassage?: ReadingLocation;
  decks: DeckSummary[];
  onDeck: (id: string) => void;
}) {
  const [duplicate, setDuplicate] = useState<string>();
  const [url, setUrl] = useState("");
  const [importing, setImporting] = useState(Boolean(initialImport));
  const [mode, setMode] = useState<ReadingMode>(urlEnabled ? "url" : "text");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState(initialReading ?? "");
  const [chapter, setChapter] = useState(initialPassage?.chapter);
  const [view, setView] = useState<ReadingView>();
  const [passage, setPassage] = useState(initialPassage);
  const [chapterBusy, setChapterBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [autoPlayAudio, setAutoPlayAudio] = useState(false);
  const options = useReadingList(id);
  useEffect(() => {
    if (!id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const detail = await api<ReadingView>(
          `/api/readings/${id}${chapter === undefined ? "" : `?chapter=${chapter}`}`,
        );
        if (!active) return;
        const targetIndex = chapter ?? detail.position.chapter;
        const targetMeta = detail.chapters[targetIndex];
        if (
          targetMeta &&
          targetMeta.loaded === false &&
          targetMeta.url &&
          (!detail.chapter || !detail.chapter.paragraphs.length)
        ) {
          setChapterBusy(true);
          try {
            await api(`/api/readings/${id}/chapters`, {
              action: "load",
              chapterIndex: targetIndex,
            });
            if (!active) return;
            const refreshed = await api<ReadingView>(
              `/api/readings/${id}?chapter=${targetIndex}`,
            );
            if (!active) return;
            setView(refreshed);
          } catch (loadErr) {
            if (active) setError((loadErr as Error).message);
          } finally {
            if (active) setChapterBusy(false);
          }
          return;
        }
        setView(detail);
        if (detail.stage && detail.stage !== "done" && !detail.error)
          timer = setTimeout(() => void read(), 900);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    }
    void read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, chapter, reloadTick]);

  function open(reading: string) {
    setDuplicate(undefined);
    setPassage(undefined);
    setChapter(undefined);
    setView(undefined);
    setId(reading);
    setError("");
    setImporting(false);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    if (
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "copy"
    )
      data.set("copy", "yes");
    if (mode === "file" && !(data.get("file") as File | null)?.size) {
      setBusy(false);
      setError("Elige un archivo para importar.");
      return;
    }
    try {
      const result = await api<{ id: string; duplicate?: boolean }>(
        "/api/readings",
        mode === "file"
          ? data
          : {
              kind: mode,
              url: data.get("url"),
              title: data.get("title"),
              text: data.get("text"),
            },
      );
      if (result.duplicate) setDuplicate(result.id);
      else open(result.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (id) {
    const ready = view?.chapter && view.chapter.loaded !== false;
    if (ready && view)
      return (
        <ReadingPage
          key={`${id}:${chapter ?? view.position.chapter}:${view.chapters.length}`}
          reading={view}
          chapter={chapter ?? view.position.chapter}
          decks={decks}
          passage={passage}
          autoPlayAudio={autoPlayAudio}
          onAutoPlayHandled={() => setAutoPlayAudio(false)}
          onChapter={(number, location, keepAudio = false) => {
            setAutoPlayAudio(keepAudio);
            setPassage(location);
            setView(undefined);
            setChapter(number);
            window.scrollTo(0, 0);
          }}
          onRefresh={() => setReloadTick((n) => n + 1)}
          onBack={() => {
            setAutoPlayAudio(false);
            setId("");
            setView(undefined);
            setImporting(false);
          }}
          onDeck={onDeck}
        />
      );
    return (
      <section className="reading-library">
        <button
          className="secondary"
          onClick={() => {
            setId("");
            setError("");
          }}
        >
          Volver a lecturas
        </button>
        <h1>
          {chapterBusy
            ? "Descargando capítulo…"
            : view?.title || "Preparando la lectura"}
        </h1>
        {error || view?.error ? (
          <>
            <p className="alert" role="alert">
              {error || view?.error}
            </p>
            <button
              className="primary"
              onClick={() => {
                setId("");
                setError("");
                setImporting(true);
                setMode("text");
              }}
            >
              Pegar el texto
            </button>
            {view?.sourceUrl && urlEnabled && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setUrl(view.sourceUrl!);
                  setId("");
                  setError("");
                  setImporting(true);
                  setMode("url");
                }}
              >
                Revisar enlace
              </button>
            )}
          </>
        ) : (
          <>
            <p role="status">
              {view?.stage ? readingStages[view.stage] : "Abriendo la lectura…"}
            </p>
            <progress aria-label="Progreso de la importación" />
          </>
        )}
      </section>
    );
  }
  return (
    <section className="reading-library">
      <header className="reading-library-head">
        <div>
          <h1>Lecturas</h1>
        </div>
        {!importing && (
          <button className="primary" onClick={() => setImporting(true)}>
            Importar lectura
          </button>
        )}
      </header>
      {importing && (
        <form className="panel form reader-import" onSubmit={submit}>
          <h2>Importar lectura</h2>
          <div
            className="segmented source-segment"
            role="group"
            aria-label="Formato de importación"
          >
            {(
              (urlEnabled
                ? ["url", "text", "file"]
                : ["text", "file"]) as ReadingMode[]
            ).map((option) => (
              <button
                type="button"
                className={mode === option ? "seg-btn active" : "seg-btn"}
                disabled={busy}
                aria-pressed={mode === option}
                key={option}
                onClick={() => {
                  setMode(option);
                  setDuplicate(undefined);
                  setError("");
                }}
              >
                {
                  { url: "Página web", text: "Texto pegado", file: "Archivo" }[
                    option
                  ]
                }
              </button>
            ))}
          </div>
          {mode === "url" ? (
            <label>
              Enlace de la novela o capítulo
              <input
                name="url"
                type="url"
                placeholder="https://… (índice de capítulos o cualquier capítulo)"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                required
              />
              <small className="muted">
                Si pegas el índice de una novela o un capítulo con «Siguiente»,
                Vokai detecta los capítulos automáticamente para avanzar con un
                clic.
              </small>
            </label>
          ) : mode === "text" ? (
            <>
              <label>
                Título
                <input name="title" maxLength={200} required />
              </label>
              <label>
                Texto original
                <textarea
                  name="text"
                  rows={7}
                  minLength={20}
                  maxLength={maxReadingCharacters}
                  required
                />
              </label>
            </>
          ) : (
            <>
              <ReadingFilePicker
                disabled={busy}
                onSelectionChange={() => {
                  setDuplicate(undefined);
                  setError("");
                }}
              />
              <details className="reader-import-title">
                <summary>Cambiar título</summary>
                <label>
                  Título opcional
                  <input name="title" maxLength={200} />
                </label>
              </details>
            </>
          )}
          {duplicate && (
            <p role="status">Este archivo ya está en tus lecturas.</p>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className="learning-actions">
            {duplicate ? (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => open(duplicate)}
                >
                  Abrir lectura existente
                </button>
                <button
                  type="submit"
                  className="secondary"
                  value="copy"
                  disabled={busy}
                >
                  {busy ? "Importando…" : "Importar copia"}
                </button>
              </>
            ) : (
              <button className="primary" disabled={busy}>
                {busy ? "Importando…" : "Abrir en el lector"}
              </button>
            )}
            {busy && <progress aria-label="Importando lectura" />}
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setDuplicate(undefined);
                setImporting(false);
              }}
            >
              Cerrar
            </button>
          </div>
        </form>
      )}
      {options.error && (
        <p className="alert" role="alert">
          {options.error}
        </p>
      )}
      {options.items?.length ? (
        <ul className="reading-list">
          {options.items.map((r, index) => (
            <li key={r.id}>
              <button
                type="button"
                className="reading-list-button reading-book"
                onClick={() => open(r.id)}
              >
                <span
                  className="reading-book-cover"
                  data-palette={index % 3}
                  aria-hidden="true"
                >
                  {r.title.trim().match(/\p{L}/u)?.[0]?.toUpperCase() || "V"}
                </span>
                <span className="reading-book-info">
                  <strong>{r.title}</strong>
                  <small>
                    {r.author ? `${r.author} · ` : ""}
                    {r.metadata
                      ? `${Math.round(r.position.fraction * 100)} % leído · ${r.saved} selecciones`
                      : r.error
                        ? "Importación no disponible"
                        : "Importación en curso"}
                  </small>
                  {r.metadata && (
                    <progress
                      max={1}
                      value={r.position.fraction}
                      aria-label="Progreso de lectura"
                    />
                  )}
                  {r.deckId && <small>Mazo asociado</small>}
                  {r.lastReadAt && (
                    <small>
                      Leída el{" "}
                      {new Date(r.lastReadAt).toLocaleDateString("es", {
                        dateStyle: "medium",
                      })}
                    </small>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !importing && (
          <p className="muted">
            {options.items ? "Aún no hay lecturas." : "Cargando lecturas…"}
          </p>
        )
      )}
    </section>
  );
}

type Panel = {
  where: ReadingLocation;
  form: string;
  rect: DOMRect;
  term?: ReadingTerm;
  error?: string;
  busy: boolean;
  sentenceTranslation?: string | null;
  specific?: boolean;
};
type ReaderTheme = "papel" | "claro" | "sepia" | "noche" | "oled";
type ReaderFontFamily = "serif" | "literaria" | "sans" | "legible" | "mono";
type ReaderWidth = "narrow" | "normal" | "wide";
type ReaderAlign = "left" | "justify";

const READER_THEMES: {
  id: ReaderTheme;
  label: string;
  bg: string;
  fg: string;
}[] = [
  { id: "papel", label: "Papel", bg: "#f7f2e7", fg: "#243e31" },
  { id: "claro", label: "Claro", bg: "#ffffff", fg: "#1c1e21" },
  { id: "sepia", label: "Sepia", bg: "#efe4ce", fg: "#3b2f21" },
  { id: "noche", label: "Noche", bg: "#1b1d21", fg: "#dcd9d0" },
  { id: "oled", label: "OLED", bg: "#000000", fg: "#cfccc4" },
];

const READER_FONTS: { id: ReaderFontFamily; label: string; css: string }[] = [
  { id: "serif", label: "Editorial", css: "var(--font-serif), Georgia, serif" },
  {
    id: "literaria",
    label: "Literaria",
    css: "var(--font-literary), Georgia, serif",
  },
  {
    id: "sans",
    label: "Moderna",
    css: "var(--font-sans), system-ui, sans-serif",
  },
  {
    id: "legible",
    label: "Legible",
    css: "var(--font-legible), system-ui, sans-serif",
  },
  { id: "mono", label: "Mono", css: "var(--font-mono), monospace" },
];

const READER_WIDTHS: Record<ReaderWidth, string> = {
  narrow: "34rem",
  normal: "43rem",
  wide: "54rem",
};

const readerSettings = {
  theme: "papel" as ReaderTheme,
  fontFamily: "serif" as ReaderFontFamily,
  font: 21,
  spacing: 1.75,
  width: "normal" as ReaderWidth,
  align: "left" as ReaderAlign,
  brightness: 100,
  warmth: 0,
  highlights: true,
  upcomingTranslations: true,
};

const AUDIOBOOK_VOICES_ES = [
  { id: "ef_dora", label: "Dora · Español (femenina)" },
  { id: "em_alex", label: "Alex · Español (masculina)" },
  { id: "em_santa", label: "Santa · Español (narrador)" },
] as const;

const AUDIOBOOK_VOICES_EN = [
  { id: "af_heart", label: "Heart · EE. UU. (femenina)" },
  { id: "am_michael", label: "Michael · EE. UU. (masculina)" },
  { id: "bf_emma", label: "Emma · Reino Unido (femenina)" },
  { id: "bm_george", label: "George · Reino Unido (masculina)" },
] as const;

type AudiobookSettings = {
  lang: "es" | "en";
  voiceEs: "ef_dora" | "em_alex" | "em_santa";
  voiceEn: "af_heart" | "am_michael" | "bf_emma" | "bm_george";
  speed: number;
  showCaption: boolean;
  autoNextChapter: boolean;
};

const defaultAudiobookSettings: AudiobookSettings = {
  lang: "es",
  voiceEs: "ef_dora",
  voiceEn: "af_heart",
  speed: 1,
  showCaption: true,
  autoNextChapter: true,
};

function ReadingPage({
  reading,
  chapter,
  decks,
  onChapter,
  onRefresh,
  onBack,
  onDeck,
  passage,
  autoPlayAudio,
  onAutoPlayHandled,
}: {
  reading: ReadingView;
  chapter: number;
  decks: DeckSummary[];
  onChapter: (
    n: number,
    location?: ReadingLocation,
    keepAudio?: boolean,
  ) => void;
  onRefresh: () => void;
  onBack: () => void;
  onDeck: (id: string) => void;
  passage?: ReadingLocation;
  autoPlayAudio?: boolean;
  onAutoPlayHandled?: () => void;
}) {
  const [settings, setSettings] = useState(() => {
    try {
      return {
        ...readerSettings,
        ...JSON.parse(localStorage.getItem("vokai-reader-settings") ?? "{}"),
      } as typeof readerSettings;
    } catch {
      return readerSettings;
    }
  });
  const [focus, setFocus] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [discoveringToc, setDiscoveringToc] = useState(false);
  const readerRoot = useRef<HTMLDivElement>(null);
  const prefetchedNext = useRef(false);

  // Spanish / English Audiobook player state
  const [audioSettings, setAudioSettings] = useState<AudiobookSettings>(() => {
    try {
      return {
        ...defaultAudiobookSettings,
        ...JSON.parse(localStorage.getItem("vokai-audiobook-settings") ?? "{}"),
      };
    } catch {
      return defaultAudiobookSettings;
    }
  });
  const [showAudioBar, setShowAudioBar] = useState(Boolean(autoPlayAudio));
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioParagraph, setAudioParagraph] = useState<number | null>(null);
  const [audioCaption, setAudioCaption] = useState<string>("");
  const [audioError, setAudioError] = useState<string>("");
  const audiobookEl = useRef<HTMLAudioElement | null>(null);
  const audiobookAbort = useRef<AbortController | null>(null);
  const audiobookRunId = useRef(0);
  const audiobookMetaCache = useRef(
    new Map<string, { audioUrl: string; spanishText: string | null }>(),
  );
  const [terms, setTerms] = useState(reading.terms);
  const selectedTerms = new Map<string, ReadingTerm>();
  for (const term of terms) {
    const key = term.senseKey ?? term.id;
    if (!selectedTerms.has(key) || term.savedOccurrence)
      selectedTerms.set(key, term);
  }
  const saved = [...selectedTerms.values()].filter(
    (term) => term.status === "saved" || term.status === "learning",
  );
  const known = [...selectedTerms.values()].filter(
    (term) => term.status === "known",
  );
  const [target, setTarget] = useState(reading.deckId ?? "");
  const [wordSearch, setWordSearch] = useState("");
  const [wordFilter, setWordFilter] = useState<
    "saved" | "known" | "pending" | "deck"
  >("saved");
  const [panel, setPanel] = useState<Panel>();
  const [notice, setNotice] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [progress, setProgress] = useState(reading.position.fraction);
  const [visibleParagraph, setVisibleParagraph] = useState(
    reading.position.chapter === chapter ? reading.position.paragraph : 0,
  );
  const [translated, setTranslated] = useState<{
    prepared: number;
    total: number;
  }>();
  const foregroundLookup = useRef(false);
  const article = useRef<HTMLElement>(null);
  const lookupTrigger = useRef<HTMLButtonElement>(null);
  const lookupHeading = useRef<HTMLHeadingElement>(null);
  const lookupCard = useRef<HTMLElement>(null);
  const lookupVersion = useRef(0);
  const lookupRequest = useRef<AbortController>(null);
  const prefetchCooldown = useRef(0);
  const [translationUsage, setTranslationUsage] = useState<{
    cacheHits: number;
    joinedLookups: number;
    executions: number;
    prepared: number;
    model: string | null;
  }>();
  const requestIds = useRef(new Map<string, string>());
  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef(new Map<string, ReadingTerm>());
  const anchor = useRef<ReadingLocation>(null);
  const endpoint = `/api/readings/${reading.id}`;
  const vocabulary = `${endpoint}/vocabulary`;
  const before = reading.chapters
    .slice(0, chapter)
    .reduce((sum, c) => sum + c.count, 0);
  const total = reading.chapters.reduce((sum, c) => sum + c.count, 0);
  const paragraphs = reading.chapter!.paragraphs;
  const chapterProgress = Math.max(
    0,
    Math.min(1, (progress * total - before) / Math.max(1, paragraphs.length)),
  );
  const savedCount = saved.length;
  const linkedDeck = reading.linkedDecks.find((deck) => deck.id === target);
  const targetName =
    linkedDeck?.title ?? decks.find((deck) => deck.id === target)?.title;
  const pendingWords = saved.filter((term) => !term.deckIds?.includes(target));
  const filteredWords = (
    wordFilter === "known"
      ? known
      : wordFilter === "pending"
        ? pendingWords
        : wordFilter === "deck"
          ? saved.filter((term) => term.deckIds?.length)
          : saved
  ).filter((term) =>
    [
      term.form,
      term.resolution?.lemma,
      term.meaning ?? term.resolution?.meaning,
    ].some((value) =>
      value
        ?.toLocaleLowerCase()
        .includes(wordSearch.trim().toLocaleLowerCase()),
    ),
  );

  useEffect(() => {
    if (!showDetails) return;
    const request = new AbortController();
    void api<NonNullable<typeof translationUsage>>(
      `${endpoint}/translation`,
      undefined,
      "GET",
      request.signal,
    )
      .then(setTranslationUsage)
      .catch(() => {});
    return () => request.abort();
  }, [endpoint, showDetails]);

  useEffect(() => {
    if (!showWords || !savedCount) return;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      try {
        const statuses = await api<
          { id: string; prepared: boolean; audio: boolean }[]
        >(`${vocabulary}?preparation`, undefined, "GET", controller.signal);
        const byId = new Map(statuses.map((status) => [status.id, status]));
        if (!controller.signal.aborted)
          setTerms((current) =>
            current.map((term) => {
              const status = byId.get(term.id);
              return status
                ? { ...term, prepared: status.prepared, audio: status.audio }
                : term;
            }),
          );
      } catch {
        // Saved vocabulary remains usable while status refresh is unavailable.
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [savedCount, showWords, vocabulary]);

  const close = useCallback(() => {
    lookupVersion.current++;
    lookupRequest.current?.abort();
    audio.current?.pause();
    foregroundLookup.current = false;
    setPanel(undefined);
    if (
      lookupHeading.current
        ?.closest("[role=dialog]")
        ?.contains(document.activeElement)
    ) {
      lookupTrigger.current?.focus({ preventScroll: true });
    }
  }, []);
  const panelLocation = panel ? locationKey(panel.where) : "";
  useEffect(() => {
    if (panelLocation && lookupTrigger.current?.matches(":focus-visible"))
      lookupHeading.current?.focus({ preventScroll: true });
  }, [panelLocation]);
  useEffect(() => {
    if (!panelLocation) return;
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !lookupCard.current?.contains(event.target) &&
        !lookupTrigger.current?.contains(event.target)
      )
        close();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [panelLocation, close]);
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [close]);

  useEffect(() => {
    if (!settings.upcomingTranslations) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let runs = 0;
    function schedule(delay: number) {
      clearTimeout(timer);
      if (!document.hidden && runs < 2)
        timer = setTimeout(() => void prepare(), delay);
    }
    async function prepare() {
      if (document.hidden || Date.now() < prefetchCooldown.current) return;
      if (foregroundLookup.current) {
        schedule(600);
        return;
      }
      const request = new AbortController();
      controller = request;
      runs++;
      try {
        const state = await api<{
          prepared: number;
          total: number;
          added: number;
          pending: boolean;
        }>(
          `${endpoint}/translation`,
          { chapter, paragraph: visibleParagraph },
          "POST",
          request.signal,
        );
        if (request.signal.aborted) return;
        setTranslated(state);
        if (state.added || state.pending) schedule(state.pending ? 2500 : 900);
      } catch (error) {
        if ((error as { status?: number }).status === 429)
          prefetchCooldown.current = Date.now() + 300_000;
        // Background translation can resume from the next reading position.
      }
    }
    function visibility() {
      controller?.abort();
      schedule(700);
    }
    schedule(750);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller?.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [chapter, endpoint, settings.upcomingTranslations, visibleParagraph]);

  useEffect(() => {
    const root = article.current;
    if (!root) return;
    const initial =
      passage?.paragraph ??
      (reading.position.chapter === chapter ? reading.position.paragraph : 0);
    const initialOffset =
      passage?.start ??
      (reading.position.chapter === chapter ? reading.position.offset : 0);
    const start = root.querySelector<HTMLElement>(
      `[data-paragraph="${initial}"]`,
    );
    const raf = requestAnimationFrame(() => {
      if (reading.position.chapter !== chapter) {
        const fraction = (before + initial) / Math.max(1, total);
        setProgress(fraction);
        savePosition(initial, initialOffset, fraction);
      }
      if (!initial && !initialOffset && !passage) return;
      const token = initialOffset
        ? [
            ...(start?.querySelectorAll<HTMLElement>("button[data-start]") ??
              []),
          ].findLast((node) => Number(node.dataset.start) <= initialOffset)
        : undefined;
      (token ?? start)?.scrollIntoView({ block: passage ? "center" : "start" });
      if (passage)
        (token ?? start?.querySelector("button"))?.focus({
          preventScroll: true,
        });
    });
    let timer: ReturnType<typeof setTimeout>;
    let version = Math.max(Date.now(), reading.position.version);
    let lastEvent = 0;
    let lastSave = 0;
    let previous = "";
    function persist(flush = false) {
      if (!root || (!lastEvent && !flush)) return;
      const visible = [
        ...root.querySelectorAll<HTMLElement>("[data-paragraph]"),
      ];
      const reachedEnd =
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 12;
      const paragraph =
        (reachedEnd
          ? visible.at(-1)
          : visible.find((el) => el.getBoundingClientRect().bottom > 145)) ??
        visible.at(-1);
      if (!paragraph) return;
      const number = Number(paragraph.dataset.paragraph);
      const word = [
        ...paragraph.querySelectorAll<HTMLElement>("button[data-start]"),
      ].find((el) => el.getBoundingClientRect().bottom > 145);
      const offset = Number(word?.dataset.start ?? 0);
      const fraction = Math.min(
        1,
        (before +
          number +
          (reachedEnd
            ? 1
            : offset / Math.max(1, paragraph.textContent?.length ?? 1))) /
          Math.max(1, total),
      );
      if (!flush) {
        setProgress(fraction);
        setVisibleParagraph((current) =>
          Math.abs(current - number) >= 5 ? number : current,
        );
      }
      savePosition(number, offset, fraction);
    }
    function savePosition(number: number, offset: number, fraction: number) {
      const key = `${number}:${offset}:${fraction}`;
      if (previous === key) return;
      previous = key;
      const now = Date.now();
      const activeMs =
        lastSave && lastEvent && now - lastEvent < 60000 && !document.hidden
          ? Math.min(60000, now - lastSave)
          : 0;
      lastSave = now;
      version = Math.max(now, version + 1);
      void fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapter,
          paragraph: number,
          offset,
          fraction,
          version,
          activeMs,
        }),
        keepalive: true,
      }).catch(() => {
        previous = "";
      });
    }
    const onScroll = () => {
      lastEvent = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => persist(), 500);
    };
    const onHide = () => {
      if (lastEvent) persist(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
      onHide();
      lookupRequest.current?.abort();
      audio.current?.pause();
    };
  }, [
    before,
    chapter,
    endpoint,
    reading.position.chapter,
    reading.position.offset,
    passage,
    reading.position.paragraph,
    reading.position.version,
    total,
  ]);

  async function lookup(
    where: ReadingLocation,
    form: string,
    rect: DOMRect,
    specific = false,
  ) {
    const measure = startLookupMeasurement(vocabulary);
    let agentRequested = false;
    let outcome: ReaderLookupOutcome = "unavailable";
    const version = ++lookupVersion.current;
    lookupRequest.current?.abort();
    audio.current?.pause();
    const key = locationKey(where);
    const found = cache.current.get(key);
    if (found) {
      foregroundLookup.current = false;
      setPanel({ where, form, rect, busy: false, term: found });
      outcome = "cached_meaning";
      measure(outcome, agentRequested);
      return;
    }
    const request = new AbortController();
    lookupRequest.current = request;
    foregroundLookup.current = true;
    setPanel({ where, form, rect, busy: true, specific });
    try {
      for (let i = 0; i < 30; i++) {
        const data = await api<
          (
            | ReadingTerm
            | { pending: true }
            | { sentenceTranslation: string | null }
          ) & { agentRequested?: boolean; lookupOutcome?: ReaderLookupOutcome }
        >(
          vocabulary,
          {
            action: "lookup",
            specific,
            ...where,
          },
          "POST",
          request.signal,
        );
        agentRequested ||= Boolean(data.agentRequested);
        if (version !== lookupVersion.current) return;
        if ("id" in data) {
          outcome = data.lookupOutcome ?? "cached_meaning";
          cache.current.set(key, data);
          setPanel({ where, form, rect, busy: false, term: data });
          return;
        }
        if ("sentenceTranslation" in data) {
          outcome = data.sentenceTranslation ? "sentence_only" : "unavailable";
          setPanel({
            where,
            form,
            rect,
            busy: false,
            sentenceTranslation: data.sentenceTranslation,
          });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
      throw new Error(
        "La consulta sigue en curso. Puedes reabrirla en un momento.",
      );
    } catch (e) {
      agentRequested ||=
        (e as { agentRequested?: boolean }).agentRequested === true;
      if (version === lookupVersion.current)
        setPanel({
          where,
          form,
          rect,
          busy: false,
          specific,
          error: (e as Error).message,
        });
    } finally {
      if (request.signal.aborted) outcome = "abandoned";
      measure(outcome, agentRequested);
      if (version === lookupVersion.current) foregroundLookup.current = false;
    }
  }

  function select(
    event: MouseEvent<HTMLButtonElement>,
    p: number,
    word: ReturnType<typeof readingWords>[number],
  ) {
    if (window.getSelection()?.toString().trim()) return;
    lookupTrigger.current = event.currentTarget;
    const last = anchor.current;
    const here = { chapter, paragraph: p, start: word.start, end: word.end };
    const where =
      event.shiftKey && last?.paragraph === p
        ? {
            ...here,
            start: Math.min(last.start, word.start),
            end: Math.max(last.end, word.end),
          }
        : here;
    anchor.current = here;
    void lookup(
      where,
      paragraphs[p].slice(where.start, where.end),
      event.currentTarget.getBoundingClientRect(),
    );
  }

  function selectedText() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    const start =
      range.startContainer.parentElement?.closest<HTMLElement>(
        "[data-paragraph]",
      );
    const end =
      range.endContainer.parentElement?.closest<HTMLElement>(
        "[data-paragraph]",
      );
    if (!start || start !== end || !selection.toString().trim()) return;
    const startRange = new Range();
    startRange.selectNodeContents(start);
    startRange.setEnd(range.startContainer, range.startOffset);
    const startIndex = startRange.toString().length;
    const selected = selection.toString();
    const p = Number(start.dataset.paragraph);
    const words = readingWords(paragraphs[p]).filter(
      (w) => w.end > startIndex && w.start < startIndex + selected.length,
    );
    if (!words.length || words.length > 8) return;
    const where = {
      chapter,
      paragraph: p,
      start: words[0].start,
      end: words.at(-1)!.end,
    };
    const rect = range.getBoundingClientRect();
    selection.removeAllRanges();
    void lookup(where, paragraphs[p].slice(where.start, where.end), rect);
  }

  async function termAction(
    term: ReadingTerm,
    action: "save" | "known" | "remove",
    meaning?: string,
  ) {
    setNotice("");
    try {
      const updated = await api<ReadingTerm>(vocabulary, {
        action,
        termId: term.id,
        meaning,
      });
      const stored = { ...updated, deckIds: term.deckIds };
      cache.current.clear();
      cache.current.set(termKey(stored), stored);
      setTerms((current) => [
        ...current
          .filter((item) => item.id !== stored.id)
          .map((item) =>
            item.senseKey && item.senseKey === stored.senseKey
              ? {
                  ...item,
                  status: stored.status,
                  meaning: stored.meaning ?? item.meaning,
                }
              : item,
          ),
        stored,
      ]);
      setPanel((current) =>
        current?.term?.id === updated.id
          ? { ...current, term: stored }
          : current,
      );
      setNotice(
        panel?.term?.id === term.id && action !== "remove"
          ? ""
          : action === "save"
            ? `Guardada en el vocabulario de ${reading.title}.`
            : action === "known"
              ? "Marcada como conocida."
              : "Retirado de Mi vocabulario.",
      );
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function pronounce(term: ReadingTerm) {
    const version = lookupVersion.current;
    audio.current?.pause();
    setSpeaking(true);
    try {
      if (term.audio) {
        if (!audio.current) audio.current = new Audio();
        audio.current.src = `${vocabulary}?audio=${term.id}`;
        await audio.current.play();
        return;
      }
      for (let attempt = 0; attempt < 65; attempt++) {
        const result = await api<{ url: string } | { pending: true }>(
          vocabulary,
          {
            action: "audio",
            termId: term.id,
          },
        );
        if (version !== lookupVersion.current) return;
        if ("url" in result) {
          const ready = { ...term, audio: true };
          cache.current.set(termKey(term), ready);
          setPanel((current) =>
            current?.term?.id === term.id
              ? { ...current, term: ready }
              : current,
          );
          if (!audio.current) audio.current = new Audio();
          audio.current.src = result.url;
          await audio.current.play();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 450));
        if (version !== lookupVersion.current) return;
      }
      throw new Error(
        "La pronunciación sigue en preparación. Vuelve a intentarlo.",
      );
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setSpeaking(false);
    }
  }

  async function prepare(termId?: string) {
    setPreparing(true);
    setNotice("");
    const requestKey = `${target}:${termId ?? "all"}`;
    const requestId = requestIds.current.get(requestKey) ?? crypto.randomUUID();
    requestIds.current.set(requestKey, requestId);
    try {
      const result = await api<{ id: string }>(vocabulary, {
        action: "prepare",
        requestId,
        target: target && target !== "new" ? target : null,
        newDeck: target === "new",
        termId,
        voice: loadAudioSettings().voice,
      });
      onDeck(result.id);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setPreparing(false);
    }
  }

  function openPassage(term: ReadingTerm) {
    if (term.chapter !== chapter) return onChapter(term.chapter, term);
    const token = article.current?.querySelector<HTMLButtonElement>(
      `[data-paragraph="${term.paragraph}"] [data-start="${term.start}"]`,
    );
    token?.scrollIntoView({ block: "center" });
    token?.focus({ preventScroll: true });
  }

  function setting<K extends keyof typeof readerSettings>(
    key: K,
    value: (typeof readerSettings)[K],
  ) {
    if (key === "theme" && readerRoot.current) {
      const root = readerRoot.current;
      root.classList.add("reader-no-transition");
      void root.offsetHeight;
      requestAnimationFrame(() =>
        root.classList.remove("reader-no-transition"),
      );
    }
    const next = { ...settings, [key]: value };
    setSettings(next);
    try {
      localStorage.setItem("vokai-reader-settings", JSON.stringify(next));
    } catch {
      /* optional preference */
    }
  }

  function resetSettings() {
    if (readerRoot.current) {
      const root = readerRoot.current;
      root.classList.add("reader-no-transition");
      void root.offsetHeight;
      requestAnimationFrame(() =>
        root.classList.remove("reader-no-transition"),
      );
    }
    setSettings(readerSettings);
    try {
      localStorage.setItem(
        "vokai-reader-settings",
        JSON.stringify(readerSettings),
      );
    } catch {
      /* optional preference */
    }
  }

  const hasNextInIndex = chapter + 1 < reading.chapters.length;
  const hasRemoteNext = Boolean(reading.chapter?.nextUrl);
  const canDiscoverToc = Boolean(
    (reading.chapter?.tocUrl || reading.metadata?.series?.tocUrl) &&
    reading.chapters.length <= 1,
  );

  // Silently prefetch next web chapter once the learner scrolls past 70% of current chapter
  useEffect(() => {
    if (prefetchedNext.current || chapterProgress < 0.7) return;
    const nextMeta = reading.chapters[chapter + 1];
    const shouldPrefetchUnloaded =
      nextMeta && nextMeta.loaded === false && Boolean(nextMeta.url);
    const shouldPrefetchRemote = !hasNextInIndex && hasRemoteNext;
    if (!shouldPrefetchUnloaded && !shouldPrefetchRemote) return;
    prefetchedNext.current = true;
    void fetch(`${endpoint}/chapters`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        shouldPrefetchUnloaded
          ? { action: "load", chapterIndex: chapter + 1 }
          : { action: "next", fromChapter: chapter },
      ),
    }).catch(() => {});
  }, [
    chapter,
    chapterProgress,
    endpoint,
    hasNextInIndex,
    hasRemoteNext,
    reading.chapters,
  ]);

  async function goNextChapter(keepAudio = false) {
    if (loadingNext) return;
    close();
    if (hasNextInIndex) {
      onChapter(chapter + 1, undefined, keepAudio);
      return;
    }
    if (!hasRemoteNext) return;
    setLoadingNext(true);
    setNotice("");
    try {
      const result = await api<{ chapterIndex: number }>(
        `${endpoint}/chapters`,
        { action: "next", fromChapter: chapter },
      );
      onChapter(result.chapterIndex, undefined, keepAudio);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setLoadingNext(false);
    }
  }

  function updateAudioSetting<K extends keyof AudiobookSettings>(
    key: K,
    value: AudiobookSettings[K],
  ) {
    const next = { ...audioSettings, [key]: value };
    setAudioSettings(next);
    try {
      localStorage.setItem("vokai-audiobook-settings", JSON.stringify(next));
    } catch {
      /* optional preference */
    }
    // If voice/language/speed changed while playing, restart current paragraph cleanly
    if (
      audioPlaying &&
      audioParagraph !== null &&
      (key === "lang" ||
        key === "voiceEs" ||
        key === "voiceEn" ||
        key === "speed")
    ) {
      void startAudiobookFrom(audioParagraph, next);
    }
  }

  const stopAudiobook = useCallback(() => {
    audiobookRunId.current++;
    audiobookAbort.current?.abort();
    audiobookAbort.current = null;
    if (audiobookEl.current) {
      audiobookEl.current.pause();
      audiobookEl.current.onended = null;
      audiobookEl.current.onerror = null;
    }
    setAudioPlaying(false);
    setAudioLoading(false);
  }, []);

  const fetchAudiobookMeta = useCallback(
    async (
      paragraphIndex: number,
      cfg: AudiobookSettings,
      signal?: AbortSignal,
    ) => {
      const voice = cfg.lang === "es" ? cfg.voiceEs : cfg.voiceEn;
      const cacheKey = `${chapter}:${paragraphIndex}:${cfg.lang}:${voice}:${cfg.speed.toFixed(2)}`;
      const cached = audiobookMetaCache.current.get(cacheKey);
      if (cached) return cached;
      const url = `${endpoint}/audiobook?chapter=${chapter}&paragraph=${paragraphIndex}&lang=${cfg.lang}&voice=${voice}&speed=${cfg.speed.toFixed(2)}&mode=meta`;
      const data = await api<{
        audioUrl: string;
        spanishText: string | null;
      }>(url, undefined, "GET", signal);
      audiobookMetaCache.current.set(cacheKey, data);
      return data;
    },
    [chapter, endpoint],
  );

  const startAudiobookFrom = useCallback(
    async (startParagraph: number, overrideCfg?: AudiobookSettings) => {
      const cfg = overrideCfg ?? audioSettings;
      if (startParagraph < 0 || startParagraph >= paragraphs.length) return;
      const runId = ++audiobookRunId.current;
      audiobookAbort.current?.abort();
      const controller = new AbortController();
      audiobookAbort.current = controller;

      setShowAudioBar(true);
      setAudioPlaying(true);
      setAudioError("");

      for (let p = startParagraph; p < paragraphs.length; p++) {
        if (runId !== audiobookRunId.current || controller.signal.aborted) {
          return;
        }
        setAudioParagraph(p);
        setAudioLoading(true);

        // Scroll active paragraph smoothly into view
        article.current
          ?.querySelector<HTMLElement>(`[data-paragraph="${p}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });

        // Pre-warm next 2 paragraphs in background for zero-gap playback
        if (p + 1 < paragraphs.length) {
          void fetchAudiobookMeta(p + 1, cfg, controller.signal).catch(
            () => {},
          );
        }
        if (p + 2 < paragraphs.length) {
          void fetchAudiobookMeta(p + 2, cfg, controller.signal).catch(
            () => {},
          );
        }

        let meta: { audioUrl: string; spanishText: string | null };
        try {
          meta = await fetchAudiobookMeta(p, cfg, controller.signal);
        } catch (err) {
          if (runId !== audiobookRunId.current || controller.signal.aborted) {
            return;
          }
          setAudioLoading(false);
          setAudioPlaying(false);
          setAudioError(
            err instanceof Error
              ? err.message
              : "No pudimos generar el audio en español para este párrafo.",
          );
          return;
        }

        if (runId !== audiobookRunId.current || controller.signal.aborted) {
          return;
        }

        setAudioCaption(meta.spanishText ?? "");
        setAudioLoading(false);

        if ("mediaSession" in navigator) {
          try {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: reading.chapter?.title || reading.title,
              artist: `${reading.title} · ${cfg.lang === "es" ? "Español" : "English"}`,
            });
            navigator.mediaSession.playbackState = "playing";
          } catch {
            /* optional browser MediaSession */
          }
        }

        const played = await new Promise<boolean>((resolve) => {
          if (!audiobookEl.current) audiobookEl.current = new Audio();
          const player = audiobookEl.current;
          player.pause();
          player.src = meta.audioUrl;
          player.onended = () => resolve(true);
          player.onerror = () => resolve(false);
          const onAbort = () => {
            player.pause();
            resolve(false);
          };
          controller.signal.addEventListener("abort", onAbort, { once: true });
          void player.play().catch((playErr) => {
            controller.signal.removeEventListener("abort", onAbort);
            setAudioError(
              playErr instanceof Error && playErr.name === "NotAllowedError"
                ? "El navegador bloqueó el audio automático. Pulsa Reproducir para continuar."
                : "No se pudo reproducir el audio.",
            );
            resolve(false);
          });
        });

        if (!played || runId !== audiobookRunId.current) {
          if (runId === audiobookRunId.current) setAudioPlaying(false);
          return;
        }
      }

      // Finished all paragraphs in this chapter!
      if (runId !== audiobookRunId.current) return;
      setAudioPlaying(false);
      if (cfg.autoNextChapter && (hasNextInIndex || hasRemoteNext)) {
        void goNextChapter(true);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      audioSettings,
      fetchAudiobookMeta,
      hasNextInIndex,
      hasRemoteNext,
      paragraphs.length,
      reading.chapter?.title,
      reading.title,
    ],
  );

  // Stop audiobook cleanly when leaving chapter/page
  useEffect(() => {
    return () => {
      stopAudiobook();
    };
  }, [stopAudiobook]);

  // Auto-start audio if we auto-advanced from the previous chapter
  useEffect(() => {
    if (!autoPlayAudio) return;
    onAutoPlayHandled?.();
    void startAudiobookFrom(0);
  }, [autoPlayAudio, onAutoPlayHandled, startAudiobookFrom]);

  // Bind lock-screen / earbuds MediaSession buttons
  useEffect(() => {
    if (!showAudioBar || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        void startAudiobookFrom(audioParagraph ?? visibleParagraph);
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        stopAudiobook();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        const prev = Math.max(0, (audioParagraph ?? visibleParagraph) - 1);
        void startAudiobookFrom(prev);
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        const next = Math.min(
          paragraphs.length - 1,
          (audioParagraph ?? visibleParagraph) + 1,
        );
        void startAudiobookFrom(next);
      });
    } catch {
      /* optional MediaSession actions */
    }
  }, [
    audioParagraph,
    paragraphs.length,
    showAudioBar,
    startAudiobookFrom,
    stopAudiobook,
    visibleParagraph,
  ]);

  async function handleDiscoverToc() {
    if (discoveringToc) return;
    setDiscoveringToc(true);
    setNotice("");
    try {
      const result = await api<{ added: number; chapters: unknown[] }>(
        `${endpoint}/chapters`,
        { action: "discover-toc" },
      );
      setNotice(
        result.added > 0
          ? `Se añadieron ${result.added} capítulos al índice.`
          : "El índice de capítulos ya está actualizado.",
      );
      onRefresh();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setDiscoveringToc(false);
    }
  }

  const fontCss =
    READER_FONTS.find((item) => item.id === settings.fontFamily)?.css ??
    READER_FONTS[0].css;
  const dimOpacity = Math.max(
    0,
    Math.min(0.62, (100 - settings.brightness) / 100),
  );
  const warmthOpacity = Math.max(0, Math.min(0.32, settings.warmth / 120));

  const byParagraph = Map.groupBy(
    terms.filter((t) => t.chapter === chapter),
    (t) => t.paragraph,
  );
  const activeTerm = panel?.term;
  const matchingVocabulary =
    activeTerm && selectedTerms.get(activeTerm.senseKey ?? activeTerm.id);
  const includedIn = matchingVocabulary?.deckIds ?? activeTerm?.deckIds ?? [];
  const isSaved =
    activeTerm?.status === "saved" || activeTerm?.status === "learning";
  return (
    <div
      ref={readerRoot}
      className={`reader${focus ? " reader-focus" : ""}`}
      data-reader-theme={settings.theme}
      style={
        {
          "--reader-page-width": READER_WIDTHS[settings.width] ?? "43rem",
          "--reader-font-family": fontCss,
        } as CSSProperties
      }
    >
      {(dimOpacity > 0 || warmthOpacity > 0) && (
        <div className="reader-light-veil" aria-hidden="true">
          {dimOpacity > 0 && (
            <div className="reader-dim-layer" style={{ opacity: dimOpacity }} />
          )}
          {warmthOpacity > 0 && (
            <div
              className="reader-warmth-layer"
              style={{ opacity: warmthOpacity }}
            />
          )}
        </div>
      )}
      <header className="reader-tools">
        <div className="reader-tools-row">
          <button className="secondary compact" onClick={onBack}>
            ← Lecturas
          </button>
          {!focus && (
            <>
              <button
                type="button"
                className="secondary compact"
                aria-pressed={showAudioBar}
                onClick={() => {
                  if (audioPlaying) {
                    stopAudiobook();
                  } else if (!showAudioBar) {
                    setShowAudioBar(true);
                    void startAudiobookFrom(audioParagraph ?? visibleParagraph);
                  } else {
                    void startAudiobookFrom(audioParagraph ?? visibleParagraph);
                  }
                }}
              >
                {audioPlaying
                  ? "⏸ Pausar audio"
                  : audioSettings.lang === "es"
                    ? "🔊 Escuchar (ES)"
                    : "🔊 Escuchar (EN)"}
              </button>
              <button
                className="secondary compact"
                aria-expanded={showWords}
                onClick={() => setShowWords(!showWords)}
              >
                Mi vocabulario{saved.length ? ` · ${saved.length}` : ""}
              </button>
              <button
                className="secondary compact"
                aria-expanded={showSettings}
                onClick={() => setShowSettings(!showSettings)}
              >
                Lectura
              </button>
            </>
          )}
          <button
            className="secondary compact"
            aria-pressed={focus}
            onClick={() => {
              setFocus(!focus);
              setShowSettings(false);
              setShowWords(false);
            }}
          >
            {focus ? "Salir de concentración" : "Concentración"}
          </button>
        </div>
        <div className="reader-progress">
          <progress
            max={1}
            value={progress}
            aria-label={
              reading.chapters.length > 1
                ? "Progreso del libro"
                : "Progreso de lectura"
            }
          />
          <span>
            {Math.round(progress * 100)} %
            {reading.chapters.length > 1 ? " del libro" : ""}
          </span>
          {reading.chapters.length > 1 && (
            <span>{Math.round(chapterProgress * 100)} % del capítulo</span>
          )}
        </div>
        {settings.upcomingTranslations &&
          translated &&
          translated.total > 0 && (
            <p className="reader-term-meta reader-translation-progress">
              Traducción del capítulo ·{" "}
              {Math.min(
                100,
                Math.round((translated.prepared / translated.total) * 100),
              )}{" "}
              %
            </p>
          )}
      </header>
      {showSettings && (
        <section
          className="reader-preferences panel"
          aria-label="Preferencias de lectura"
        >
          <div className="reader-pref-header">
            <div>
              <p className="product-eyebrow">Interfaz de lectura</p>
              <strong>Estilo, letra y brillo</strong>
            </div>
            <button
              type="button"
              className="secondary compact"
              onClick={resetSettings}
            >
              Restablecer
            </button>
          </div>
          <div className="reader-pref-grid">
            <div className="reader-pref-group">
              <span className="reader-pref-label">Estilo</span>
              <div
                className="reader-theme-swatches"
                role="group"
                aria-label="Tema de lectura"
              >
                {READER_THEMES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="reader-swatch-btn"
                    aria-pressed={settings.theme === item.id}
                    onClick={() => setting("theme", item.id)}
                  >
                    <span
                      className="reader-swatch-dot"
                      style={{
                        backgroundColor: item.bg,
                        color: item.fg,
                      }}
                      aria-hidden="true"
                    >
                      Aa
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="reader-pref-group">
              <span className="reader-pref-label">Tipo de letra</span>
              <div
                className="reader-font-choices"
                role="group"
                aria-label="Tipografía"
              >
                {READER_FONTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="secondary compact reader-font-btn"
                    aria-pressed={settings.fontFamily === item.id}
                    style={{ fontFamily: item.css }}
                    onClick={() => setting("fontFamily", item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="reader-pref-group">
              <span className="reader-pref-label">
                Tamaño de letra · {settings.font} px
              </span>
              <div className="reader-stepper">
                <button
                  type="button"
                  className="secondary compact"
                  aria-label="Reducir tamaño de letra"
                  disabled={settings.font <= 15}
                  onClick={() =>
                    setting("font", Math.max(15, settings.font - 1))
                  }
                >
                  A−
                </button>
                <input
                  type="range"
                  aria-label="Tamaño de letra"
                  min={15}
                  max={34}
                  value={settings.font}
                  onChange={(e) => setting("font", Number(e.target.value))}
                />
                <button
                  type="button"
                  className="secondary compact"
                  aria-label="Aumentar tamaño de letra"
                  disabled={settings.font >= 34}
                  onClick={() =>
                    setting("font", Math.min(34, settings.font + 1))
                  }
                >
                  A+
                </button>
              </div>
            </div>

            <div className="reader-pref-group">
              <label className="reader-range-label">
                <span>Brillo de pantalla · {settings.brightness} %</span>
                <input
                  type="range"
                  min={40}
                  max={100}
                  step={5}
                  value={settings.brightness}
                  onChange={(e) =>
                    setting("brightness", Number(e.target.value))
                  }
                />
              </label>
              <label className="reader-range-label">
                <span>Filtro cálido nocturno · {settings.warmth} %</span>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={5}
                  value={settings.warmth}
                  onChange={(e) => setting("warmth", Number(e.target.value))}
                />
              </label>
            </div>

            <div className="reader-pref-group reader-pref-selects">
              <label>
                Interlineado
                <select
                  value={settings.spacing}
                  onChange={(e) => setting("spacing", Number(e.target.value))}
                >
                  <option value={1.45}>Compacto</option>
                  <option value={1.75}>Normal</option>
                  <option value={2}>Amplio</option>
                  <option value={2.25}>Muy amplio</option>
                </select>
              </label>
              <label>
                Ancho de columna
                <select
                  value={settings.width}
                  onChange={(e) =>
                    setting("width", e.target.value as ReaderWidth)
                  }
                >
                  <option value="narrow">Estrecho</option>
                  <option value="normal">Cómodo</option>
                  <option value="wide">Amplio</option>
                </select>
              </label>
              <label>
                Alineación
                <select
                  value={settings.align}
                  onChange={(e) =>
                    setting("align", e.target.value as ReaderAlign)
                  }
                >
                  <option value="left">Izquierda</option>
                  <option value="justify">Justificado</option>
                </select>
              </label>
            </div>
          </div>

          <div className="reader-pref-switches">
            <LearningSwitch
              checked={settings.highlights}
              onChange={(enabled) => setting("highlights", enabled)}
            >
              Resaltar vocabulario
            </LearningSwitch>
            <LearningSwitch
              checked={settings.upcomingTranslations}
              onChange={(enabled) => setting("upcomingTranslations", enabled)}
            >
              Preparar traducciones mientras leo
            </LearningSwitch>
          </div>
        </section>
      )}
      <div className="reader-layout">
        <section
          className="reader-page"
          aria-label="Texto original en inglés"
          ref={article}
        >
          <header className="reader-chapter-head">
            <p className="eyebrow">
              {reading.chapters.length > 1
                ? `CAPÍTULO ${chapter + 1} DE ${reading.chapters.length}`
                : "LECTURA EN INGLÉS"}
            </p>
            <h1>{reading.chapter?.title || reading.title}</h1>
            {reading.author && <p className="muted">{reading.author}</p>}
            {!focus && (
              <button
                className="link"
                type="button"
                aria-expanded={showDetails}
                onClick={() => setShowDetails(!showDetails)}
              >
                Datos de la lectura
              </button>
            )}
          </header>
          {showDetails && reading.metadata && (
            <section className="panel reader-metadata">
              {translationUsage && (
                <details>
                  <summary>Traducción y consumo</summary>
                  <p>
                    {translationUsage.prepared} oraciones preparadas ·{" "}
                    {translationUsage.cacheHits} consultas en caché
                  </p>
                  <p>
                    {translationUsage.executions} ejecuciones ·{" "}
                    {translationUsage.joinedLookups} solicitudes agrupadas
                  </p>
                  <p>
                    Modelo: {translationUsage.model ?? "No disponible"} ·
                    Tokens: No disponible
                  </p>
                </details>
              )}
              <strong>
                {reading.metadata.coverage === "SUCCESS"
                  ? "Cobertura completa del texto recuperado"
                  : "Cobertura parcial"}
              </strong>
              <p>
                {reading.metadata.recoveredWords} palabras recuperadas ·{" "}
                {reading.metadata.words} conservadas ·{" "}
                {reading.metadata.uniqueWords} formas diferentes
              </p>
              <p>
                {reading.metadata.paragraphs} párrafos ·{" "}
                {reading.metadata.sentences} oraciones ·{" "}
                {Math.ceil(reading.metadata.words / 180)} min ·{" "}
                {reading.metadata.excludedBlocks} bloques excluidos
              </p>
              {reading.sourceUrl && (
                <a href={reading.sourceUrl} target="_blank" rel="noreferrer">
                  Fuente original ↗
                </a>
              )}
              {[
                ...reading.metadata.warnings,
                ...reading.metadata.credits,
                ...(reading.metadata.notes ?? []),
              ].map((message, index) => (
                <p key={index}>{message}</p>
              ))}
            </section>
          )}
          {reading.chapters.length > 1 && (
            <label className="reader-chapter-select">
              Índice ({reading.chapters.length} capítulos){" "}
              <select
                value={chapter}
                onChange={(e) => {
                  close();
                  onChapter(Number(e.target.value));
                }}
              >
                {reading.chapters.map((c, i) => (
                  <option key={i} value={i}>
                    {c.title}
                    {c.loaded === false ? " · online" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {canDiscoverToc && (
            <div className="reader-series-banner">
              <button
                type="button"
                className="secondary compact"
                disabled={discoveringToc}
                onClick={() => void handleDiscoverToc()}
              >
                {discoveringToc
                  ? "Buscando capítulos…"
                  : "Descubrir todos los capítulos del índice"}
              </button>
            </div>
          )}
          <div
            className="reader-prose"
            lang="en"
            style={{
              fontSize: settings.font,
              lineHeight: settings.spacing,
              fontFamily: fontCss,
              textAlign: settings.align,
            }}
            onPointerUp={() => window.setTimeout(selectedText, 0)}
          >
            {paragraphs.map((p, index) => {
              const marked = (byParagraph.get(index) ?? []).filter(
                (term) => term.status !== "consulted",
              );
              let offset = 0;
              return (
                <p
                  key={index}
                  data-paragraph={index}
                  data-speaking={
                    showAudioBar && audioParagraph === index
                      ? "true"
                      : undefined
                  }
                >
                  {readingWords(p).map((word, i) => {
                    const separator = p.slice(offset, word.start);
                    offset = word.end;
                    const term = marked.find(
                      (t) => t.start <= word.start && t.end >= word.end,
                    );
                    const status = settings.highlights
                      ? (term?.status ?? "")
                      : "";
                    const selected =
                      panel?.where.paragraph === index &&
                      panel.where.start <= word.start &&
                      panel.where.end >= word.end;
                    return (
                      <span key={word.start}>
                        {separator}
                        <button
                          type="button"
                          tabIndex={i === 0 ? 0 : -1}
                          className="reader-token"
                          data-start={word.start}
                          data-status={status || undefined}
                          aria-pressed={selected}
                          onClick={(event) => select(event, index, word)}
                          onKeyDown={(event) => {
                            if (
                              event.key !== "ArrowLeft" &&
                              event.key !== "ArrowRight"
                            )
                              return;
                            const sibling =
                              event.key === "ArrowLeft"
                                ? event.currentTarget.parentElement
                                    ?.previousElementSibling
                                : event.currentTarget.parentElement
                                    ?.nextElementSibling;
                            sibling?.querySelector("button")?.focus();
                            event.preventDefault();
                          }}
                        >
                          {word.text}
                        </button>
                      </span>
                    );
                  })}
                  {p.slice(offset)}
                </p>
              );
            })}
          </div>
          <div className="learning-actions reader-chapter-actions">
            {chapter > 0 && (
              <button
                className="secondary"
                disabled={loadingNext}
                onClick={() => onChapter(chapter - 1)}
              >
                ← Capítulo anterior
              </button>
            )}
            {(hasNextInIndex || hasRemoteNext) && (
              <button
                className="primary"
                disabled={loadingNext}
                onClick={() => void goNextChapter()}
              >
                {loadingNext
                  ? "Cargando siguiente capítulo…"
                  : hasNextInIndex
                    ? reading.chapters[chapter + 1]?.loaded === false
                      ? "Descargar y leer siguiente capítulo →"
                      : "Capítulo siguiente →"
                    : "Siguiente capítulo →"}
              </button>
            )}
          </div>
        </section>
        {showWords && (
          <aside className="reader-words panel" aria-label="Mi vocabulario">
            <div className="reader-panel-head">
              <div>
                <p className="product-eyebrow">Esta lectura</p>
                <h2>Mi vocabulario</h2>
              </div>
              <button
                type="button"
                className="secondary compact"
                onClick={() => setShowWords(false)}
              >
                Cerrar
              </button>
            </div>
            <p className="reader-term-meta">
              {saved.length} guardadas · {known.length} conocidas
            </p>
            <div className="vocabulary-destination">
              <p className="product-eyebrow">Mazo de destino</p>
              <strong>
                {targetName ??
                  (target === "new"
                    ? "Otro mazo de esta lectura"
                    : reading.title)}
              </strong>
              {target && target !== "new" && (
                <small>
                  {pendingWords.length} para añadir
                  {linkedDeck
                    ? ` · ${linkedDeck.total} tarjetas en el mazo`
                    : ""}
                </small>
              )}
              {decks.some((deck) => deck.stage === "completed") && (
                <details>
                  <summary>Elegir otro destino</summary>
                  <DeckSelect
                    label="Destino"
                    decks={[...decks].sort(
                      (a, b) =>
                        Number(
                          reading.linkedDecks.some((deck) => deck.id === b.id),
                        ) -
                        Number(
                          reading.linkedDecks.some((deck) => deck.id === a.id),
                        ),
                    )}
                    empty="Crear otro mazo"
                    value={target === "new" ? "" : target}
                    onChange={(id) => setTarget(id || "new")}
                  />
                </details>
              )}
              {target && target !== "new" && !pendingWords.length ? (
                <button
                  type="button"
                  className="primary"
                  onClick={() => onDeck(target)}
                >
                  {linkedDeck?.stage === "completed"
                    ? "Abrir mazo para estudiar"
                    : "Ver mazo"}
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  onClick={() => void prepare()}
                  disabled={preparing || !pendingWords.length}
                >
                  {preparing
                    ? "Preparando…"
                    : targetName
                      ? "Añadir palabras nuevas"
                      : "Crear mazo"}
                </button>
              )}
              {pendingWords.length > 100 && (
                <small>
                  Se prepararán las primeras 100 palabras pendientes.
                </small>
              )}
            </div>
            <label className="vocabulary-search">
              Buscar en el vocabulario
              <input
                type="search"
                placeholder="Palabra o significado"
                value={wordSearch}
                onChange={(event) => setWordSearch(event.target.value)}
              />
            </label>
            <div
              className="vocabulary-filter"
              role="group"
              aria-label="Estado de vocabulario"
            >
              {(
                [
                  ["saved", "Guardadas"],
                  ["pending", "Pendientes"],
                  ["deck", "En el mazo"],
                  ["known", "Conocidas"],
                ] as const
              ).map(([value, label]) => (
                <button
                  type="button"
                  className="secondary compact"
                  key={value}
                  aria-pressed={value === wordFilter}
                  onClick={() => setWordFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!filteredWords.length && (
              <p className="muted">
                {saved.length || known.length
                  ? "No hay palabras con este filtro."
                  : "Consulta una palabra de la lectura para guardarla aquí."}
              </p>
            )}
            <ul className="vocabulary-entries">
              {filteredWords.map((term) => (
                <li key={term.senseKey ?? term.id}>
                  <div className="vocabulary-entry-title">
                    <strong lang="en">
                      {term.resolution?.lemma ?? term.form}
                    </strong>
                    <span className="vocabulary-badge">
                      {term.status === "known"
                        ? "Conocida"
                        : term.deckIds?.length
                          ? "En el mazo"
                          : term.prepared
                            ? "Lista para añadir"
                            : "Guardada · preparando"}
                    </span>
                  </div>
                  <p>{term.meaning ?? term.resolution?.meaning}</p>
                  <blockquote lang="en">{term.quote}</blockquote>
                  <div className="learning-actions">
                    <button
                      type="button"
                      className="secondary compact"
                      onClick={() => openPassage(term)}
                    >
                      Ver aparición
                    </button>
                    <button
                      type="button"
                      className="secondary compact"
                      disabled={speaking}
                      onClick={() => void pronounce(term)}
                    >
                      Escuchar
                    </button>
                    {term.deckIds?.[0] && (
                      <button
                        type="button"
                        className="secondary compact"
                        onClick={() => onDeck(term.deckIds![0])}
                      >
                        Abrir mazo
                      </button>
                    )}
                  </div>
                  {term.status !== "known" && (
                    <details>
                      <summary>Editar vocabulario</summary>
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void termAction(
                            term,
                            "save",
                            String(
                              new FormData(event.currentTarget).get(
                                "meaning",
                              ) ?? "",
                            ),
                          );
                        }}
                      >
                        <label>
                          Significado
                          <input
                            name="meaning"
                            defaultValue={
                              term.meaning ?? term.resolution?.meaning
                            }
                            maxLength={140}
                            required
                          />
                        </label>
                        <div className="learning-actions">
                          <button className="secondary compact">
                            Guardar corrección
                          </button>
                          <button
                            type="button"
                            className="secondary compact"
                            onClick={() => void termAction(term, "remove")}
                          >
                            Quitar del vocabulario
                          </button>
                        </div>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
      {notice && (
        <p className="reader-notice" role="status">
          {notice}
        </p>
      )}
      {panel && (
        <aside
          className="reader-lookup panel"
          ref={lookupCard}
          role="dialog"
          aria-labelledby="lookup-heading"
          style={
            {
              "--lookup-left": `${panel.rect.left}px`,
              "--lookup-top": `${panel.rect.bottom + 12}px`,
            } as CSSProperties
          }
        >
          <div className="reader-panel-head">
            <div>
              <p className="product-eyebrow">En este pasaje</p>
              <h2
                id="lookup-heading"
                ref={lookupHeading}
                tabIndex={-1}
                lang="en"
              >
                {panel.term?.resolution?.lemma ?? panel.form}
              </h2>
            </div>
            <button className="secondary compact" onClick={close}>
              Cerrar
            </button>
          </div>
          {panel.busy && (
            <>
              {preliminaryGloss(panel.form) && (
                <p className="muted">
                  Glosa preliminar · {preliminaryGloss(panel.form)}
                </p>
              )}
              <p role="status">Buscando el sentido en esta oración…</p>
            </>
          )}
          {panel.error && (
            <>
              <p className="alert" role="alert">
                {panel.error}
              </p>
              <button
                className="secondary"
                onClick={() =>
                  void lookup(
                    panel.where,
                    panel.form,
                    panel.rect,
                    panel.specific,
                  )
                }
              >
                Reintentar
              </button>
            </>
          )}
          {panel.sentenceTranslation !== undefined && (
            <>
              {panel.sentenceTranslation && (
                <>
                  <p className="reader-term-meta">Traducción de la oración</p>
                  <p>{panel.sentenceTranslation}</p>
                </>
              )}
              <button
                className="secondary compact"
                onClick={() =>
                  void lookup(panel.where, panel.form, panel.rect, true)
                }
              >
                Consultar este significado
              </button>
            </>
          )}
          {panel.term?.resolution && (
            <>
              <div className="reader-meaning-row">
                <p className="reader-meaning">
                  {panel.term.meaning ?? panel.term.resolution.meaning}
                </p>
                {panel.term.resolution.source && (
                  <span className="vocabulary-badge">
                    {panel.term.resolution.source === "dictionary"
                      ? "Diccionario Vokai"
                      : panel.term.resolution.source === "agent"
                        ? "Agente IA"
                        : "Preparado"}
                  </span>
                )}
              </div>
              <p className="reader-term-meta">
                {panel.term.ipa
                  ? `/${panel.term.ipa.replaceAll("/", "")}/`
                  : panel.term.form}
                {" · "}
                {GRAMMAR_ES[panel.term.resolution.partOfSpeech]}
              </p>
              {panel.term.resolution.gloss && (
                <p className="reader-term-gloss" lang="en">
                  {panel.term.resolution.gloss}
                </p>
              )}
              {panel.term.resolution.source !== "dictionary" ? (
                <details className="lookup-translation">
                  <summary>Traducción de la oración</summary>
                  <p>{panel.term.resolution.translation}</p>
                </details>
              ) : (
                !panel.term.resolution.translation.startsWith(
                  "Sentido en contexto:",
                ) && (
                  <details className="lookup-translation">
                    <summary>Traducción de la oración</summary>
                    <p>{panel.term.resolution.translation}</p>
                  </details>
                )
              )}
              {panel.term.resolution.expression && (
                <button
                  type="button"
                  className="secondary compact"
                  onClick={() => {
                    const phrase = panel.term!.resolution!.expression!;
                    const start =
                      panel.term!.offset + panel.term!.quote.indexOf(phrase);
                    void lookup(
                      { ...panel.where, start, end: start + phrase.length },
                      phrase,
                      panel.rect,
                    );
                  }}
                >
                  Consultar expresión «{panel.term.resolution.expression}»
                </button>
              )}
              {panel.term.resolution.dictionarySenses &&
              panel.term.resolution.dictionarySenses.length > 1 ? (
                <details className="lookup-senses">
                  <summary>
                    Más significados en el diccionario (
                    {panel.term.resolution.dictionarySenses.length})
                  </summary>
                  <ul className="lookup-sense-list">
                    {panel.term.resolution.dictionarySenses.map((sense, i) => (
                      <li key={i}>
                        <div>
                          <strong>{sense.meaning}</strong>{" "}
                          <span className="reader-term-meta">
                            · {GRAMMAR_ES[sense.partOfSpeech]}
                          </span>
                          {sense.gloss && (
                            <small lang="en">{sense.gloss}</small>
                          )}
                        </div>
                        <button
                          type="button"
                          className="secondary compact"
                          onClick={() =>
                            void termAction(panel.term!, "save", sense.meaning)
                          }
                        >
                          Usar
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                panel.term.resolution.otherMeanings.length > 0 && (
                  <details>
                    <summary>Más significados</summary>
                    <p>{panel.term.resolution.otherMeanings.join(" · ")}</p>
                  </details>
                )
              )}
              <div className="lookup-actions">
                <button
                  className="secondary compact"
                  disabled={speaking}
                  onClick={() => void pronounce(panel.term!)}
                >
                  {speaking ? "Preparando audio…" : "Escuchar"}
                </button>
                {includedIn.includes(target) ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onDeck(target)}
                  >
                    Abrir {targetName ?? "tu mazo"}
                  </button>
                ) : isSaved && targetName && target !== "new" ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={preparing}
                    onClick={() => void prepare(panel.term!.id)}
                  >
                    {preparing ? "Preparando…" : `Añadir al mazo ${targetName}`}
                  </button>
                ) : isSaved ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      close();
                      setShowWords(true);
                    }}
                  >
                    Ver mi vocabulario
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void termAction(panel.term!, "save")}
                  >
                    Guardar palabra
                  </button>
                )}
                <button
                  className="secondary compact"
                  disabled={panel.term.status === "known"}
                  onClick={() => void termAction(panel.term!, "known")}
                >
                  {panel.term.status === "known"
                    ? "Sentido conocido"
                    : "Marcar este sentido como conocido"}
                </button>
              </div>
              <p className="lookup-state" role="status">
                {includedIn.includes(target)
                  ? "Ya está en tu mazo."
                  : isSaved
                    ? `Guardada en el vocabulario de ${reading.title}.`
                    : panel.term.status === "known"
                      ? "Este significado está marcado como conocido."
                      : ""}
              </p>
            </>
          )}
        </aside>
      )}
      {showAudioBar && (
        <section
          className="reader-audiobook panel"
          aria-label="Reproductor de audiolibro"
        >
          <div className="reader-audiobook-top">
            <div className="reader-audiobook-controls">
              <button
                type="button"
                className="secondary compact"
                aria-label="Párrafo anterior"
                disabled={(audioParagraph ?? visibleParagraph) <= 0}
                onClick={() =>
                  void startAudiobookFrom(
                    Math.max(0, (audioParagraph ?? visibleParagraph) - 1),
                  )
                }
              >
                ⏮
              </button>
              <button
                type="button"
                className="primary compact"
                onClick={() => {
                  if (audioPlaying) stopAudiobook();
                  else
                    void startAudiobookFrom(audioParagraph ?? visibleParagraph);
                }}
              >
                {audioPlaying
                  ? audioLoading
                    ? "Preparando voz…"
                    : "⏸ Pausar"
                  : "▶ Escuchar"}
              </button>
              <button
                type="button"
                className="secondary compact"
                aria-label="Siguiente párrafo"
                disabled={
                  (audioParagraph ?? visibleParagraph) >= paragraphs.length - 1
                }
                onClick={() =>
                  void startAudiobookFrom(
                    Math.min(
                      paragraphs.length - 1,
                      (audioParagraph ?? visibleParagraph) + 1,
                    ),
                  )
                }
              >
                ⏭
              </button>
              <span className="reader-audiobook-progress">
                Párrafo {(audioParagraph ?? visibleParagraph) + 1} /{" "}
                {paragraphs.length}
              </span>
            </div>

            <div className="reader-audiobook-options">
              <select
                aria-label="Idioma del audio"
                value={audioSettings.lang}
                onChange={(e) =>
                  updateAudioSetting("lang", e.target.value as "es" | "en")
                }
              >
                <option value="es">Español (traducido)</option>
                <option value="en">Inglés (original)</option>
              </select>
              {audioSettings.lang === "es" ? (
                <select
                  aria-label="Voz en español"
                  value={audioSettings.voiceEs}
                  onChange={(e) =>
                    updateAudioSetting(
                      "voiceEs",
                      e.target.value as AudiobookSettings["voiceEs"],
                    )
                  }
                >
                  {AUDIOBOOK_VOICES_ES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Voz en inglés"
                  value={audioSettings.voiceEn}
                  onChange={(e) =>
                    updateAudioSetting(
                      "voiceEn",
                      e.target.value as AudiobookSettings["voiceEn"],
                    )
                  }
                >
                  {AUDIOBOOK_VOICES_EN.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Velocidad de lectura"
                value={audioSettings.speed}
                onChange={(e) =>
                  updateAudioSetting("speed", Number(e.target.value))
                }
              >
                <option value={0.85}>0.85×</option>
                <option value={1}>1.0×</option>
                <option value={1.15}>1.15×</option>
                <option value={1.3}>1.3×</option>
                <option value={1.5}>1.5×</option>
              </select>
              <button
                type="button"
                className="secondary compact"
                aria-pressed={audioSettings.autoNextChapter}
                title="Avanzar automáticamente al siguiente capítulo"
                onClick={() =>
                  updateAudioSetting(
                    "autoNextChapter",
                    !audioSettings.autoNextChapter,
                  )
                }
              >
                {audioSettings.autoNextChapter
                  ? "Auto-capítulo: Sí"
                  : "Auto-capítulo: No"}
              </button>
              <button
                type="button"
                className="secondary compact"
                aria-label="Cerrar reproductor"
                onClick={() => {
                  stopAudiobook();
                  setShowAudioBar(false);
                }}
              >
                Cerrar
              </button>
            </div>
          </div>

          {audioError && (
            <p className="alert reader-audiobook-error" role="alert">
              {audioError}
            </p>
          )}

          {audioSettings.lang === "es" &&
            audioSettings.showCaption &&
            (audioCaption || audioLoading) && (
              <p className="reader-audiobook-caption" aria-live="polite">
                {audioLoading && !audioCaption
                  ? "Traduciendo al español y generando voz natural…"
                  : audioCaption}
              </p>
            )}
        </section>
      )}
    </div>
  );
}
