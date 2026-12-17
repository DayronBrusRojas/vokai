"use client";

import { DeckSelect } from "./components/decks/deck-select";
import { LearningSwitch } from "./components/ui/learning-controls";
import { ReadingFilePicker } from "./components/reader/library/reading-file-picker";
import { GRAMMAR_ES } from "../src/domain/learning-labels";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  stages,
  maxGeneratedCards,
  type DeckDetail,
  type DeckSummary,
  type Stage,
  type VoiceId,
  type StudyCard,
} from "../src/domain/decks";
import type { ReadingLocation } from "../src/domain/reading";
import { CardEditor } from "./components/decks/card-editor";
import { ActivityCalendar } from "./components/study/activity-calendar";
import { maxPastedCharacters } from "../src/domain/contracts";
import { DocumentPreview } from "./components/decks/document-preview";
import { DeckGenerationDetails } from "./components/agents/generation-usage";
import {
  analysisStages,
  candidateKey,
  isUsable,
  type AnalysisView,
} from "../src/domain/document";
import { MazoDetail, MazoList } from "./components/decks/mazos";
import {
  loadStudyOptions,
  loadAudioSettings,
  MazoOptions,
} from "./components/study/maze-options";
import type { ActivityReport } from "../src/domain/activity";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { SettingsView } from "./components/settings/settings-view";
import { SelectMenu } from "./components/ui/select-menu";
import { StudyView } from "./components/study/study-view";
import { ReadingStatistics, ReadingWorkspace } from "./components/reader/readings";
import { LearningHome } from "./components/home/learning-home";
import Link from "next/link";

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
          headers:
            body instanceof FormData
              ? undefined
              : { "Content-Type": "application/json" },
          body: body instanceof FormData ? body : JSON.stringify(body),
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
  stage === "completed" ||
  stage === "error" ||
  stage === "paused" ||
  stage === "cancelled";

type View =
  | "home"
  | "library"
  | "readings"
  | "add"
  | "create"
  | "empty"
  | "manual"
  | "deck"
  | "study"
  | "explore"
  | "stats"
  | "settings";

const analysisSessionKey = "vokai-document-analysis";

function AnalysisProgress({
  status,
  startedAt,
}: {
  status?: AnalysisView;
  startedAt: number;
}) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const steps = Object.entries(analysisStages).filter(
    ([stage]) => stage !== "done",
  );
  const active = steps.findIndex(
    ([stage]) => stage === (status?.stage ?? "queued"),
  );
  const start = status?.startedAt ? Date.parse(status.startedAt) : startedAt;
  const elapsed = Math.max(0, Math.floor((now - start) / 1000));
  return (
    <section className="analysis-progress" aria-label="Progreso del análisis">
      <div className="learning-actions">
        <strong role="status">
          {steps[active]?.[1] ?? "Preparando el análisis"}
        </strong>
        <small className="muted">
          {Math.floor(elapsed / 60)} min {elapsed % 60} s
        </small>
      </div>
      <progress aria-label="Analizando la lectura" />
      <ol className="stepper">
        {steps.map(([stage, label], index) => (
          <li
            key={stage}
            className={`step ${index < active ? "done" : index === active ? "active" : ""}`}
            aria-current={index === active ? "step" : undefined}
          >
            <span className="step-dot" aria-hidden="true">
              {index < active ? <Check size={12} strokeWidth={2.5} /> : "·"}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const navigation = [
  ["home", "Inicio"],
  ["library", "Mazos"],
  ["readings", "Lecturas"],
  ["add", "Añadir"],
  ["stats", "Estadísticas"],
  ["settings", "Ajustes"],
] as const;

export function Workspace({
  urlEnabled,
  entry,
}: {
  urlEnabled: boolean;
  entry: "home" | "create" | "readings";
}) {
  const pendingDeckRequest = useRef<{ signature: string; id: string }>(
    undefined,
  );
  const [view, setView] = useState<View>(entry);
  const [readingImport, setReadingImport] = useState(entry === "readings");
  const [readingId, setReadingId] = useState("");
  const [passage, setPassage] = useState<ReadingLocation>();
  const [library, setLibrary] = useState<DeckSummary[]>([]);
  const [deck, setDeck] = useState<DeckDetail>();
  const [deckId, setDeckId] = useState("");
  const [pollVersion, setPollVersion] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statsDeck, setStatsDeck] = useState("");
  const [addTarget, setAddTarget] = useState("");
  const [editingCard, setEditingCard] = useState("");
  const [editingStudy, setEditingStudy] = useState("");
  const [studySession, setStudySession] = useState<{
    ids: string[];
    practice: boolean;
  }>();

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
    if (
      ![
        "home",
        "library",
        "explore",
        "stats",
        "create",
        "manual",
        "settings",
        "readings",
      ].includes(view)
    )
      return;
    const timer = setTimeout(() => {
      void refreshLibrary();
    }, 0);
    return () => clearTimeout(timer);
  }, [view, refreshLibrary]);

  const hasActiveDeck = library.some((item) => !isTerminalStage(item.stage));

  useEffect(() => {
    if ((view !== "library" && view !== "home") || !hasActiveDeck) return;
    const timer = setInterval(() => {
      void refreshLibrary();
    }, 2500);
    return () => clearInterval(timer);
  }, [view, hasActiveDeck, refreshLibrary]);

  useEffect(() => {
    if ((view !== "deck" && view !== "explore" && view !== "study") || !deckId)
      return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const result = await request<DeckDetail>(`/api/decks/${deckId}`);
        if (active) {
          setDeck(result);
          setError("");
          if (!isTerminalStage(result.stage)) {
            timer = setTimeout(tick, document.hidden ? 6000 : 2800);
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
      void refreshDeck(id)
        .then((result) => startSession(result))
        .catch((failure) => setError(errorMessage(failure)));
    } else {
      navigate("deck");
    }
  }

  async function startSession(selected: DeckDetail, practiceCount?: number) {
    setBusy(true);
    try {
      const options = loadStudyOptions(selected.id);
      const practice = practiceCount !== undefined;
      let ids: string[];
      if (practice) {
        ids = selected.cards.slice(0, practiceCount).map((card) => card.id);
      } else {
        const query = new URLSearchParams({
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          deck: selected.id,
        });
        const activity = await request<ActivityReport>(
          `/api/activity?${query}`,
        );
        let newLeft =
          options.newLimit - (activity.todayActivity?.newCards ?? 0);
        let reviewLeft =
          options.reviewLimit -
          ((activity.todayActivity?.reviews ?? 0) -
            (activity.todayActivity?.newCards ?? 0));
        const newIds = new Set(selected.newIds);
        ids = selected.dueIds.filter((id) =>
          newIds.has(id) ? newLeft-- > 0 : reviewLeft-- > 0,
        );
        if (options.order !== "deck") {
          const direction = options.order === "new" ? -1 : 1;
          ids.sort(
            (a, b) =>
              direction * (Number(newIds.has(a)) - Number(newIds.has(b))),
          );
        }
        if (!ids.length && selected.due) {
          setError(
            "Ya alcanzaste el límite de estudio de hoy. Puedes ajustarlo en Opciones o iniciar una práctica.",
          );
          return;
        }
      }
      setEditingStudy("");
      setStudySession({ ids, practice });
      navigate("study");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function openReading(id: string, reference?: StudyCard["readingReference"]) {
    setReadingId(id);
    setReadingImport(false);
    setPassage(
      reference
        ? {
            chapter: reference.chapter,
            paragraph: reference.paragraph,
            start: reference.offset,
            end: reference.offset + 1,
          }
        : undefined,
    );
    navigate("readings");
  }

  async function createDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const kind = fields.get("sourceKind");
    const file = fields.get("file");
    const targetDeckId = String(fields.get("targetDeckId") || "");
    const source =
      kind === "url"
        ? { kind: "url", url: fields.get("source") }
        : { kind: "text", text: fields.get("source") };
    try {
      const input = {
        title: targetDeckId
          ? (library.find((item) => item.id === targetDeckId)?.title ??
            deck?.title)
          : String(fields.get("title") || "") ||
            (kind === "file"
              ? ""
              : kind === "url"
                ? new URL(String(fields.get("source"))).pathname
                    .split("/")
                    .filter(Boolean)
                    .at(-1)
                    ?.replaceAll("-", " ")
                    .slice(0, 100) ||
                  new URL(String(fields.get("source"))).hostname
                : "Mi lectura en inglés"),
        ...(targetDeckId ? { targetDeckId } : {}),
        source,
        ...(kind === "url"
          ? fields.get("analysisId")
            ? {
                analysisId: fields.get("analysisId"),
                selectedCandidates: fields.getAll("selectedCandidates"),
              }
            : { automaticSource: true }
          : {}),
        level: fields.get("level"),
        maxCards: Number(fields.get("count")),
        voice: (fields.get("voice") || loadAudioSettings().voice) as VoiceId,
        speed: Number(fields.get("speed") || 1),
      };
      const signature = JSON.stringify({
        input,
        file:
          file instanceof File
            ? [file.name, file.size, file.lastModified]
            : null,
      });
      if (pendingDeckRequest.current?.signature !== signature) {
        pendingDeckRequest.current = { signature, id: crypto.randomUUID() };
      }
      const options = {
        ...input,
        requestId: pendingDeckRequest.current.id,
      };
      let body: typeof options | FormData = options;
      if (kind === "file" && file instanceof File) {
        body = new FormData();
        body.append("options", JSON.stringify(options));
        body.append("file", file);
      }
      const result = await request<{ id: string }>("/api/decks", "POST", body);
      pendingDeckRequest.current = undefined;
      openDeck(result.id);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function addManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = String(fields.get("deckId"));
    setBusy(true);
    setError("");
    try {
      const result = await request<{ card: { id: string } }>(
        `/api/decks/${id}`,
        "PATCH",
        {
          action: "manual",
          card: {
            id: crypto.randomUUID(),
            lemma: fields.get("lemma"),
            originalForm: fields.get("originalForm"),
            partOfSpeech: fields.get("partOfSpeech"),
            gloss: fields.get("gloss"),
            translation: fields.get("translation"),
            evidence: {
              text: fields.get("source"),
              translation: fields.get("sourceTranslation"),
            },
            example: {
              text: fields.get("example"),
              translation: fields.get("exampleTranslation"),
            },
          },
        },
      );
      openDeck(id);
      setEditingCard(result.card.id);
      navigate("explore");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function createEmpty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { id } = await request<{ id: string }>("/api/decks", "POST", {
        kind: "empty",
        requestId: crypto.randomUUID(),
        title: fields.get("title"),
      });
      openDeck(id);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function explore(id: string) {
    if (id !== deckId) setDeck(undefined);
    setDeckId(id);
    setEditingCard("");
    navigate("explore");
  }

  async function updateGeneration(
    action: "retry" | "pause" | "cancel" | "retryFailed",
  ) {
    setBusy(true);
    try {
      await request(`/api/decks/${deckId}`, "PATCH", { action });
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
    <div className="shell workspace-editorial">
      <header className="header" hidden={view === "study"}>
        <div className="header-inner">
          <button
            type="button"
            className="logo"
            onClick={() => navigate("home")}
          >
            <span className="logo-mark" aria-hidden="true">
              V
            </span>
            <span>
              vokai<span className="logo-dot">.</span>
            </span>
          </button>
          <nav aria-label="Principal">
            {navigation.map(([destination, label]) => {
              const active =
                view === destination ||
                (destination === "library" && view === "deck") ||
                (destination === "add" &&
                  (view === "create" || view === "empty" || view === "manual"));
              return (
                <button
                  type="button"
                  key={destination}
                  className={active ? "nav-active" : ""}
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    setAddTarget("");
                    setReadingImport(false);
                    setReadingId("");
                    navigate(destination);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main>
        {view === "home" && (
          <LearningHome
            decks={library}
            loading={loading}
            error={error}
            onCreate={() => {
              setAddTarget("");
              navigate("create");
            }}
            onImport={() => {
              setReadingId("");
              setReadingImport(true);
              navigate("readings");
            }}
            onRead={openReading}
            onDeck={openDeck}
            onLibrary={() => navigate("library")}
          />
        )}
        {view === "add" && (
          <section className="reading-library">
            <h1>Añadir</h1>
            <div className="reading-entry-options">
              <button
                className="reading-list-button"
                onClick={() => navigate("create")}
              >
                <strong>Generar un mazo</strong>
                <small>Tarjetas automáticas a partir de un texto.</small>
              </button>
              <button
                className="reading-list-button"
                onClick={() => {
                  setReadingId("");
                  setReadingImport(true);
                  navigate("readings");
                }}
              >
                <strong>Importar una lectura</strong>
                <small>Lectura y selección de vocabulario.</small>
              </button>
            </div>
          </section>
        )}
        {view === "readings" && (
          <ReadingWorkspace
            urlEnabled={urlEnabled}
            initialImport={readingImport}
            initialReading={readingId}
            initialPassage={readingId ? passage : undefined}
            decks={library}
            onDeck={openDeck}
          />
        )}
        {view === "library" && (
          <>
            <MazoList
              library={library}
              loading={loading}
              error={error}
              onOpen={openDeck}
              onCreate={() => navigate("empty")}
              onGenerate={() => {
                setAddTarget("");
                navigate("create");
              }}
              onManual={() => {
                setAddTarget("");
                navigate("manual");
              }}
              onDelete={removeDeck}
              onExplore={explore}
              onDetails={openDeck}
            />
            <ActivityCalendar />
          </>
        )}

        {view === "empty" && (
          <section className="learning-page">
            <button className="back" onClick={() => navigate("library")}>
              <ArrowLeft className="inline-icon" size="1em" aria-hidden /> Mazos
            </button>
            <h1>Crear mazo</h1>
            <form className="learning-form" onSubmit={createEmpty}>
              <label>
                Nombre
                <input name="title" maxLength={100} required />
              </label>
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={busy}>
                Crear mazo
              </button>
            </form>
          </section>
        )}

        {view === "manual" && (
          <section className="learning-page">
            <button className="back" onClick={() => navigate("library")}>
              <ArrowLeft className="inline-icon" size="1em" aria-hidden /> Mazos
            </button>
            <h1>Añadir tarjeta</h1>
            <form className="learning-form" onSubmit={addManual}>
              <DeckSelect
                decks={library}
                name="deckId"
                value={addTarget}
                onChange={setAddTarget}
                required
              />
              <label>
                Lema
                <input name="lemma" required maxLength={120} />
              </label>
              <label>
                Forma en la oración
                <input name="originalForm" required maxLength={120} />
              </label>
              <label>
                Categoría gramatical
                <input name="partOfSpeech" required maxLength={60} />
              </label>
              <label>
                Definición en inglés
                <input name="gloss" required maxLength={500} />
              </label>
              <label>
                Significado en español
                <input name="translation" required maxLength={500} />
              </label>
              <label>
                Oración original
                <textarea name="source" required maxLength={600} rows={2} />
              </label>
              <label>
                Traducción de la oración
                <textarea
                  name="sourceTranslation"
                  required
                  maxLength={600}
                  rows={2}
                />
              </label>
              <label>
                Ejemplo en inglés
                <textarea name="example" required maxLength={600} rows={2} />
              </label>
              <label>
                Traducción del ejemplo
                <textarea
                  name="exampleTranslation"
                  required
                  maxLength={600}
                  rows={2}
                />
              </label>
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={busy}>
                Guardar tarjeta
              </button>
            </form>
          </section>
        )}

        {view === "stats" && (
          <section className="learning-page">
            <h1>Estadísticas</h1>
            <DeckSelect
              decks={library}
              value={statsDeck}
              onChange={setStatsDeck}
              empty="Todos los mazos"
            />
            <ActivityCalendar
              key={statsDeck}
              detailed
              deckId={statsDeck}
              pending={library
                .filter((item) => !statsDeck || item.id === statsDeck)
                .reduce((sum, item) => sum + item.due, 0)}
            />
            <ReadingStatistics />
          </section>
        )}

        {view === "explore" && (
          <section className="learning-page">
            <h1>Explorar tarjetas</h1>
            <DeckSelect decks={library} value={deckId} onChange={explore} />
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {deck?.id === deckId && deck.stage === "completed" && (
              <DeckView
                key={deck.id}
                deck={deck}
                library={library}
                initialCardId={editingCard}
                onRefresh={() => refreshDeck(deck.id)}
              />
            )}
          </section>
        )}

        {view === "create" && (
          <CreateForm
            library={library}
            targetDeckId={addTarget}
            onTarget={setAddTarget}
            urlEnabled={urlEnabled}
            busy={busy}
            onSubmit={createDeck}
            error={error}
            onBack={() => navigate("library")}
            onAgentSettings={() => navigate("settings")}
          />
        )}

        {view === "settings" && <SettingsView library={library} />}

        {view === "deck" && (
          <>
            <button
              type="button"
              className="back icon-btn"
              onClick={() => navigate("library")}
            >
              <ArrowLeft size={15} />
              <span>Volver a mis mazos</span>
            </button>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {deck ? (
              deck.stage === "completed" ? (
                deck.targetDeckId ? (
                  <section className="learning-page">
                    <h1>Generación completada</h1>
                    <button
                      className="primary"
                      onClick={() => openDeck(deck.targetDeckId!)}
                    >
                      Abrir mazo de destino
                    </button>
                  </section>
                ) : (
                  <>
                    <MazoDetail
                      key={`detail-${deck.id}`}
                      deck={deck}
                      onStudy={() => void startSession(deck)}
                      busy={busy}
                      onGenerate={() => {
                        setAddTarget(deck.id);
                        navigate("create");
                      }}
                      onManual={() => {
                        setAddTarget(deck.id);
                        navigate("manual");
                      }}
                      onExplore={() => explore(deck.id)}
                      onRead={openReading}
                      onUpdate={async (title, description) => {
                        await request(`/api/decks/${deck.id}`, "PATCH", {
                          action: "details",
                          title,
                          description,
                        });
                        await refreshDeck(deck.id);
                      }}
                    />
                    <MazoOptions
                      key={`options-${deck.id}`}
                      id={deck.id}
                      total={deck.total}
                      onPractice={(count) => void startSession(deck, count)}
                    />
                    <DeckGenerationDetails
                      key={`generation-${deck.id}`}
                      deck={deck}
                    />
                    {Boolean(
                      deck.progress.metrics?.failedCandidateKeys?.length,
                    ) && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => void updateGeneration("retryFailed")}
                      >
                        Reintentar{" "}
                        {deck.progress.metrics?.failedCandidateKeys?.length}{" "}
                        tarjetas pendientes
                      </button>
                    )}
                  </>
                )
              ) : (
                <GenerationView
                  deck={deck}
                  busy={busy}
                  onRetry={() => void updateGeneration("retry")}
                  onPause={() => void updateGeneration("pause")}
                  onCancel={() => void updateGeneration("cancel")}
                  onStudy={() => void startSession(deck)}
                  onCreateNew={() => navigate("create")}
                />
              )
            ) : (
              !error && <p className="muted">Abriendo mazo…</p>
            )}
          </>
        )}

        {view === "study" && deck && studySession && (
          <StudyView
            key={deck.id}
            deck={deck}
            ids={studySession.ids}
            practice={studySession.practice}
            onReadSource={openReading}
            onBack={() => {
              void refreshDeck(deck.id);
              navigate("deck");
            }}
            onCompleted={() => refreshDeck(deck.id)}
            onEdit={deck.stage === "completed" ? setEditingStudy : undefined}
            editing={Boolean(editingStudy)}
          />
        )}
        {view === "study" &&
          deck &&
          editingStudy &&
          (() => {
            const card = deck.cards.find((item) => item.id === editingStudy);
            return (
              card && (
                <CardEditor
                  key={card.id}
                  card={card}
                  deckId={deck.id}
                  onUpdated={() => refreshDeck(deck.id)}
                  onClose={() => setEditingStudy("")}
                />
              )
            );
          })()}
      </main>

      <footer hidden={view === "study"}>
        <Link href="/">Portada de Vokai</Link>
        <span>READ. DISCOVER. REMEMBER.</span>
        <span>Vokai</span>
      </footer>
    </div>
  );
}

const LEVEL_OPTIONS = [
  { value: "A1", label: "A1 · Principiante" },
  { value: "A2", label: "A2 · Básico" },
  { value: "B1", label: "B1 · Intermedio" },
  { value: "B2", label: "B2 · Intermedio alto" },
  { value: "C1", label: "C1 · Avanzado" },
  { value: "C2", label: "C2 · Maestría" },
];
const VOICE_OPTIONS = [
  { value: "", label: "Usar mi preferencia de Ajustes" },
  { value: "af_heart", label: "Estados Unidos · Heart" },
  { value: "am_michael", label: "Estados Unidos · Michael" },
  { value: "bf_emma", label: "Reino Unido · Emma" },
  { value: "bm_george", label: "Reino Unido · George" },
];
const SPEED_OPTIONS = [
  { value: "0.85", label: "0,85× (más pausada)" },
  { value: "1", label: "1× (natural)" },
  { value: "1.15", label: "1,15× (ágil)" },
];

function CreateForm({
  library,
  targetDeckId,
  onTarget,
  urlEnabled,
  busy,
  onSubmit,
  error,
  onBack,
  onAgentSettings,
}: {
  library: DeckSummary[];
  targetDeckId: string;
  onTarget: (id: string) => void;
  urlEnabled: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error: string;
  onBack: () => void;
  onAgentSettings: () => void;
}) {
  const [kind, setKind] = useState<"text" | "url" | "file">(
    urlEnabled ? "url" : "text",
  );
  const [inspectSource, setInspectSource] = useState(false);
  const [count, setCount] = useState(10);
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState("B1");
  const [voice, setVoice] = useState("");
  const [speed, setSpeed] = useState("1");
  const [analysisId, setAnalysisId] = useState("");
  const [analysis, setAnalysis] = useState<AnalysisView>();
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStart, setAnalysisStart] = useState(0);
  const [analysisPoll, setAnalysisPoll] = useState(0);
  const [analysisError, setAnalysisError] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const result = analysis?.result;
  const canGenerate =
    kind !== "url" ||
    !inspectSource ||
    Boolean(result && isUsable(result.state) && included.length);
  const maxAllowed =
    kind === "url" && inspectSource
      ? Math.min(maxGeneratedCards, included.length)
      : maxGeneratedCards;
  const requested = canGenerate ? Math.min(count, maxAllowed) : count;

  useEffect(() => {
    if (!urlEnabled) return;
    const timer = setTimeout(() => {
      try {
        const initial = sessionStorage.getItem("vokai-start-url");
        if (initial) {
          sessionStorage.removeItem("vokai-start-url");
          setUrl(initial);
        }
      } catch {
        /* The form also works without browser storage. */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [urlEnabled]);

  useEffect(() => {
    if (!urlEnabled || !inspectSource) return;
    let live = true;
    try {
      const saved = sessionStorage.getItem(analysisSessionKey);
      if (saved) {
        void request<AnalysisView & { url: string; level: string }>(
          `/api/analysis?id=${encodeURIComponent(saved)}`,
        )
          .then((status) => {
            if (!live) return;
            setUrl(status.url);
            setLevel(status.level);
            setAnalysis(status);
            setIncluded(status.result?.candidates.map(candidateKey) ?? []);
            setAnalysisStart(Date.now());
            setAnalyzing(status.stage !== "done");
            setAnalysisId(status.id);
          })
          .catch(() => {});
      }
    } catch {
      /* The form also works without browser storage. */
    }
    return () => {
      live = false;
    };
  }, [urlEnabled, inspectSource]);

  useEffect(() => {
    if (!analysisId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const pollStarted = Date.now();
    async function poll() {
      try {
        const status = await request<AnalysisView>(
          `/api/analysis?id=${analysisId}`,
        );
        if (!live) return;
        setAnalysis(status);
        if (status.stage === "done") {
          setIncluded(status.result?.candidates.map(candidateKey) ?? []);
          setAnalyzing(false);
        } else if (Date.now() - pollStarted > 12 * 60_000) {
          setAnalysisError(
            "El análisis aún no termina. Comprueba que el worker esté activo y pulsa Consultar análisis.",
          );
          setAnalyzing(false);
        } else {
          timer = setTimeout(poll, 1500);
        }
      } catch (failure) {
        if (live) {
          setAnalyzing(false);
          setAnalysisError(errorMessage(failure));
        }
      }
    }
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [analysisId, analysisPoll]);

  function resetAnalysis() {
    setAnalysisId("");
    setAnalysis(undefined);
    setIncluded([]);
    setAnalysisError("");
    try {
      sessionStorage.removeItem(analysisSessionKey);
    } catch {
      /* Optional browser storage. */
    }
  }

  async function startAnalysis() {
    if (analysisId && !result) {
      setAnalysisError("");
      setAnalyzing(true);
      setAnalysisPoll((value) => value + 1);
      return;
    }
    resetAnalysis();
    setAnalysisStart(Date.now());
    setAnalyzing(true);
    try {
      const response = await request<{ id: string }>("/api/analysis", "POST", {
        url,
        level,
        refresh: Boolean(result),
      });
      setAnalysisId(response.id);
      try {
        sessionStorage.setItem(analysisSessionKey, response.id);
      } catch {
        /* Optional browser storage. */
      }
    } catch (failure) {
      setAnalysisError(errorMessage(failure));
      setAnalyzing(false);
    }
  }

  return (
    <>
      <button type="button" className="back icon-btn" onClick={onBack}>
        <ArrowLeft size={15} />
        <span>Mazos</span>
      </button>
      <section className="heading creation-heading">
        <h1>Crea tu mazo</h1>
        <p className="lead">
          Elige algo que quieras leer. Vokai seleccionará vocabulario y
          preparará las tarjetas para que puedas estudiarlo.
        </p>
      </section>

      <form
        className="panel form"
        onSubmit={(event) => {
          if (!canGenerate) {
            event.preventDefault();
            return;
          }
          void onSubmit(event);
        }}
      >
        <div
          className="segmented source-segment"
          role="group"
          aria-label="Tipo de fuente"
        >
          <input type="hidden" name="sourceKind" value={kind} />
          {urlEnabled && (
            <button
              type="button"
              className={kind === "url" ? "seg-btn active" : "seg-btn"}
              aria-pressed={kind === "url"}
              disabled={analyzing}
              onClick={() => setKind("url")}
            >
              Enlace
            </button>
          )}
          <button
            type="button"
            className={kind === "text" ? "seg-btn active" : "seg-btn"}
            aria-pressed={kind === "text"}
            disabled={analyzing}
            onClick={() => setKind("text")}
          >
            Texto
          </button>
          <button
            type="button"
            className={kind === "file" ? "seg-btn active" : "seg-btn"}
            aria-pressed={kind === "file"}
            disabled={analyzing}
            onClick={() => setKind("file")}
          >
            Documento
          </button>
        </div>

        {kind === "text" ? (
          <label>
            Texto en inglés
            <textarea
              name="source"
              rows={7}
              placeholder="Párrafo, escena o capítulo…"
              minLength={20}
              maxLength={maxPastedCharacters}
              required
            />
            <small>De 20 a 60.000 caracteres.</small>
          </label>
        ) : kind === "file" ? (
          <div>
            <ReadingFilePicker disabled={busy} />
            <small>
              El mazo se prepara con los primeros 60.000 caracteres.
            </small>
          </div>
        ) : (
          <label>
            Enlace a la lectura
            <input
              name="source"
              type="url"
              value={url}
              readOnly={analyzing}
              onChange={(event) => {
                setUrl(event.target.value);
                resetAnalysis();
              }}
              placeholder="https://…"
              maxLength={2048}
              required
            />
            <small>
              Si la página requiere iniciar sesión, pega un fragmento o sube el
              archivo.
            </small>
          </label>
        )}

        <div className="form-grid">
          <SelectMenu
            label="Tu nivel de inglés"
            name="level"
            value={level}
            disabled={analyzing}
            options={LEVEL_OPTIONS}
            onChange={(next) => {
              setLevel(next);
              resetAnalysis();
            }}
          />
        </div>

        {kind === "url" && (
          <LearningSwitch
            checked={inspectSource}
            disabled={analyzing}
            onChange={setInspectSource}
          >
            Revisar y elegir vocabulario
          </LearningSwitch>
        )}
        {kind === "url" && inspectSource && (
          <>
            {analyzing && (
              <AnalysisProgress status={analysis} startedAt={analysisStart} />
            )}
            {analysisError && (
              <p className="alert" role="alert">
                {analysisError}
              </p>
            )}
            {analysisError.includes("Tus agentes") && (
              <button
                type="button"
                className="secondary"
                onClick={onAgentSettings}
              >
                Abrir Tus agentes
              </button>
            )}
            {!analyzing && (
              <div className="learning-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={!url.trim() || busy}
                  onClick={() => void startAnalysis()}
                >
                  {result
                    ? "Volver a analizar"
                    : analysisId
                      ? "Consultar análisis"
                      : "Analizar lectura"}
                </button>
                {((result && !isUsable(result.state)) || analysisError) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setKind("text")}
                  >
                    Pegar texto
                  </button>
                )}
              </div>
            )}
            {result && (
              <DocumentPreview
                result={result}
                included={included}
                knownLemmas={analysis?.knownLemmas}
                onSelect={setIncluded}
                onToggle={(key) =>
                  setIncluded((current) =>
                    current.includes(key)
                      ? current.filter((item) => item !== key)
                      : [...current, key],
                  )
                }
              />
            )}
            {canGenerate && (
              <>
                <input type="hidden" name="analysisId" value={analysisId} />
                {included.map((key) => (
                  <input
                    type="hidden"
                    key={key}
                    name="selectedCandidates"
                    value={key}
                  />
                ))}
                <p className="muted">
                  {included.length < count
                    ? `Se pueden preparar hasta ${included.length} tarjetas con la selección actual.`
                    : `Se solicitarán hasta ${requested} tarjetas.`}{" "}
                </p>
              </>
            )}
          </>
        )}

        {canGenerate && (
          <>
            <DeckSelect
              decks={library}
              label="Mazo de destino"
              empty="Crear un mazo nuevo"
              name="targetDeckId"
              value={targetDeckId}
              onChange={onTarget}
            />
            {!targetDeckId && (
              <label>
                Nombre del mazo
                <input
                  name="title"
                  key={result?.title ?? "manual-title"}
                  defaultValue={result?.title?.slice(0, 100) ?? ""}
                  placeholder="Ej. Capítulo 3 · La puerta del farol"
                  maxLength={100}
                />
              </label>
            )}
          </>
        )}

        {canGenerate && (
          <label>
            Cantidad de tarjetas (hasta {maxAllowed})
            <div className="count-picker">
              {[...new Set([10, 25, 30, 50, 70, 100, maxAllowed])]
                .filter((preset) => preset <= maxAllowed)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`pill-btn ${requested === preset ? "active" : ""}`}
                    aria-pressed={requested === preset}
                    onClick={() => setCount(preset)}
                  >
                    {preset === maxAllowed
                      ? kind === "url" && inspectSource
                        ? `${preset} · Todos los disponibles`
                        : `${preset} · Límite actual`
                      : preset === 10
                        ? "10 · Rápido"
                        : String(preset)}
                  </button>
                ))}
              <input
                name="count"
                type="number"
                min={1}
                max={maxAllowed}
                value={requested}
                onChange={(e) =>
                  setCount(
                    Math.max(
                      1,
                      Math.min(maxAllowed, Number(e.target.value) || 1),
                    ),
                  )
                }
                aria-label="Cantidad exacta de tarjetas"
                required
              />
            </div>
          </label>
        )}

        {canGenerate && (
          <>
            <details>
              <summary>Opciones avanzadas</summary>
              <div className="form-grid">
                <SelectMenu
                  label="Voz de pronunciación"
                  name="voice"
                  value={voice}
                  options={VOICE_OPTIONS}
                  onChange={setVoice}
                />
                <SelectMenu
                  label="Velocidad de pronunciación"
                  name="speed"
                  value={speed}
                  options={SPEED_OPTIONS}
                  onChange={setSpeed}
                />
              </div>
            </details>

            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {error.includes("Tus agentes") && (
              <button
                type="button"
                className="secondary"
                onClick={onAgentSettings}
              >
                Abrir Tus agentes
              </button>
            )}

            <button type="submit" className="primary icon-btn" disabled={busy}>
              <span>{busy ? "Preparando…" : "Crear mi mazo"}</span>
              <ArrowRight size={16} strokeWidth={2.5} />
            </button>
          </>
        )}
      </form>
    </>
  );
}

function GenerationView({
  deck,
  busy,
  onRetry,
  onPause,
  onCancel,
  onStudy,
  onCreateNew,
}: {
  deck: DeckDetail;
  busy: boolean;
  onRetry: () => void;
  onPause: () => void;
  onCancel: () => void;
  onStudy: () => void;
  onCreateNew: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const metrics = deck.progress.metrics;
  const cardsDone =
    deck.progress.cardsCompleted ??
    metrics?.cardsCompleted ??
    deck.cards.length;
  const audiosDone =
    deck.progress.audiosGenerated ?? metrics?.audiosGenerated ?? 0;
  const imagesDone = deck.progress.imagesFound ?? metrics?.imagesFound ?? 0;
  const warnings = deck.progress.warnings ?? metrics?.warnings ?? [];
  const requested = deck.cardsRequested ?? deck.progress.total;
  const selected = metrics?.candidatesSelected;
  const active = !isTerminalStage(deck.stage);
  const elapsedSeconds =
    (metrics?.linguisticCompletedMs ?? metrics?.totalMs ?? 0) / 1000;
  const cardsPerMinute =
    cardsDone && elapsedSeconds ? (60 * cardsDone) / elapsedSeconds : 0;
  const mediaFinished = deck.cards.filter(
    (card) =>
      card.mediaCheckpoint?.image &&
      card.mediaCheckpoint?.audio &&
      card.audioStatus === "ready" &&
      ["attached", "omitted"].includes(card.imageStatus),
  ).length;
  const imagePending = deck.cards.filter(
    (card) => card.mediaCheckpoint?.image === false,
  ).length;
  const audioPending = deck.cards.filter(
    (card) => card.mediaCheckpoint?.audio === false,
  ).length;
  const imageWork = active ? deck.progress.mediaWork?.image : undefined;
  const audioWork = active ? deck.progress.mediaWork?.audio : undefined;
  const mediaChecked = (medium: "image" | "audio") =>
    deck.cards.filter((card) => card.mediaCheckpoint?.[medium]).length;
  const stageCounts = [
    ["Vocabulario seleccionado", selected, requested],
    ["Significados y ejemplos", metrics?.meaningsValidated, selected],
    ["Traducciones", metrics?.translationsValidated, selected],
    ["Fonética", metrics?.phoneticsResolved, selected],
    ["Imágenes revisadas", mediaChecked("image"), cardsDone],
    ["Tarjetas con audio procesado", mediaChecked("audio"), cardsDone],
    ["Tarjetas validadas y publicadas", cardsDone, selected],
  ] as const;

  return (
    <div className="gen-shell">
      <section className="panel" aria-live="polite">
        <h1>{deck.title}</h1>
        <h2 className="gen-stage-title">{stages[deck.stage]}</h2>

        {deck.stage === "cancelled" ? (
          <p className="muted">
            Generación cancelada. Se guardaron {cardsDone} tarjetas validadas.
          </p>
        ) : deck.stage === "error" || deck.stage === "paused" ? (
          <div className="form">
            <p className="alert" role="alert">
              {deck.error ||
                "Se guardaron las tarjetas listas. Puedes reanudar el trabajo cuando quieras."}
            </p>
            <div className="action-bar">
              <button
                type="button"
                className="primary icon-btn"
                disabled={busy}
                onClick={onRetry}
              >
                <RefreshCw size={16} />
                <span>{busy ? "Reanudando…" : "Reanudar"}</span>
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
              aria-label="Candidatos procesados"
            />
            <div className="gen-counters">
              <div className="counter-box">
                <strong>
                  {cardsDone}
                  {requested ? ` / ${requested}` : ""}
                </strong>
                <span>tarjetas listas para estudiar</span>
              </div>
              <div className="counter-box">
                <strong>{audiosDone}</strong>
                <span>audios disponibles</span>
              </div>
              <div className="counter-box">
                <strong>{imagesDone}</strong>
                <span>imágenes disponibles</span>
              </div>
            </div>

            <p className="muted">
              Audio en proceso en {audioPending} tarjetas · Imágenes en proceso
              en {imagePending} tarjetas
            </p>
            {active && (
              <p className="muted">
                Puedes seguir leyendo y volver a este mazo más tarde.
              </p>
            )}
            <details className="generation-details">
              <summary>Detalles de preparación</summary>
              <p className="muted">
                {metrics?.providerId === "antigravity"
                  ? "Antigravity"
                  : (metrics?.providerId ?? "Agente pendiente")}
                {metrics?.model ? ` · ${metrics.model}` : ""}
                {metrics?.totalMs === undefined
                  ? ""
                  : ` · ${Math.round(metrics.totalMs / 1000)} s registrados`}
              </p>
              <dl className="learning-metrics">
                <div>
                  <dt>Tarjetas con audio e imagen resueltos</dt>
                  <dd>
                    {mediaFinished} / {cardsDone}
                  </dd>
                </div>
                <div>
                  <dt>Recursos por procesar</dt>
                  <dd>
                    Audio {audioPending} · Imagen {imagePending}
                  </dd>
                </div>
                <div>
                  <dt>Imágenes pendientes de una fuente autorizada</dt>
                  <dd>{metrics?.visualMetrics?.imagesPending ?? 0}</dd>
                </div>
                {cardsPerMinute > 0 && (
                  <div>
                    <dt>Ritmo de publicación</dt>
                    <dd>
                      {cardsPerMinute.toLocaleString("es", {
                        maximumFractionDigits: 1,
                      })}{" "}
                      tarjetas/min
                    </dd>
                  </div>
                )}
                {stageCounts.map(([label, done, total]) => (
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
          </>
        )}

        <div className="learning-actions">
          {!deck.targetDeckId && deck.due > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={onStudy}
            >
              Empezar a estudiar
            </button>
          )}
          {!isTerminalStage(deck.stage) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={onPause}
            >
              Pausar generación
            </button>
          )}
          {(deck.stage === "paused" || !isTerminalStage(deck.stage)) &&
            !confirmCancel && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmCancel(true)}
              >
                Cancelar generación
              </button>
            )}
        </div>
        {confirmCancel &&
          (deck.stage === "paused" || !isTerminalStage(deck.stage)) && (
            <div className="delete-confirm">
              <p>
                Se conservarán las tarjetas validadas. Este trabajo dejará de
                generar tarjetas.
              </p>
              <div className="learning-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setConfirmCancel(false)}
                >
                  Volver
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setConfirmCancel(false);
                    onCancel();
                  }}
                >
                  Confirmar cancelación
                </button>
              </div>
            </div>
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
                  {audioWork === card.id
                    ? "generando audio"
                    : `${card.audio?.length ?? 0} audios`}{" "}
                  ·{" "}
                  {imageWork?.cardId === card.id
                    ? imageWork.action === "generating"
                      ? "generando ilustración"
                      : "buscando imagen"
                    : card.imageStatus === "attached"
                      ? card.image?.source === "generated"
                        ? "ilustración IA"
                        : "con imagen"
                      : card.imageStatus === "omitted"
                        ? "sin imagen prevista"
                        : card.mediaCheckpoint?.image === false
                          ? "imagen por procesar"
                          : card.imageStatus === "pending"
                            ? "ilustración pendiente"
                            : card.imageResolution?.reason?.match(
                                  /tiempo|validarse|descargarse/i,
                                )
                              ? "error de imagen"
                              : "sin coincidencia visual"}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}
      <DeckGenerationDetails deck={deck} />
    </div>
  );
}

const difficultyLabels = { low: "Baja", medium: "Media", high: "Alta" };
const DIFFICULTY_FILTERS = [
  { value: "", label: "Todas" },
  ...Object.entries(difficultyLabels).map(([value, label]) => ({
    value,
    label,
  })),
];
const FREQUENCY_FILTERS = [
  { value: "", label: "Todas" },
  { value: "source", label: "Verificada" },
  { value: "estimate", label: "Estimada" },
  { value: "unknown", label: "Sin datos" },
];
const MEDIA_FILTERS = [
  { value: "", label: "Todas" },
  { value: "with-image", label: "Con imagen" },
  { value: "pending", label: "Pendiente de IA" },
  { value: "no-image", label: "Sin imagen" },
  { value: "no-audio", label: "Sin audio completo" },
];
const LEARNING_FILTERS = [
  { value: "", label: "Todos" },
  { value: "new", label: "Nuevas" },
  { value: "learning", label: "Aprendiendo" },
  { value: "review", label: "En repaso" },
];

function DeckView({
  deck,
  library,
  initialCardId,
  onRefresh,
}: {
  deck: DeckDetail;
  library: DeckSummary[];
  initialCardId: string;
  onRefresh: () => Promise<DeckDetail>;
}) {
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [frequency, setFrequency] = useState("");
  const [mediaFilter, setMediaFilter] = useState("");
  const [learning, setLearning] = useState("");
  const [editing, setEditing] = useState(initialCardId);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [busyCardId, setBusyCardId] = useState("");
  const [error, setError] = useState("");
  const [moving, setMoving] = useState("");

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
    if (mediaFilter === "pending" && card.imageStatus !== "pending")
      return false;
    if (mediaFilter === "no-image" && card.imageStatus === "attached")
      return false;
    if (mediaFilter === "no-audio" && card.audioStatus === "ready")
      return false;
    const interval = deck.reviewStates[card.id];
    if (
      learning &&
      learning !==
        (interval === undefined
          ? "new"
          : interval === 0
            ? "learning"
            : "review")
    )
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

  async function move(cardId: string, target: string) {
    setBusyCardId(cardId);
    setError("");
    try {
      await request(`/api/decks/${deck.id}`, "PATCH", {
        action: "moveCard",
        cardId,
        target,
      });
      setMoving("");
      if (editing === cardId) setEditing("");
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyCardId("");
    }
  }

  return (
    <>
      <div className="filters">
        <label>
          Buscar
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Palabra, traducción o etiqueta"
          />
        </label>
        <SelectMenu
          label="Dificultad"
          value={difficulty}
          options={DIFFICULTY_FILTERS}
          onChange={setDifficulty}
        />
        <SelectMenu
          label="Frecuencia"
          value={frequency}
          options={FREQUENCY_FILTERS}
          onChange={setFrequency}
        />
        <SelectMenu
          label="Imagen"
          value={mediaFilter}
          options={MEDIA_FILTERS}
          onChange={setMediaFilter}
        />
        <SelectMenu
          label="Estado de aprendizaje"
          value={learning}
          options={LEARNING_FILTERS}
          onChange={setLearning}
        />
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
            <div className="explorer-card-name">
              <button
                lang="en"
                className="mazo-title"
                onClick={() => setEditing(editing === card.id ? "" : card.id)}
              >
                {card.originalForm}
              </button>
              <span>{card.translation}</span>
              <small className="muted">
                {GRAMMAR_ES[card.partOfSpeech] ?? card.partOfSpeech}
              </small>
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
                  <ArrowUp size={16} aria-hidden />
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
                  <ArrowDown size={16} aria-hidden />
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
              {library.some(
                (item) => item.id !== deck.id && item.stage === "completed",
              ) && (
                <button
                  className="secondary compact"
                  onClick={() => setMoving(moving === card.id ? "" : card.id)}
                  aria-expanded={moving === card.id}
                >
                  Mover
                </button>
              )}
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
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>

          {moving === card.id && (
            <form
              className="learning-form"
              onSubmit={(event) => {
                event.preventDefault();
                void move(
                  card.id,
                  String(new FormData(event.currentTarget).get("target")),
                );
              }}
            >
              <DeckSelect
                decks={library.filter((item) => item.id !== deck.id)}
                label="Mazo de destino"
                name="target"
                required
              />
              <button className="secondary" disabled={busyCardId === card.id}>
                Confirmar movimiento
              </button>
            </form>
          )}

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
