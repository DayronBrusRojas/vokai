"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DeckDetail, Rating, StudyCard } from "../../../src/domain/decks";
import { targetOffset } from "../../../src/domain/study-evidence";
import { nextReview } from "../../../src/domain/review";
import { GRAMMAR_ES } from "../../../src/domain/learning-labels";
import { AudioControl } from "./audio-player";
import { ArrowLeft, ArrowRight, SlidersHorizontal } from "lucide-react";
import { loadAudioSettings } from "./maze-options";
import { LearningSwitch, Segmented } from "../ui/learning-controls";
import { playStudyAudio } from "./study-audio";

interface StudyPrefs {
  imagePosition: "front" | "back" | "hidden";
  showIpa: boolean;
  showSpanishApprox: boolean;
  showSentence: boolean;
  contextHint: boolean;
  showExample: boolean;
  showEnglishDefinition: boolean;
  showIrregular: boolean;
  showAdvanced: boolean;
  autoAudio: boolean;
  autoWord: boolean;
  autoSource: boolean;
  autoExample: boolean;
  autoFront: boolean;
  audioPauseMs: number;
  showTranslation: boolean;
  playbackRate: number;
}

const DEFAULT_PREFS: StudyPrefs = {
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentence: true,
  contextHint: false,
  showExample: true,
  showEnglishDefinition: false,
  showIrregular: true,
  showAdvanced: false,
  autoAudio: true,
  autoWord: true,
  autoSource: true,
  autoExample: true,
  autoFront: true,
  audioPauseMs: 400,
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
  preload,
}: {
  card: StudyCard;
  deckId: string;
  rate: number;
  onManual: () => void;
  translationOpen?: boolean;
  preload?: boolean;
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
          preload={preload}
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
  return data as { dueAt: string; intervalDays: number };
}

function loadStudyPrefs(deckId: string): StudyPrefs {
  try {
    const saved = localStorage.getItem(`vokai-study-prefs:${deckId}`);
    const audio = loadAudioSettings();
    return {
      ...DEFAULT_PREFS,
      ...JSON.parse(saved ?? "{}"),
      playbackRate: audio.rate,
      autoAudio: audio.auto,
      autoFront: audio.autoFront,
      autoWord: audio.autoWord,
      autoSource: audio.autoSource,
      autoExample: audio.autoExample,
      audioPauseMs: audio.pauseMs,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function StudyView({
  deck,
  onBack,
  onCompleted,
  onEdit,
  editing,
  ids,
  practice,
  onReadSource,
}: {
  deck: DeckDetail;
  onBack: () => void;
  onCompleted: () => Promise<DeckDetail>;
  onEdit?: (cardId: string) => void;
  editing: boolean;
  ids: string[];
  practice: boolean;
  onReadSource: (
    id: string,
    reference?: NonNullable<StudyCard["readingReference"]>,
  ) => void;
}) {
  const queue = ids;
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPrefs, setShowPrefs] = useState(false);
  const [failedImage, setFailedImage] = useState("");
  const [prefs, setPrefs] = useState<StudyPrefs>(DEFAULT_PREFS);
  const [prefsReady, setPrefsReady] = useState(false);
  const previousRequest = useRef<{
    eventId: string;
    rating: Rating;
    activeMs: number;
  } | null>(null);
  const [retryRating, setRetryRating] = useState<Rating>();
  const studyContainerRef = useRef<HTMLDivElement | null>(null);
  const controller = useRef<AbortController | null>(null);
  const lastAutomaticFace = useRef("");
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [nextDue, setNextDue] = useState<string>();
  const sending = useRef(false);
  const activeTime = useRef(0);

  const card = deck.cards.find((value) => value.id === queue[index]);
  const cardId = card?.id;
  const clipKeys = card?.audio?.map((clip) => clip.assetKey).join(",");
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
    // Browser-only preferences load after hydration.
    const timer = setTimeout(() => {
      setPrefs(loadStudyPrefs(deck.id));
      setPrefsReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [deck.id]);

  useEffect(() => {
    activeTime.current = 0;
  }, [cardId]);

  const stopAudio = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    studyContainerRef.current
      ?.querySelectorAll("audio")
      .forEach((element) => element.pause());
    window.speechSynthesis?.cancel();
  }, []);

  const clipsForFace = useCallback(() => {
    const roles = reveal
      ? [
          ...(prefs.autoWord ? ["word"] : []),
          ...(prefs.autoSource && prefs.showSentence ? ["source"] : []),
          ...(prefs.autoExample && prefs.showExample ? ["example"] : []),
        ]
      : prefs.autoFront
        ? ["word"]
        : [];
    return roles.flatMap((role) => {
      const audio = studyContainerRef.current?.querySelector<HTMLAudioElement>(
        `[data-audio-role="${role}"] audio`,
      );
      return audio ? [audio] : [];
    });
  }, [
    reveal,
    prefs.autoFront,
    prefs.autoWord,
    prefs.autoSource,
    prefs.autoExample,
    prefs.showSentence,
    prefs.showExample,
  ]);

  const startAudio = useCallback(
    (clips: HTMLAudioElement[]) => {
      stopAudio();
      setAudioBlocked(false);
      const run = new AbortController();
      controller.current = run;
      void playStudyAudio(clips, {
        rate: prefs.playbackRate,
        pauseMs: prefs.audioPauseMs,
        signal: run.signal,
      }).then((outcome) => {
        if (controller.current === run) {
          controller.current = null;
          if (outcome === "blocked") setAudioBlocked(true);
        }
      });
    },
    [stopAudio, prefs.playbackRate, prefs.audioPauseMs],
  );

  useEffect(() => {
    if (!prefs.autoAudio || editing) stopAudio();
    return stopAudio;
  }, [cardId, reveal, editing, prefs.autoAudio, stopAudio]);

  useEffect(() => {
    const face = `${cardId}:${reveal}`;
    const timer = setTimeout(() => {
      if (
        !cardId ||
        !prefsReady ||
        editing ||
        !prefs.autoAudio ||
        lastAutomaticFace.current === face
      )
        return;
      const clips = clipsForFace();
      if (!clips.length) return;
      lastAutomaticFace.current = face;
      startAudio(clips);
    }, 0);
    return () => clearTimeout(timer);
  }, [
    cardId,
    reveal,
    editing,
    clipKeys,
    prefsReady,
    prefs.autoAudio,
    clipsForFace,
    startAudio,
  ]);

  const revealCard = useCallback(() => {
    stopAudio();
    setAudioBlocked(false);
    setReveal(true);
  }, [stopAudio]);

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
      stopAudio();
      setPending(true);
      setError("");
      const action = previousRequest.current ?? {
        eventId: crypto.randomUUID(),
        rating,
        activeMs: Math.round(activeTime.current),
      };
      previousRequest.current = action;
      try {
        const review = await patchReview(
          deck.id,
          card.id,
          action.eventId,
          action.rating,
          action.activeMs,
          deck.reviewStates[card.id] ?? 0,
        );
        setNextDue((previous) =>
          !previous || review.dueAt < previous ? review.dueAt : previous,
        );
        setAudioBlocked(false);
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
      stopAudio,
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
        if (target?.closest("button, a, summary")) return;
        event.preventDefault();
        revealCard();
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
  }, [
    card,
    reveal,
    rate,
    editing,
    onBack,
    onEdit,
    showPrefs,
    practice,
    revealCard,
  ]);

  return (
    <div ref={studyContainerRef} className="study-shell" hidden={editing}>
      <p className="visually-hidden" role="status" aria-atomic="true">
        {card ? (
          <>
            <span lang="en">{card.originalForm}</span>
            {reveal && ` · ${card.translation}`}
          </>
        ) : (
          "Sesión terminada."
        )}
      </p>
      <div className="study-topbar">
        <button type="button" className="back icon-btn" onClick={onBack}>
          <ArrowLeft size={15} />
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
          <SlidersHorizontal size={15} />
          <span>Preferencias</span>
        </button>
      </div>

      {showPrefs && (
        <section
          className="panel study-prefs"
          aria-label="Preferencias de estudio"
        >
          <div className="prefs-grid">
            <Segmented
              label="Imagen conceptual"
              choices={[
                ["back", "Reverso"],
                ["front", "Como pista"],
                ["hidden", "Oculta"],
              ]}
              value={prefs.imagePosition}
              onChange={(position) => updatePref("imagePosition", position)}
            />
            <Segmented
              label="Velocidad de audio"
              choices={[
                [0.8, "0,8×"],
                [1, "1×"],
                [1.2, "1,2×"],
              ]}
              value={prefs.playbackRate}
              onChange={(rate) => updatePref("playbackRate", rate)}
            />
            <Segmented
              label="Pausa entre audios"
              choices={[
                [300, "300 ms"],
                [400, "400 ms"],
                [500, "500 ms"],
              ]}
              value={prefs.audioPauseMs}
              onChange={(pause) => updatePref("audioPauseMs", pause)}
            />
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
                ["contextHint", "Usar la oración como pista en el anverso"],
                ["showExample", "Mostrar el ejemplo"],
                ["showIrregular", "Mostrar las formas irregulares"],
                ["showAdvanced", "Abrir información adicional"],
                ["autoAudio", "Reproducción automática"],
                ["autoFront", "Escuchar al entrar en la tarjeta"],
                ["autoWord", "Escuchar la palabra al revelar"],
                ["autoSource", "Escuchar la oración al revelar"],
                ["autoExample", "Escuchar el ejemplo al revelar"],
              ] as const
            ).map(([key, label]) => (
              <LearningSwitch
                key={key}
                checked={prefs[key]}
                onChange={(checked) => updatePref(key, checked)}
              >
                {label}
              </LearningSwitch>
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
          {!reveal && (
            <button
              className="flashcard-surface"
              type="button"
              aria-label={`Revelar el significado de ${card.originalForm}`}
              onClick={revealCard}
            />
          )}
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
              preload={
                prefs.autoAudio && (reveal ? prefs.autoWord : prefs.autoFront)
              }
              onManual={stopAudio}
            />
          </header>
          {audioBlocked && (
            <div className="flashcard-audio-notice">
              <p role="status">
                El navegador necesita un clic para reproducir el audio.
              </p>
              <button
                className="secondary"
                type="button"
                onClick={() => startAudio(clipsForFace())}
              >
                Activar audio
              </button>
            </div>
          )}

          {reveal && (
            <div className="flashcard-meaning">
              <h2>{card.translation}</h2>
              {prefs.showEnglishDefinition && <p lang="en">{card.gloss}</p>}
            </div>
          )}

          {prefs.imagePosition !== "hidden" &&
            (reveal ||
              (prefs.contextHint && prefs.imagePosition === "front")) &&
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
          {!reveal && prefs.contextHint && prefs.showSentence && (
            <div className="flashcard-context front-context">
              <StudySource
                card={card}
                deckId={deck.id}
                rate={prefs.playbackRate}
                onManual={stopAudio}
              />
            </div>
          )}

          {reveal && (
            <div className="flashcard-context">
              {prefs.showIrregular && card.verbForms && (
                <section className="flashcard-section">
                  <h3>Formas irregulares</h3>
                  <p lang="en">
                    {card.lemma}{" "}
                    <ArrowRight
                      className="inline-icon"
                      size="1em"
                      aria-hidden
                    />{" "}
                    {card.verbForms.past}{" "}
                    <ArrowRight
                      className="inline-icon"
                      size="1em"
                      aria-hidden
                    />{" "}
                    {card.verbForms.participle}
                  </p>
                </section>
              )}
              {prefs.showSentence && (
                <StudySource
                  card={card}
                  deckId={deck.id}
                  rate={prefs.playbackRate}
                  onManual={stopAudio}
                  translationOpen={prefs.showTranslation}
                  preload={prefs.autoAudio && prefs.autoSource}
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
                      preload={prefs.autoAudio && prefs.autoExample}
                      onManual={stopAudio}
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
                  <dd>
                    {GRAMMAR_ES[card.partOfSpeech.toLowerCase()] ??
                      card.partOfSpeech}
                  </dd>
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
                  {(sourceUrl || card.readingReference) && (
                    <>
                      <dt>Pasaje</dt>
                      <dd>
                        {card.readingReference ? (
                          <button
                            className="secondary compact"
                            type="button"
                            onClick={() =>
                              onReadSource(
                                card.readingReference!.id,
                                card.readingReference,
                              )
                            }
                          >
                            Ver aparición en la lectura
                          </button>
                        ) : (
                          sourceUrl && (
                            <a
                              href={sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Ver fuente original
                            </a>
                          )
                        )}
                      </dd>
                    </>
                  )}
                </dl>
              </details>
            </div>
          )}
        </section>
      ) : (
        <section className="panel empty study-completion">
          <h1>
            {practice ? "Práctica terminada" : "Repaso terminado"}
            <span className="dot">.</span>
          </h1>
          <p>
            {index} de {queue.length}{" "}
            {index === 1 ? "tarjeta estudiada" : "tarjetas estudiadas"} en esta
            sesión.
          </p>
          {nextDue && (
            <p>
              Próximo repaso de esta sesión:{" "}
              {new Intl.DateTimeFormat("es", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(nextDue))}
              .
            </p>
          )}
          <button type="button" className="primary" onClick={onBack}>
            Volver al mazo
          </button>
          {deck.readingId && (
            <button
              type="button"
              className="secondary"
              onClick={() => onReadSource(deck.readingId!)}
            >
              Continuar leyendo
            </button>
          )}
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
            <span>
              Tarjeta {index + 1} de {queue.length}
            </span>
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
          <progress
            className="study-progress"
            aria-label="Progreso de la sesión"
            value={index}
            max={queue.length}
          />
          {reveal && practice ? (
            <button
              className="primary wide"
              onClick={() => {
                stopAudio();
                setReveal(false);
                setIndex(index + 1);
              }}
            >
              Siguiente tarjeta
            </button>
          ) : reveal ? (
            <div
              className="ratings"
              role="group"
              aria-label="Cuánto recordaste"
            >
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
                    className="rating-btn secondary"
                    onClick={() => void rate(rating)}
                  >
                    <span className="rating-label">
                      <kbd className="kbd">{key}</kbd> {label}
                    </span>
                    <small>{hint}</small>
                  </button>
                );
              })}
            </div>
          ) : (
            <button className="primary wide" onClick={revealCard}>
              Mostrar respuesta <kbd className="kbd on-brand">Espacio</kbd>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
