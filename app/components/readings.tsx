"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
} from "react";
import { analysisStages } from "../../src/domain/document";
import {
  maxReadingCharacters,
  readingNovelTitle,
  readingWords,
  type ReadingLocation,
  type ReaderLookupOutcome,
  type ReadingSummary,
  type ReadingTerm,
  type ReadingView,
} from "../../src/domain/reading";
import type { DeckSummary } from "../../src/domain/decks";
import { readContextEngine } from "./context-engine";
import { ReaderAudioPlayer } from "./reader-audio-player";
import { useReaderAudiobook } from "./reader-audiobook";
import {
  ReaderLookupPanel,
  type ReaderPanelState,
} from "./reader-lookup-panel";
import {
  readSelectionIn,
  spanInPassage,
  type SelectionChip,
} from "./reader-selection";

import { loadAudioSettings } from "./maze-options";
import {
  defaultReaderSettings,
  lineHeightCss,
  migrateReaderSettings,
  readerThemeKind,
  readerWidths,
  resolveReaderTheme,
  type ReaderSettings,
} from "../../src/domain/reader-settings";
import { DeckSelect } from "./deck-select";
import { NovelCover } from "./novel-cover";
import {
  ChaptersDrawer,
  READER_FONTS,
  ReaderBottomBar,
  ReaderSettingsPopover,
  useAutoScroll,
  usePrefersDark,
  useWakeLock,
  useWakeLockSupport,
} from "./reader-controls";
import { ReadingFigure } from "./reader-figure";
import { ReadingFilePicker } from "./reading-file-picker";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";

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
                <NovelCover
                  readingId={r.id}
                  novel={r.metadata?.novel}
                  title={readingNovelTitle(r)}
                  palette={index}
                />
                <span className="reading-book-info">
                  <strong className="reading-book-title">
                    {readingNovelTitle(r)}
                  </strong>
                  {r.chapterTitle &&
                    r.chapterTitle !== readingNovelTitle(r) && (
                      <small className="reading-book-chapter">
                        Continúas en {r.chapterTitle}
                      </small>
                    )}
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

function panelPlacement(rect: DOMRect) {
  const spaceAbove = rect.top - 24;
  const spaceBelow = window.innerHeight - rect.bottom - 76;
  return {
    above: spaceBelow < 360 && spaceAbove > spaceBelow,
    bottomOffset: Math.max(12, window.innerHeight - rect.top + 12),
  };
}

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
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    try {
      const stored = localStorage.getItem("vokai-reader-settings");
      return stored
        ? migrateReaderSettings(JSON.parse(stored))
        : defaultReaderSettings;
    } catch {
      return defaultReaderSettings;
    }
  });
  const prefersDark = usePrefersDark();
  const wakeLockSupported = useWakeLockSupport();
  const [focus, setFocus] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [autoScroll, setAutoScroll] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const [showWords, setShowWords] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [discoveringToc, setDiscoveringToc] = useState(false);
  const readerRoot = useRef<HTMLDivElement>(null);
  const prefetchedNext = useRef(false);

  const [showAudioBar, setShowAudioBar] = useState(Boolean(autoPlayAudio));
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
  const [panel, setPanel] = useState<ReaderPanelState>();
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
  const lastTap = useRef<{ key: string; time: number } | null>(null);
  const pointerType = useRef("mouse");
  const [selectionChip, setSelectionChip] = useState<SelectionChip>();
  const [contextRanges, setContextRanges] = useState<
    { paragraph: number; start: number; end: number }[]
  >([]);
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
    const placement = panelPlacement(rect);
    const found = specific ? undefined : cache.current.get(key);
    if (found) {
      foregroundLookup.current = false;
      setPanel({ where, form, rect, ...placement, busy: false, term: found });
      outcome = "cached_meaning";
      measure(outcome, agentRequested);
      return;
    }
    const request = new AbortController();
    lookupRequest.current = request;
    foregroundLookup.current = true;
    setPanel({ where, form, rect, ...placement, busy: true, specific });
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
            ...(specific ? { engine: readContextEngine() } : {}),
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
          setTerms((current) =>
            current.some((item) => item.id === data.id)
              ? current.map((item) =>
                  item.id === data.id ? { ...item, ...data } : item,
                )
              : [...current, data],
          );
          setPanel({
            where,
            form,
            rect,
            ...placement,
            busy: false,
            term: data,
          });
          return;
        }
        if ("sentenceTranslation" in data) {
          outcome = data.sentenceTranslation ? "sentence_only" : "unavailable";
          setPanel({
            where,
            form,
            rect,
            ...placement,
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
          ...placement,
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

  /** Words whose meaning was resolved from the sentence (double tap or AI). */
  const contextByParagraph = useMemo(() => {
    const spans = new Map<number, [number, number][]>();
    const add = (paragraph: number, start: number, end: number) =>
      spans.set(paragraph, [...(spans.get(paragraph) ?? []), [start, end]]);
    for (const range of contextRanges)
      add(range.paragraph, range.start, range.end);
    for (const term of terms)
      if (
        term.chapter === chapter &&
        (term.resolution?.source === "context" ||
          term.resolution?.source === "agent")
      )
        add(term.paragraph, term.start, term.end);
    return spans;
  }, [chapter, contextRanges, terms]);
  const contextual = (paragraph: number, start: number, end: number) =>
    contextByParagraph
      .get(paragraph)
      ?.some(([from, to]) => from <= start && to >= end) ?? false;

  // Touch screens select with a long press and handles: offer a "Traducir" chip
  // once the selection settles instead of acting while the learner adjusts it.
  useEffect(() => {
    let timer = 0;
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (pointerType.current === "mouse") return;
        setSelectionChip(
          readSelectionIn(article.current, (text) => readingWords(text).length),
        );
      }, 450);
    };
    document.addEventListener("selectionchange", settle);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", settle);
    };
  }, []);

  function markContext(where: ReadingLocation) {
    setContextRanges((current) => [
      ...current.filter(
        (range) =>
          range.paragraph !== where.paragraph ||
          range.end <= where.start ||
          range.start >= where.end,
      ),
      { paragraph: where.paragraph, start: where.start, end: where.end },
    ]);
  }

  /** Double click or double tap: read the whole sentence with AI for this word. */
  function lookupInContext(where: ReadingLocation, rect: DOMRect) {
    window.getSelection()?.removeAllRanges();
    setSelectionChip(undefined);
    markContext(where);
    void lookup(
      where,
      paragraphs[where.paragraph].slice(where.start, where.end),
      rect,
      true,
    );
  }

  function select(
    event: MouseEvent<HTMLButtonElement>,
    p: number,
    word: ReturnType<typeof readingWords>[number],
  ) {
    const here = { chapter, paragraph: p, start: word.start, end: word.end };
    const tap = `${p}:${word.start}`;
    const now = event.timeStamp;
    const double =
      lastTap.current?.key === tap && now - lastTap.current.time < 450;
    lastTap.current = double ? null : { key: tap, time: now };
    if (double) {
      lookupTrigger.current = event.currentTarget;
      lookupInContext(here, event.currentTarget.getBoundingClientRect());
      return;
    }
    if (window.getSelection()?.toString().trim()) return;
    lookupTrigger.current = event.currentTarget;
    const last = anchor.current;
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

  /** Looks up up to eight words of one paragraph as an expression. */
  function lookupSelection(chip: SelectionChip) {
    const { range } = chip;
    if (range.paragraph !== range.endParagraph) return false;
    const words = readingWords(paragraphs[range.paragraph]).filter(
      (w) => w.end > range.start && w.start < range.end,
    );
    if (!words.length || words.length > 8) return false;
    const where = {
      chapter,
      paragraph: range.paragraph,
      start: words[0].start,
      end: words.at(-1)!.end,
    };
    window.getSelection()?.removeAllRanges();
    setSelectionChip(undefined);
    void lookup(
      where,
      paragraphs[range.paragraph].slice(where.start, where.end),
      chip.rect,
    );
    return true;
  }

  async function translatePassage(chip: SelectionChip) {
    window.getSelection()?.removeAllRanges();
    setSelectionChip(undefined);
    const version = ++lookupVersion.current;
    lookupRequest.current?.abort();
    const request = new AbortController();
    lookupRequest.current = request;
    const { range } = chip;
    const where = {
      chapter,
      paragraph: range.paragraph,
      start: range.start,
      end:
        range.paragraph === range.endParagraph
          ? range.end
          : paragraphs[range.paragraph].length,
    };
    const base = {
      where,
      form: chip.text,
      rect: chip.rect,
      ...panelPlacement(chip.rect),
    };
    setPanel({ ...base, busy: true, passage: { range } });
    try {
      const data = await api<{ text: string; translation: string }>(
        vocabulary,
        { action: "translate", chapter, ...range },
        "POST",
        request.signal,
      );
      if (version === lookupVersion.current)
        setPanel({
          ...base,
          form: data.text,
          busy: false,
          passage: { range, translation: data.translation },
        });
    } catch (e) {
      if (version === lookupVersion.current && !request.signal.aborted)
        setPanel({
          ...base,
          busy: false,
          passage: { range },
          error: (e as Error).message,
        });
    }
  }

  async function translateSentence(term: ReadingTerm) {
    const update = (sentence: NonNullable<ReaderPanelState["sentence"]>) =>
      setPanel((current) =>
        current?.term?.id === term.id ? { ...current, sentence } : current,
      );
    update({ busy: true });
    try {
      const data = await api<{ translation: string }>(vocabulary, {
        action: "translate",
        chapter: term.chapter,
        paragraph: term.paragraph,
        start: term.offset,
        endParagraph: term.paragraph,
        end: term.offset + term.quote.length,
      });
      update({ busy: false, translation: data.translation });
    } catch (e) {
      update({ busy: false, error: (e as Error).message });
    }
  }

  /** Mouse selection: short spans are looked up, longer passages translated. */
  function selectedText() {
    if (pointerType.current !== "mouse") return;
    const chip = readSelectionIn(
      article.current,
      (text) => readingWords(text).length,
    );
    if (!chip) return;
    if (!lookupSelection(chip)) void translatePassage(chip);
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

  function flashThemeChange() {
    const root = readerRoot.current;
    if (!root) return;
    root.classList.add("reader-no-transition");
    void root.offsetHeight;
    requestAnimationFrame(() => root.classList.remove("reader-no-transition"));
  }

  function setting<K extends keyof ReaderSettings>(
    key: K,
    value: ReaderSettings[K],
  ) {
    if (key === "theme") flashThemeChange();
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function resetSettings() {
    flashThemeChange();
    setSettings(defaultReaderSettings);
  }

  useEffect(() => {
    try {
      localStorage.setItem("vokai-reader-settings", JSON.stringify(settings));
    } catch {
      /* optional preference */
    }
  }, [settings]);

  const modalOpen = showChapters || showSettings || Boolean(panel);
  useWakeLock(settings.wakeLock && wakeLockSupported);
  useAutoScroll({
    enabled: autoScroll,
    speed: settings.autoScrollSpeed,
    paused: modalOpen,
    onEnd: () => setAutoScroll(false),
  });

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

  const audiobook = useReaderAudiobook({
    endpoint,
    chapter,
    paragraphCount: paragraphs.length,
    visibleParagraph,
    articleRef: article,
    readingTitle: reading.title,
    chapterTitle: reading.chapter?.title,
    hasNextChapter: hasNextInIndex || hasRemoteNext,
    onNextChapter: () => void goNextChapter(true),
    autoPlay: autoPlayAudio,
    onAutoPlayHandled: onAutoPlayHandled,
    showPlayer: showAudioBar,
    setShowPlayer: setShowAudioBar,
  });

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
  const theme = resolveReaderTheme(settings.theme, prefersDark);
  const novel = reading.metadata?.novel;
  const novelTitle = readingNovelTitle(reading);
  const chapterTitle = reading.chapter?.title || reading.title;
  const chapterSubtitle = reading.chapter?.subtitle;
  const illustrations = new Map<
    number,
    NonNullable<typeof reading.chapter>["illustrations"]
  >();
  for (const item of reading.chapter?.illustrations ?? []) {
    // Out-of-range anchors are clamped so a figure is never dropped silently.
    const at = Math.min(
      Math.max(0, Math.trunc(item.paragraph)),
      paragraphs.length,
    );
    illustrations.set(at, [...(illustrations.get(at) ?? []), item]);
  }
  const figures = (at: number) =>
    (illustrations.get(at) ?? []).map((item, i) => (
      <ReadingFigure
        key={`figure-${at}-${item.assetKey}-${i}`}
        readingId={reading.id}
        illustration={item}
      />
    ));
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
      data-reader-theme={theme}
      data-reader-tone={readerThemeKind(theme)}
      style={
        {
          "--reader-page-width": readerWidths[settings.width],
          "--reader-font-family": fontCss,
          "--reader-font-size": settings.font,
          "--reader-line-height": lineHeightCss(settings),
          "--reader-paragraph-gap": `${settings.paragraphGap}em`,
          "--reader-letter-spacing": `${settings.letterSpacing}px`,
          "--reader-margin": `${settings.margin}px`,
          "--reader-weight": settings.weight,
          "--reader-align": settings.align,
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
      {settings.progressBar && (
        <div
          className="reader-topbar"
          role="progressbar"
          aria-label={
            reading.chapters.length > 1
              ? "Progreso del capítulo"
              : "Progreso de lectura"
          }
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(chapterProgress * 100)}
        >
          <span style={{ transform: `scaleX(${chapterProgress})` }} />
        </div>
      )}
      <div className="reader-layout">
        <section
          className="reader-page"
          aria-label="Texto original en inglés"
          ref={article}
        >
          <header className="reader-chapter-head">
            {novelTitle !== chapterTitle && (
              <p className="reader-novel-line">
                {novel?.cover && (
                  <NovelCover
                    readingId={reading.id}
                    novel={novel}
                    title={novelTitle}
                    className="reader-head-cover"
                  />
                )}
                <span>{novelTitle}</span>
              </p>
            )}
            <h1>{chapterTitle}</h1>
            {chapterSubtitle && (
              <p className="reader-subtitle">{chapterSubtitle}</p>
            )}
            <p className="reader-chapter-meta">
              {reading.author ? `${reading.author} · ` : ""}
              {reading.chapters.length > 1
                ? `Capítulo ${chapter + 1} de ${reading.chapters.length} · `
                : ""}
              {Math.round(chapterProgress * 100)} % del capítulo
              {reading.chapters.length > 1
                ? ` · ${Math.round(progress * 100)} % del libro`
                : ""}
              {settings.upcomingTranslations &&
                translated &&
                translated.total > 0 &&
                ` · Traducción ${Math.min(
                  100,
                  Math.round((translated.prepared / translated.total) * 100),
                )} %`}
            </p>
            {!focus && (
              <div className="reader-quick">
                <button
                  type="button"
                  aria-expanded={showWords}
                  onClick={() => setShowWords(!showWords)}
                >
                  Mi vocabulario{saved.length ? ` · ${saved.length}` : ""}
                </button>
                <button
                  type="button"
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails(!showDetails)}
                >
                  Datos de la lectura
                </button>
                <button
                  type="button"
                  aria-pressed={focus}
                  onClick={() => {
                    setFocus(true);
                    setShowSettings(false);
                    setShowChapters(false);
                    setShowWords(false);
                  }}
                >
                  Concentración
                </button>
              </div>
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
                  Fuente original{" "}
                  <ArrowUpRight
                    className="inline-icon"
                    size="1em"
                    aria-hidden
                  />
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
            onPointerDown={(event) => {
              pointerType.current = event.pointerType || "mouse";
            }}
            onPointerUp={() => window.setTimeout(selectedText, 0)}
          >
            {paragraphs.map((p, index) => {
              const marked = (byParagraph.get(index) ?? []).filter(
                (term) => term.status !== "consulted",
              );
              let offset = 0;
              return (
                <Fragment key={index}>
                  {figures(index)}
                  <p
                    data-paragraph={index}
                    data-speaking={
                      showAudioBar &&
                      audiobook.settings.follow &&
                      audiobook.paragraph === index
                        ? "true"
                        : undefined
                    }
                  >
                    {readingWords(p).map((word, i) => {
                      const prevOffset = offset;
                      const separator = p.slice(prevOffset, word.start);
                      offset = word.end;
                      const term = marked.find(
                        (t) => t.start <= word.start && t.end >= word.end,
                      );
                      const status = settings.highlights
                        ? (term?.status ?? "")
                        : "";
                      const passageRange = panel?.passage?.range;
                      const sepInPassage = spanInPassage(
                        passageRange,
                        index,
                        prevOffset,
                        word.start,
                      );
                      const inPassage = spanInPassage(
                        passageRange,
                        index,
                        word.start,
                        word.end,
                      );
                      const selected =
                        !passageRange &&
                        panel?.where.paragraph === index &&
                        panel.where.start <= word.start &&
                        panel.where.end >= word.end;
                      return (
                        <span key={word.start}>
                          {sepInPassage ? (
                            <span
                              className="reader-passage-gap"
                              data-passage="true"
                            >
                              {separator}
                            </span>
                          ) : (
                            separator
                          )}
                          <button
                            type="button"
                            tabIndex={i === 0 ? 0 : -1}
                            className="reader-token"
                            data-start={word.start}
                            data-context={
                              contextual(index, word.start, word.end) ||
                              undefined
                            }
                            data-status={status || undefined}
                            aria-pressed={selected}
                            data-passage={inPassage || undefined}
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
                    {spanInPassage(
                      panel?.passage?.range,
                      index,
                      offset,
                      p.length,
                    ) ? (
                      <span className="reader-passage-gap" data-passage="true">
                        {p.slice(offset)}
                      </span>
                    ) : (
                      p.slice(offset)
                    )}
                  </p>
                </Fragment>
              );
            })}
            {figures(paragraphs.length)}
          </div>
          <div className="learning-actions reader-chapter-actions">
            {chapter > 0 && (
              <button
                className="secondary"
                disabled={loadingNext}
                onClick={() => onChapter(chapter - 1)}
              >
                <ArrowLeft className="inline-icon" size="1em" aria-hidden />{" "}
                Capítulo anterior
              </button>
            )}
            {(hasNextInIndex || hasRemoteNext) && (
              <button
                className="primary"
                disabled={loadingNext}
                onClick={() => void goNextChapter()}
              >
                {loadingNext ? (
                  "Cargando siguiente capítulo…"
                ) : (
                  <>
                    {hasNextInIndex &&
                    reading.chapters[chapter + 1]?.loaded === false
                      ? "Descargar y leer siguiente capítulo"
                      : "Capítulo siguiente"}{" "}
                    <ArrowRight
                      className="inline-icon"
                      size="1em"
                      aria-hidden
                    />
                  </>
                )}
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
      {selectionChip && !panel && (
        <div
          className="reader-selection-chip"
          role="toolbar"
          aria-label="Acciones de la selección"
          style={
            {
              "--chip-left": `${selectionChip.rect.left + selectionChip.rect.width / 2}px`,
              "--chip-top": `${selectionChip.rect.bottom + 10}px`,
            } as CSSProperties
          }
        >
          {selectionChip.words <= 8 &&
            selectionChip.range.paragraph ===
              selectionChip.range.endParagraph && (
              <button
                type="button"
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => lookupSelection(selectionChip)}
              >
                Significado
              </button>
            )}
          <button
            type="button"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void translatePassage(selectionChip)}
          >
            Traducir
          </button>
        </div>
      )}
      {panel && (
        <ReaderLookupPanel
          panel={panel}
          readingTitle={reading.title}
          target={target}
          targetName={targetName}
          includedIn={includedIn}
          isSaved={isSaved}
          preparing={preparing}
          speaking={speaking}
          lookupCard={lookupCard}
          lookupHeading={lookupHeading}
          onClose={close}
          onRetryPassage={(chip) => void translatePassage(chip)}
          onRetryLookup={(where, form, rect, specific) =>
            void lookup(where, form, rect, specific)
          }
          onLookupContext={lookupInContext}
          onLookupExpression={(where, form, rect) =>
            void lookup(where, form, rect)
          }
          onTranslateSentence={(term) => void translateSentence(term)}
          onPronounce={(term) => void pronounce(term)}
          onTermAction={(term, action, meaning) =>
            void termAction(term, action, meaning)
          }
          onPrepare={(termId) => void prepare(termId)}
          onOpenDeck={onDeck}
          onOpenWords={() => {
            close();
            setShowWords(true);
          }}
        />
      )}
      {showAudioBar && (
        <ReaderAudioPlayer
          settings={audiobook.settings}
          onSettingChange={audiobook.updateSetting}
          playing={audiobook.playing}
          loading={audiobook.loading}
          paragraph={audiobook.current}
          paragraphCount={paragraphs.length}
          caption={audiobook.caption}
          error={audiobook.error}
          onToggle={audiobook.toggle}
          onPrevious={() => audiobook.step(-1)}
          onNext={() => audiobook.step(1)}
          onClose={() => {
            audiobook.stop();
            setShowAudioBar(false);
          }}
        />
      )}
      {focus ? (
        <button
          type="button"
          className="reader-focus-exit"
          onClick={() => setFocus(false)}
        >
          Salir de concentración
        </button>
      ) : (
        <ReaderBottomBar
          novelTitle={novelTitle}
          chapterTitle={chapterTitle}
          canPrev={chapter > 0}
          canNext={hasNextInIndex || hasRemoteNext}
          nextBusy={loadingNext}
          audioOpen={showAudioBar}
          drawerOpen={showChapters}
          settingsOpen={showSettings}
          settingsButton={settingsButton}
          onPrev={() => {
            close();
            onChapter(chapter - 1);
          }}
          onNext={() => void goNextChapter()}
          onHome={onBack}
          onAudio={() => {
            if (showAudioBar) audiobook.stop();
            else {
              setShowSettings(false);
              setShowChapters(false);
            }
            setShowAudioBar(!showAudioBar);
          }}
          onChapters={() => {
            setShowSettings(false);
            setShowChapters(true);
          }}
          onSettings={() => {
            setShowChapters(false);
            setShowSettings(!showSettings);
          }}
        />
      )}
      {showChapters && (
        <ChaptersDrawer
          readingId={reading.id}
          novel={novel}
          novelTitle={novelTitle}
          chapters={reading.chapters}
          current={chapter}
          onClose={() => setShowChapters(false)}
          onSelect={(index) => {
            setShowChapters(false);
            if (index === chapter) return;
            close();
            onChapter(index);
          }}
        />
      )}
      {showSettings && (
        <ReaderSettingsPopover
          settings={settings}
          wakeLockSupported={wakeLockSupported}
          autoScroll={autoScroll}
          onAutoScroll={setAutoScroll}
          onChange={setting}
          onReset={resetSettings}
          onClose={() => setShowSettings(false)}
          trigger={settingsButton}
        />
      )}
    </div>
  );
}
