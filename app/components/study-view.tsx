"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DeckDetail, Rating } from "../../src/domain/decks";
import { nextReview } from "../../src/domain/review";
import { AudioControl } from "./audio-player";
import { ArrowLeftIcon, SlidersIcon } from "./icons";

interface StudyPrefs {
  imagePosition: "front" | "back" | "hidden";
  showIpa: boolean;
  showSpanishApprox: boolean;
  showSentenceOnFront: boolean;
  showTranslation: boolean;
  playbackRate: number;
}

const DEFAULT_PREFS: StudyPrefs = {
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentenceOnFront: false,
  showTranslation: true,
  playbackRate: 1,
};

const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "again", label: "Otra vez", key: "1" },
  { rating: "hard", label: "Difícil", key: "2" },
  { rating: "good", label: "Bien", key: "3" },
  { rating: "easy", label: "Fácil", key: "4" },
];

const DIFFICULTY_ES: Record<string, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

function HighlightedSentence({
  text,
  target,
}: {
  text: string;
  target: string;
}) {
  if (!target.trim()) return <>{text}</>;
  const index = text.toLowerCase().indexOf(target.toLowerCase());
  if (index < 0) return <>{text}</>;
  const before = text.slice(0, index);
  const match = text.slice(index, index + target.length);
  const after = text.slice(index + target.length);
  return (
    <>
      {before}
      <mark className="target-mark">{match}</mark>
      {after}
    </>
  );
}

async function patchReview(
  deckId: string,
  cardId: string,
  eventId: string,
  rating: Rating,
  activeMs: number,
  expectedInterval: number,
) {
  const response = await fetch(`/api/decks/${deckId}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "review",
      cardId,
      eventId,
      rating,
      activeMs,
      expectedInterval,
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "No se pudo guardar el repaso.");
  }
  return data;
}

export function StudyView({
  deck,
  onBack,
  onCompleted,
  onEdit,
  editing,
  ids,
  practice,
  autoAudio,
}: {
  deck: DeckDetail;
  onBack: () => void;
  onCompleted: () => Promise<DeckDetail>;
  onEdit: (cardId: string) => void;
  editing: boolean;
  ids: string[];
  practice: boolean;
  autoAudio: boolean;
}) {
  const queue = ids;
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPrefs, setShowPrefs] = useState(false);
  const [failedImage, setFailedImage] = useState("");
  const [prefs, setPrefs] = useState<StudyPrefs>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    try {
      const saved = localStorage.getItem(`vokai-study-prefs:${deck.id}`);
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const previousRequest = useRef<{
    eventId: string;
    rating: Rating;
    activeMs: number;
  } | null>(null);
  const [retryRating, setRetryRating] = useState<Rating>();
  const studyContainerRef = useRef<HTMLDivElement | null>(null);
  const sending = useRef(false);
  const activeTime = useRef(0);

  const card = deck.cards.find((value) => value.id === queue[index]);
  const imageKey = card?.image?.assetKey;
  const remaining = { new: 0, learning: 0, review: 0 };
  for (const id of queue.slice(index)) {
    const state = deck.reviewStates[id];
    remaining[
      state === undefined ? "new" : state === 0 ? "learning" : "review"
    ]++;
  }
  const sourceUrl =
    card?.sourceUrl === undefined ? deck.sourceUrl : card.sourceUrl;
  const ipa =
    card?.phonetics?.ipa ??
    (card?.classification.ipa.origin !== "unknown"
      ? card?.classification.ipa.value
      : undefined);

  useEffect(() => {
    activeTime.current = 0;
    if (autoAudio && card?.id) {
      studyContainerRef.current
        ?.querySelector<HTMLButtonElement>(".audio-btn")
        ?.click();
    }
  }, [card?.id, autoAudio]);

  useEffect(() => {
    if (!card || editing || pending || showPrefs) return;
    let lastAction = performance.now();
    let lastTick = lastAction;
    const markActivity = () => {
      lastAction = performance.now();
    };
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (
        !document.hidden &&
        document.hasFocus() &&
        now - lastAction <= 30000
      ) {
        activeTime.current = Math.min(
          300000,
          activeTime.current + Math.min(1000, now - lastTick),
        );
      }
      lastTick = now;
    }, 1000);
    window.addEventListener("pointerdown", markActivity);
    window.addEventListener("keydown", markActivity);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", markActivity);
      window.removeEventListener("keydown", markActivity);
    };
  }, [card, editing, pending, showPrefs]);

  function updatePref<K extends keyof StudyPrefs>(
    key: K,
    value: StudyPrefs[K],
  ) {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(
          `vokai-study-prefs:${deck.id}`,
          JSON.stringify(next),
        );
      } catch {
        /* Ignore storage errors */
      }
      return next;
    });
  }

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card || sending.current || !reveal || editing || practice) return;
      if (retryRating && retryRating !== rating) return;
      sending.current = true;
      setPending(true);
      setError("");
      const action = previousRequest.current ?? {
        eventId: crypto.randomUUID(),
        rating,
        activeMs: Math.round(activeTime.current),
      };
      previousRequest.current = action;
      try {
        await patchReview(
          deck.id,
          card.id,
          action.eventId,
          action.rating,
          action.activeMs,
          deck.reviewStates[card.id] ?? 0,
        );
        previousRequest.current = null;
        setRetryRating(undefined);
        setReveal(false);
        const nextIdx = index + 1;
        setIndex(nextIdx);
        void onCompleted().catch(() => {});
      } catch (failure) {
        setRetryRating(action.rating);
        setError(
          failure instanceof Error
            ? failure.message
            : "Error al registrar el repaso.",
        );
      } finally {
        sending.current = false;
        setPending(false);
      }
    },
    [
      card,
      reveal,
      editing,
      practice,
      retryRating,
      deck.id,
      deck.reviewStates,
      index,
      onCompleted,
    ],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        editing ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target?.isContentEditable ||
        target?.closest("input, textarea, select")
      ) {
        return;
      }
      if (event.key === "Escape" && !sending.current) {
        event.preventDefault();
        if (showPrefs) setShowPrefs(false);
        else onBack();
        return;
      }
      if (!card) return;

      if (!reveal && (event.code === "Space" || event.key === "Enter")) {
        if (target?.tagName === "BUTTON") return;
        event.preventDefault();
        setReveal(true);
        return;
      }

      if (reveal && !practice) {
        const match = RATINGS.find((r) => r.key === event.key);
        if (match) {
          event.preventDefault();
          void rate(match.rating);
          return;
        }
      }

      const lower = event.key.toLowerCase();
      if (lower === "e" && !sending.current) {
        event.preventDefault();
        onEdit(card.id);
      }
      if (lower === "r" || lower === "s") {
        const scope = studyContainerRef.current;
        if (!scope) return;
        const buttons = scope.querySelectorAll<HTMLButtonElement>(".audio-btn");
        const targetIndex = lower === "r" ? 0 : 1;
        const button = buttons[targetIndex];
        if (button) {
          event.preventDefault();
          button.click();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, reveal, rate, editing, onBack, onEdit, showPrefs, practice]);

  return (
    <div ref={studyContainerRef} className="study-shell" hidden={editing}>
      <div className="study-topbar">
        <button type="button" className="back icon-btn" onClick={onBack}>
          <ArrowLeftIcon size={15} />
          <span>
            {deck.title}
            {practice ? " · Práctica" : ""}
          </span>
        </button>
        <button
          type="button"
          className={`secondary icon-btn ${showPrefs ? "is-active" : ""}`}
          aria-expanded={showPrefs}
          onClick={() => setShowPrefs(!showPrefs)}
        >
          <SlidersIcon size={15} />
          <span>Más</span>
        </button>
      </div>

      {showPrefs && (
        <section
          className="panel study-prefs"
          aria-label="Preferencias de estudio"
        >
          <div className="prefs-grid">
            <label>
              Imagen conceptual
              <select
                value={prefs.imagePosition}
                onChange={(e) =>
                  updatePref(
                    "imagePosition",
                    e.target.value as StudyPrefs["imagePosition"],
                  )
                }
              >
                <option value="back">Solo en el reverso</option>
                <option value="front">Mostrar desde el anverso</option>
                <option value="hidden">Ocultar imágenes</option>
              </select>
            </label>
            <label>
              Velocidad de audio
              <select
                value={String(prefs.playbackRate)}
                onChange={(e) =>
                  updatePref("playbackRate", Number(e.target.value))
                }
              >
                <option value="0.8">0,8×</option>
                <option value="1">1×</option>
                <option value="1.2">1,2×</option>
              </select>
            </label>
          </div>
          <div className="prefs-toggles">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.showTranslation}
                onChange={(event) =>
                  updatePref("showTranslation", event.target.checked)
                }
              />
              <span>Mostrar traducciones</span>
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.showIpa}
                onChange={(e) => updatePref("showIpa", e.target.checked)}
              />
              <span>Mostrar IPA en el anverso</span>
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.showSpanishApprox}
                onChange={(e) =>
                  updatePref("showSpanishApprox", e.target.checked)
                }
              />
              <span>Mostrar aproximación en español (opcional)</span>
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.showSentenceOnFront}
                onChange={(e) =>
                  updatePref("showSentenceOnFront", e.target.checked)
                }
              />
              <span>Mostrar oración original en el anverso</span>
            </label>
          </div>
        </section>
      )}

      {card ? (
        <section className="study panel" key={card.id}>
          {prefs.imagePosition === "front" &&
            imageKey &&
            imageKey !== failedImage &&
            card.image && (
              <figure className="study-figure-front">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/decks/${deck.id}/media/${card.image.assetKey}`}
                  alt={card.visual?.concept || card.image.title}
                  onError={() => setFailedImage(imageKey)}
                />
              </figure>
            )}

          <div className="study-word-block">
            <h1 lang="en">{card.originalForm}</h1>
            {card.lemma.toLowerCase() !== card.originalForm.toLowerCase() && (
              <span className="lemma-hint" lang="en">
                lema: {card.lemma}
              </span>
            )}
          </div>

          {((prefs.showIpa && ipa) ||
            (prefs.showSpanishApprox && card.phonetics?.spanishApprox)) && (
            <div className="study-phonetics">
              {prefs.showIpa && ipa && (
                <span className="ipa-chip mono">{ipa}</span>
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
              {prefs.showSpanishApprox && card.phonetics?.spanishApprox && (
                <span className="approx-chip">
                  Aprox. es: <strong>{card.phonetics.spanishApprox}</strong>
                </span>
              )}
            </div>
          )}

          {prefs.showSentenceOnFront && (
            <blockquote lang="en">
              <HighlightedSentence
                text={card.evidence.text}
                target={card.originalForm}
              />
            </blockquote>
          )}

          <AudioControl
            deckId={deck.id}
            card={card}
            role="word"
            text={card.originalForm}
            label="Escuchar palabra"
            playbackRate={prefs.playbackRate}
            shortcut="R"
          />

          {reveal && (
            <div className="answer reveal-enter">
              <div className="answer-meaning">
                <small className="muted">{card.partOfSpeech}</small>
                <p className="gloss-text" lang="en">
                  {card.gloss}
                </p>
                {prefs.showTranslation && <h2>{card.translation}</h2>}
              </div>

              <div className="badge-row">
                <span className="pill">
                  Dificultad {DIFFICULTY_ES[card.difficulty]} · est.
                </span>
                {card.classification.cefr.origin !== "unknown" && (
                  <span className="pill">
                    CEFR {card.classification.cefr.value} ·{" "}
                    {card.classification.cefr.origin === "source"
                      ? "verificado"
                      : "estimado"}
                  </span>
                )}
                {card.classification.register.origin !== "unknown" && (
                  <span className="pill">
                    Registro {card.classification.register.value}
                  </span>
                )}
                {card.classification.frequency.origin !== "unknown" && (
                  <span className="pill">
                    Frecuencia {card.classification.frequency.value}
                  </span>
                )}
              </div>

              {prefs.imagePosition !== "hidden" &&
              imageKey &&
              imageKey !== failedImage &&
              card.image ? (
                <figure className="study-figure">
                  {prefs.imagePosition === "back" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/decks/${deck.id}/media/${card.image.assetKey}`}
                      alt={card.visual?.concept || card.image.title}
                      onError={() => setFailedImage(imageKey)}
                    />
                  )}
                  <figcaption>
                    <span>
                      {card.image.source === "generated"
                        ? `Ilustración IA · ${card.image.creator} · ${card.image.license}`
                        : card.image.isSemanticFallback
                          ? `Respaldo web (no generada por IA) · ${card.image.creator} · ${card.image.license}`
                          : `${card.image.creator} · `}
                      {card.image.source !== "generated" &&
                      !card.image.isSemanticFallback ? (
                        card.image.licenseUrl ? (
                          <a
                            href={card.image.licenseUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {card.image.license}
                          </a>
                        ) : (
                          card.image.license
                        )
                      ) : null}
                    </span>
                    {card.image.sourceUrl && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={card.image.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Fuente ({card.image.source})
                        </a>
                      </>
                    )}
                  </figcaption>
                </figure>
              ) : (
                prefs.imagePosition !== "hidden" &&
                card.imageStatus === "pending" && (
                  <p className="muted">
                    <small>
                      Ilustración didáctica pendiente (requiere generador visual
                      autorizado o selección manual en Editar).
                    </small>
                  </p>
                )
              )}

              <div className="study-sentence-box">
                <small className="eyebrow-sub">ORACIÓN ORIGINAL</small>
                {!prefs.showSentenceOnFront && (
                  <p className="en-sentence" lang="en">
                    <HighlightedSentence
                      text={card.evidence.text}
                      target={card.originalForm}
                    />
                  </p>
                )}
                {prefs.showTranslation && <p>{card.evidence.translation}</p>}
                {sourceUrl && (
                  <a href={sourceUrl} target="_blank" rel="noreferrer">
                    Fuente del pasaje ↗
                  </a>
                )}
                {card.sourceCredits &&
                  (card.sourceCredits.author ||
                    card.sourceCredits.translator ||
                    Boolean(card.sourceCredits.attributions?.length)) && (
                    <details className="muted">
                      <summary>Créditos del pasaje</summary>
                      {card.sourceCredits.author && (
                        <p>Autoría · {card.sourceCredits.author}</p>
                      )}
                      {card.sourceCredits.translator && (
                        <p>Traducción · {card.sourceCredits.translator}</p>
                      )}
                      {card.sourceCredits.attributions?.map((credit) => (
                        <p key={credit}>{credit}</p>
                      ))}
                    </details>
                  )}
                <AudioControl
                  deckId={deck.id}
                  card={card}
                  role="source"
                  text={card.evidence.text}
                  label="Oración original"
                  playbackRate={prefs.playbackRate}
                  shortcut="S"
                />
              </div>

              {card.examples.map((ex, idx) => (
                <div className="study-sentence-box" key={idx}>
                  <small className="eyebrow-sub">
                    {idx === 0 ? "EJEMPLO DE USO" : `EJEMPLO ${idx + 1}`}
                  </small>
                  <p className="en-sentence" lang="en">
                    <strong>{ex.text}</strong>
                  </p>
                  {prefs.showTranslation && <p>{ex.translation}</p>}
                  {idx === 0 && (
                    <AudioControl
                      deckId={deck.id}
                      card={card}
                      role="example"
                      text={ex.text}
                      label="Ejemplo"
                      playbackRate={prefs.playbackRate}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="panel empty">
          <h1>
            {practice ? "Práctica terminada" : "Repaso terminado"}
            <span className="dot">.</span>
          </h1>
          <p>
            {index} {index === 1 ? "tarjeta vista" : "tarjetas vistas"} en esta
            sesión.
          </p>
          <button type="button" className="primary" onClick={onBack}>
            Volver al mazo
          </button>
        </section>
      )}
      {card && (
        <div className="study-controls">
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className="study-controls-meta">
            <span>{queue.length - index} restantes</span>
            {!practice && (
              <span className="study-counts">
                <span className={remaining.new ? "count-new" : ""}>
                  {remaining.new} nuevas
                </span>
                <span className={remaining.learning ? "count-learning" : ""}>
                  {remaining.learning} aprendiendo
                </span>
                <span className={remaining.review ? "count-review" : ""}>
                  {remaining.review} por repasar
                </span>
              </span>
            )}
            <button
              className="back"
              disabled={pending}
              onClick={() => onEdit(card.id)}
            >
              Editar <kbd className="kbd">E</kbd>
            </button>
          </div>
          {reveal && practice ? (
            <button
              className="primary wide"
              onClick={() => {
                setReveal(false);
                setIndex(index + 1);
              }}
            >
              Siguiente tarjeta
            </button>
          ) : reveal ? (
            <div className="ratings">
              {RATINGS.map(({ rating, label, key }) => {
                const now = new Date();
                const next = nextReview(
                  now,
                  rating,
                  deck.reviewStates[card.id] ?? 0,
                );
                const hint = next.intervalDays
                  ? `${next.intervalDays} ${next.intervalDays === 1 ? "día" : "días"}`
                  : `${Math.round((next.dueAt.getTime() - now.getTime()) / 60000)} min`;
                return (
                  <button
                    type="button"
                    key={rating}
                    disabled={
                      pending || Boolean(retryRating && retryRating !== rating)
                    }
                    className={`rating-btn ${rating === "good" ? "primary" : "secondary"}`}
                    onClick={() => void rate(rating)}
                  >
                    <span className="rating-label">
                      <kbd
                        className={`kbd ${rating === "good" ? "on-brand" : ""}`}
                      >
                        {key}
                      </kbd>{" "}
                      {label}
                    </span>
                    <small>{hint}</small>
                  </button>
                );
              })}
            </div>
          ) : (
            <button className="primary wide" onClick={() => setReveal(true)}>
              Mostrar respuesta <kbd className="kbd on-brand">Espacio</kbd>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
