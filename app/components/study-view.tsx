"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DeckDetail, Rating, StudyCard } from "../../src/domain/decks";
import { AudioControl } from "./audio-player";
import { ArrowLeftIcon, SlidersIcon } from "./icons";

interface StudyPrefs {
  imagePosition: "front" | "back" | "hidden";
  showIpa: boolean;
  showSpanishApprox: boolean;
  showSentenceOnFront: boolean;
  playbackRate: number;
}

const DEFAULT_PREFS: StudyPrefs = {
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentenceOnFront: true,
  playbackRate: 1,
};

const RATINGS: { rating: Rating; label: string; hint: string; key: string }[] =
  [
    { rating: "again", label: "Otra vez", hint: "10 min", key: "1" },
    { rating: "hard", label: "Difícil", hint: "1,2×", key: "2" },
    { rating: "good", label: "Bien", hint: "2×", key: "3" },
    { rating: "easy", label: "Fácil", hint: "3×", key: "4" },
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
) {
  const response = await fetch(`/api/decks/${deckId}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "review", cardId, eventId, rating }),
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
}: {
  deck: DeckDetail;
  onBack: () => void;
  onCompleted: () => Promise<DeckDetail>;
}) {
  const [queue] = useState<StudyCard[]>(() =>
    deck.cards.filter((card) => deck.dueIds.includes(card.id)),
  );
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<StudyPrefs>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    try {
      const saved = localStorage.getItem("vokai-study-prefs");
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const previousRequest = useRef<{ eventId: string; rating: Rating } | null>(
    null,
  );
  const [retryRating, setRetryRating] = useState<Rating>();
  const studyContainerRef = useRef<HTMLDivElement | null>(null);

  const card = queue[index];

  function updatePref<K extends keyof StudyPrefs>(
    key: K,
    value: StudyPrefs[K],
  ) {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem("vokai-study-prefs", JSON.stringify(next));
      } catch {
        /* Ignore storage errors */
      }
      return next;
    });
  }

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card || pending) return;
      if (retryRating && retryRating !== rating) return;
      setPending(true);
      setError("");
      const action = previousRequest.current ?? {
        eventId: crypto.randomUUID(),
        rating,
      };
      previousRequest.current = action;
      try {
        await patchReview(deck.id, card.id, action.eventId, action.rating);
        previousRequest.current = null;
        setRetryRating(undefined);
        setReveal(false);
        const nextIdx = index + 1;
        setIndex(nextIdx);
        if (nextIdx >= queue.length) {
          void onCompleted();
        }
      } catch (failure) {
        setRetryRating(action.rating);
        setError(
          failure instanceof Error
            ? failure.message
            : "Error al registrar el repaso.",
        );
      } finally {
        setPending(false);
      }
    },
    [card, pending, retryRating, deck.id, index, queue.length, onCompleted],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        return;
      }
      if (!card) return;

      if (!reveal && (event.code === "Space" || event.key === "Enter")) {
        if (target?.tagName === "BUTTON") return;
        event.preventDefault();
        setReveal(true);
        return;
      }

      if (reveal) {
        const match = RATINGS.find((r) => r.key === event.key);
        if (match) {
          event.preventDefault();
          void rate(match.rating);
          return;
        }
      }

      const lower = event.key.toLowerCase();
      if (lower === "a" || lower === "s" || lower === "e") {
        const scope = studyContainerRef.current;
        if (!scope) return;
        const buttons = scope.querySelectorAll<HTMLButtonElement>(".audio-btn");
        const targetIndex = lower === "a" ? 0 : lower === "s" ? 1 : 2;
        const button = buttons[targetIndex];
        if (button) {
          event.preventDefault();
          button.click();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, reveal, rate]);

  const progressPct = queue.length
    ? Math.round(((reveal ? index + 0.5 : index) / queue.length) * 100)
    : 100;

  return (
    <div ref={studyContainerRef} className="study-shell">
      <div className="study-topbar">
        <button type="button" className="back icon-btn" onClick={onBack}>
          <ArrowLeftIcon size={15} />
          <span>{deck.title}</span>
        </button>
        <button
          type="button"
          className={`secondary icon-btn ${showPrefs ? "is-active" : ""}`}
          aria-expanded={showPrefs}
          onClick={() => setShowPrefs(!showPrefs)}
        >
          <SlidersIcon size={15} />
          <span>Configurar vista</span>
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
          <div className="study-progress-track" aria-hidden="true">
            <div
              className="study-progress-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="study-meta">
            <span>REPASO · {card.partOfSpeech.toUpperCase()}</span>
            <span className="mono">
              {index + 1} / {queue.length}
            </span>
          </div>

          {prefs.imagePosition === "front" && card.image?.assetKey && (
            <figure className="study-figure-front">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/decks/${deck.id}/media/${card.image.assetKey}`}
                alt={card.visual?.concept || card.image.title}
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

          {(prefs.showIpa || prefs.showSpanishApprox) && card.phonetics && (
            <div className="study-phonetics">
              {prefs.showIpa && (
                <span className="ipa-chip mono">{card.phonetics.ipa}</span>
              )}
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
              {prefs.showSpanishApprox && card.phonetics.spanishApprox && (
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
            shortcut="A"
          />

          {!reveal ? (
            <button
              type="button"
              className="primary wide"
              onClick={() => setReveal(true)}
            >
              <span>Mostrar respuesta</span>
              <kbd className="kbd on-brand">Espacio</kbd>
            </button>
          ) : (
            <div className="answer reveal-enter">
              <div className="answer-meaning">
                <h2>{card.translation}</h2>
                <p className="gloss-text" lang="en">
                  {card.gloss}
                </p>
              </div>

              <div className="badge-row">
                <span className="pill">{card.partOfSpeech}</span>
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
                <p>{card.evidence.translation}</p>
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
                  <p>{ex.translation}</p>
                  {idx === 0 && (
                    <AudioControl
                      deckId={deck.id}
                      card={card}
                      role="example"
                      text={ex.text}
                      label="Ejemplo"
                      playbackRate={prefs.playbackRate}
                      shortcut="E"
                    />
                  )}
                </div>
              ))}

              {prefs.imagePosition !== "hidden" && card.image?.assetKey && (
                <figure className="study-figure">
                  {prefs.imagePosition === "back" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/decks/${deck.id}/media/${card.image.assetKey}`}
                      alt={card.visual?.concept || card.image.title}
                    />
                  )}
                  <figcaption>
                    <span>
                      {card.image.creator} ·{" "}
                      {card.image.licenseUrl ? (
                        <a
                          href={card.image.licenseUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {card.image.license}
                        </a>
                      ) : (
                        card.image.license
                      )}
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
              )}

              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}

              <div className="ratings">
                {RATINGS.map(({ rating, label, hint, key }) => (
                  <button
                    key={rating}
                    type="button"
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
                      </kbd>
                      <span>{label}</span>
                    </span>
                    <small>{hint}</small>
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
            {index === 1 ? "tarjeta registrada" : "tarjetas registradas"} en
            esta sesión.
          </p>
          <button type="button" className="primary" onClick={onBack}>
            Volver al deck
          </button>
        </section>
      )}
    </div>
  );
}
