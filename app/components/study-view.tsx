"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DeckDetail, Rating, StudyCard } from "../../src/domain/decks";
import { targetOffset } from "../../src/domain/study-evidence";
import { nextReview } from "../../src/domain/review";
import { AudioControl } from "./audio-player";
import { ArrowLeftIcon, SlidersIcon } from "./icons";
import { loadAudioSettings } from "./maze-options";

interface StudyPrefs {
  imagePosition: "front" | "back" | "hidden";
  showIpa: boolean;
  showSpanishApprox: boolean;
  showSentence: boolean;
  showExample: boolean;
  showEnglishDefinition: boolean;
  showIrregular: boolean;
  showAdvanced: boolean;
  autoAudio: boolean;
  autoWord: boolean;
  autoSource: boolean;
  audioPauseMs: number;
  showTranslation: boolean;
  playbackRate: number;
}

const DEFAULT_PREFS: StudyPrefs = {
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentence: true,
  showExample: true,
  showEnglishDefinition: false,
  showIrregular: true,
  showAdvanced: false,
  autoAudio: true,
  autoWord: true,
  autoSource: true,
  audioPauseMs: 400,
  showTranslation: false,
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

function Translation({ text, open }: { text: string; open: boolean }) {
  return (
    <details className="flashcard-translation" open={open || undefined}>
      <summary>Traducción</summary>
      <p>{text}</p>
    </details>
  );
}

function HighlightedSentence({
  text,
  target,
  offset,
}: {
  text: string;
  target: string;
  offset?: number;
}) {
  if (!target.trim()) return <>{text}</>;
  const index =
    offset !== undefined &&
    text.slice(offset, offset + target.length) === target
      ? offset
      : targetOffset(text, target);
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

function exampleTarget(card: StudyCard, text: string) {
  const forms = [
    card.originalForm,
    card.lemma,
    card.verbForms?.past,
    card.verbForms?.participle,
  ];
  const [base, ...particles] = card.lemma.split(" ");
  const endings = [
    `${base}s`,
    `${base}es`,
    `${base}ed`,
    `${base}ing`,
    `${base.replace(/e$/u, "")}ing`,
    `${base.replace(/e$/u, "")}ed`,
    `${base.replace(/y$/u, "i")}ed`,
  ];
  if (card.partOfSpeech === "verb" || card.partOfSpeech === "phrase") {
    forms.push(...endings.map((first) => [first, ...particles].join(" ")));
  }
  return forms.find((form) => form && targetOffset(text, form) >= 0) ?? "";
}

function StudySource({
  card,
  deckId,
  rate,
  onManual,
  translationOpen,
}: {
  card: StudyCard;
  deckId: string;
  rate: number;
  onManual: () => void;
  translationOpen?: boolean;
}) {
  const { evidence } = card;
  const context = evidence.context;
  return (
    <section className="flashcard-section">
      <div className="flashcard-section-head">
        <h3>Oración original</h3>
        <AudioControl
          deckId={deckId}
          card={card}
          role="source"
          text={evidence.text}
          label="la oración original"
          playbackRate={rate}
          study="icon"
          onManual={onManual}
        />
      </div>
      <p className="flashcard-sentence" lang="en">
        {context && evidence.start > context.start && "… "}
        <HighlightedSentence
          text={evidence.text}
          target={card.originalForm}
          offset={evidence.targetOffset}
        />
        {context &&
          evidence.start + (evidence.originalQuote ?? evidence.text).length <
            context.start + context.text.length &&
          " …"}
      </p>
      {translationOpen !== undefined && evidence.translation && (
        <Translation text={evidence.translation} open={translationOpen} />
      )}
      {translationOpen !== undefined && context && (
        <details className="flashcard-translation">
          <summary>Ver contexto completo</summary>
          <p lang="en">{context.text}</p>
        </details>
      )}
    </section>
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
  onEdit?: (cardId: string) => void;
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
      const audio = loadAudioSettings();
      return {
        ...DEFAULT_PREFS,
        playbackRate: audio.rate,
        autoAudio: autoAudio || audio.auto,
        autoWord: audio.autoWord,
        autoSource: audio.autoSource,
        audioPauseMs: audio.pauseMs,
        ...JSON.parse(saved ?? "{}"),
      };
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
  const cancelAudio = useRef<() => void>(() => {});
  const lastAutomaticCard = useRef("");
  const sending = useRef(false);
  const activeTime = useRef(0);

  const card = deck.cards.find((value) => value.id === queue[index]);
  const cardId = card?.id;
  const wordClip = card?.audio?.find((clip) => clip.role === "word")?.assetKey;
  const sourceClip = card?.audio?.find(
    (clip) => clip.role === "source",
  )?.assetKey;
  const waitingForAudio = card?.mediaCheckpoint?.audio === false;
  const otherMeanings = card
    ? [
        ...new Set(
          deck.cards
            .filter(
              (entry) =>
                entry.lemma.toLowerCase() === card.lemma.toLowerCase() &&
                entry.senseId !== card.senseId &&
                entry.translation !== card.translation,
            )
            .map((entry) => entry.translation),
        ),
      ]
    : [];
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
  }, [cardId]);

  useEffect(() => {
    if (
      !cardId ||
      reveal ||
      editing ||
      !prefs.autoAudio ||
      lastAutomaticCard.current === cardId
    )
      return;
    if (
      waitingForAudio &&
      ((prefs.autoWord && !wordClip) ||
        (prefs.autoSource && prefs.showSentence && !sourceClip))
    )
      return;
    const shell = studyContainerRef.current;
    const word = prefs.autoWord
      ? shell?.querySelector<HTMLAudioElement>('[data-audio-role="word"] audio')
      : null;
    const source =
      prefs.autoSource && prefs.showSentence
        ? shell?.querySelector<HTMLAudioElement>(
            '[data-audio-role="source"] audio',
          )
        : null;
    if (!word && !source) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const play = (audio: HTMLAudioElement) => {
      if (cancelled) return;
      audio.playbackRate = prefs.playbackRate;
      audio.currentTime = 0;
      void audio.play().catch(() => {});
    };
    const next = () => {
      if (source && !cancelled)
        timer = setTimeout(() => play(source), prefs.audioPauseMs);
    };
    const stop = () => {
      cancelled = true;
      clearTimeout(startup);
      clearTimeout(timer);
      word?.removeEventListener("ended", next);
      word?.pause();
      source?.pause();
    };
    cancelAudio.current = stop;
    const startup = setTimeout(() => {
      lastAutomaticCard.current = cardId;
      if (word) {
        word.addEventListener("ended", next, { once: true });
        play(word);
      } else if (source) play(source);
    }, 0);
    return stop;
  }, [
    cardId,
    reveal,
    editing,
    wordClip,
    sourceClip,
    waitingForAudio,
    prefs.autoAudio,
    prefs.autoWord,
    prefs.autoSource,
    prefs.showSentence,
    prefs.playbackRate,
    prefs.audioPauseMs,
  ]);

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
      if (lower === "e" && onEdit && !sending.current) {
        event.preventDefault();
        onEdit(card.id);
      }
      if (lower === "r" || lower === "a" || lower === "s") {
        const scope = studyContainerRef.current;
        if (!scope) return;
        const buttons = scope.querySelectorAll<HTMLButtonElement>(".audio-btn");
        const button =
          lower === "s"
            ? scope.querySelector<HTMLButtonElement>(
                '[data-audio-role="source"] .audio-btn',
              )
            : buttons[0];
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
          <span>Preferencias</span>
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
            <label>
              Pausa entre palabra y oración
              <select
                value={prefs.audioPauseMs}
                onChange={(event) =>
                  updatePref("audioPauseMs", Number(event.target.value))
                }
              >
                <option value={300}>300 ms</option>
                <option value={400}>400 ms</option>
                <option value={500}>500 ms</option>
              </select>
            </label>
          </div>
          <div className="prefs-toggles">
            {(
              [
                ["showIpa", "Mostrar IPA"],
                [
                  "showSpanishApprox",
                  "Aproximación en español en información adicional",
                ],
                ["showTranslation", "Abrir las traducciones automáticamente"],
                ["showEnglishDefinition", "Mostrar la definición en inglés"],
                ["showSentence", "Mostrar la oración original"],
                ["showExample", "Mostrar el ejemplo"],
                ["showIrregular", "Mostrar las formas irregulares"],
                ["showAdvanced", "Abrir información adicional"],
                ["autoAudio", "Reproducción automática"],
                ["autoWord", "Escuchar automáticamente la palabra"],
                ["autoSource", "Escuchar automáticamente la oración original"],
              ] as const
            ).map(([key, label]) => (
              <label className="checkbox-label" key={key}>
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  onChange={(event) => updatePref(key, event.target.checked)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
      )}

      {card ? (
        <section
          className={`flashcard ${reveal ? "flashcard-back" : "flashcard-front"}`}
          key={card.id}
          aria-label={reveal ? "Respuesta" : "Tarjeta de estudio"}
        >
          <header className="flashcard-word">
            <h1 lang="en">{card.originalForm}</h1>
            {prefs.showIpa && ipa && <p className="flashcard-ipa">{ipa}</p>}
            <AudioControl
              deckId={deck.id}
              card={card}
              role="word"
              text={card.originalForm}
              label="la palabra"
              playbackRate={prefs.playbackRate}
              study={reveal ? "icon" : "label"}
              onManual={() => cancelAudio.current()}
            />
          </header>

          {reveal && (
            <div className="flashcard-meaning">
              <h2>{card.translation}</h2>
              {prefs.showEnglishDefinition && <p lang="en">{card.gloss}</p>}
            </div>
          )}

          {prefs.imagePosition !== "hidden" &&
            (reveal || prefs.imagePosition === "front") &&
            imageKey &&
            imageKey !== failedImage &&
            card.image && (
              <figure className="flashcard-image">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/decks/${deck.id}/media/${imageKey}`}
                  alt={card.visual?.concept || card.image.title}
                  onError={() => setFailedImage(imageKey)}
                />
              </figure>
            )}
          {reveal &&
            prefs.imagePosition !== "hidden" &&
            card.visual &&
            !imageKey &&
            card.imageStatus !== "omitted" && (
              <p className="flashcard-image-status muted">
                {card.mediaCheckpoint?.image === false
                  ? "Imagen en cola"
                  : card.imageStatus === "pending"
                    ? "Ilustración pendiente"
                    : "Sin coincidencia visual"}
              </p>
            )}

          {!reveal && prefs.showSentence && (
            <div className="flashcard-context front-context">
              <StudySource
                card={card}
                deckId={deck.id}
                rate={prefs.playbackRate}
                onManual={() => cancelAudio.current()}
              />
            </div>
          )}

          {reveal && (
            <div className="flashcard-context">
              {prefs.showIrregular && card.verbForms && (
                <section className="flashcard-section">
                  <h3>Formas irregulares</h3>
                  <p lang="en">
                    {card.lemma} <span aria-hidden="true">→</span>{" "}
                    {card.verbForms.past} <span aria-hidden="true">→</span>{" "}
                    {card.verbForms.participle}
                  </p>
                </section>
              )}
              {prefs.showSentence && (
                <StudySource
                  card={card}
                  deckId={deck.id}
                  rate={prefs.playbackRate}
                  onManual={() => cancelAudio.current()}
                  translationOpen={prefs.showTranslation}
                />
              )}
              {prefs.showExample && card.examples[0] && (
                <section className="flashcard-section">
                  <div className="flashcard-section-head">
                    <h3>Ejemplo de uso</h3>
                    <AudioControl
                      deckId={deck.id}
                      card={card}
                      role="example"
                      text={card.examples[0].text}
                      label="el ejemplo"
                      playbackRate={prefs.playbackRate}
                      study="icon"
                      onManual={() => cancelAudio.current()}
                    />
                  </div>
                  <p className="flashcard-sentence" lang="en">
                    <HighlightedSentence
                      text={card.examples[0].text}
                      target={exampleTarget(card, card.examples[0].text)}
                    />
                  </p>
                  {card.examples[0].translation && (
                    <Translation
                      text={card.examples[0].translation}
                      open={prefs.showTranslation}
                    />
                  )}
                </section>
              )}
              <details
                className="flashcard-details"
                open={prefs.showAdvanced || undefined}
              >
                <summary>Información adicional</summary>
                <dl>
                  {!prefs.showEnglishDefinition && (
                    <>
                      <dt>Definición en inglés</dt>
                      <dd lang="en">{card.gloss}</dd>
                    </>
                  )}
                  <dt>Categoría gramatical</dt>
                  <dd lang="en">{card.partOfSpeech}</dd>
                  <dt>Dificultad estimada</dt>
                  <dd>{DIFFICULTY_ES[card.difficulty]}</dd>
                  {card.classification.cefr.origin !== "unknown" && (
                    <>
                      <dt>
                        Nivel CEFR{" "}
                        {card.classification.cefr.origin === "estimate"
                          ? "estimado"
                          : ""}
                      </dt>
                      <dd>{card.classification.cefr.value}</dd>
                    </>
                  )}
                  {card.classification.register.origin !== "unknown" && (
                    <>
                      <dt>Registro</dt>
                      <dd>{card.classification.register.value}</dd>
                    </>
                  )}
                  {card.classification.frequency.origin !== "unknown" && (
                    <>
                      <dt>Frecuencia</dt>
                      <dd>{card.classification.frequency.value}</dd>
                    </>
                  )}
                  {otherMeanings.length > 0 && (
                    <>
                      <dt>Otros sentidos en este mazo</dt>
                      <dd>{otherMeanings.join(" · ")}</dd>
                    </>
                  )}
                  {card.phonetics && (
                    <>
                      <dt>Pronunciación</dt>
                      <dd>
                        {card.phonetics.accent === "en-GB"
                          ? "Británica"
                          : "Estadounidense"}{" "}
                        ·{" "}
                        {card.phonetics.provenance?.reference ? (
                          <>
                            {" "}
                            <a
                              href={card.phonetics.provenance.reference}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {card.phonetics.provenance.source}
                            </a>
                          </>
                        ) : card.phonetics.verification === "estimated" ? (
                          "Estimada"
                        ) : (
                          "Sin fuente verificada"
                        )}
                      </dd>
                    </>
                  )}
                  {prefs.showSpanishApprox && card.phonetics?.spanishApprox && (
                    <>
                      <dt>Aproximación en español</dt>
                      <dd>{card.phonetics.spanishApprox}</dd>
                    </>
                  )}
                  {card.image && (
                    <>
                      <dt>Créditos de la imagen</dt>
                      <dd>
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
                        )}{" "}
                        {card.image.sourceUrl && (
                          <a
                            href={card.image.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Ver fuente
                          </a>
                        )}
                      </dd>
                    </>
                  )}
                  {sourceUrl && (
                    <>
                      <dt>Pasaje</dt>
                      <dd>
                        <a href={sourceUrl} target="_blank" rel="noreferrer">
                          Ver fuente original
                        </a>
                      </dd>
                    </>
                  )}
                  {card.sourceCredits?.author && (
                    <>
                      <dt>Autoría del pasaje</dt>
                      <dd>{card.sourceCredits.author}</dd>
                    </>
                  )}
                  {card.sourceCredits?.translator && (
                    <>
                      <dt>Traducción del pasaje</dt>
                      <dd>{card.sourceCredits.translator}</dd>
                    </>
                  )}
                  {Boolean(card.sourceCredits?.attributions?.length) && (
                    <>
                      <dt>Créditos del pasaje</dt>
                      <dd>{card.sourceCredits?.attributions?.join(" · ")}</dd>
                    </>
                  )}
                </dl>
              </details>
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
            {onEdit && (
              <button
                className="back"
                disabled={pending}
                onClick={() => onEdit(card.id)}
              >
                Editar <kbd className="kbd">E</kbd>
              </button>
            )}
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
