"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useRef, useState, type MouseEvent } from "react";
import type { Rating } from "../../src/domain/decks";
import { nextReview } from "../../src/domain/review";
import { StartWithUrl } from "./start-with-url";
import {
  storyAudio,
  storyAudioVersion,
  storyIpa,
  type StoryClip,
} from "./story-audio-data";
import {
  focusStoryBeat,
  jumpToBeat,
  storyBeats,
  useStoryMotion,
  type BeatId,
  type FocusRequest,
} from "./story-motion";

const base = "/vokai/story/";
const fullSceneSizes = "max(100vw, 150svh)";
const [sentenceStart, sentenceEnd] = storyAudio.sentence.split(storyAudio.word);
const [exampleStart, exampleEnd] = storyAudio.example.split(storyAudio.word);
const ratings = [
  ["again", "Otra vez"],
  ["hard", "Difícil"],
  ["good", "Bien"],
  ["easy", "Fácil"],
] as const;
const weekdays = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

type Beat = BeatId;

function StoryArt({
  name,
  alt,
  className,
  preload = false,
  sizes,
}: {
  name: string;
  alt: string;
  className: string;
  preload?: boolean;
  sizes: string;
}) {
  return (
    <div className={className}>
      <Image
        src={base + name + ".webp"}
        alt={alt}
        fill
        sizes={sizes}
        preload={preload}
      />
    </div>
  );
}

function VocabularyArt({ className = "" }: { className?: string }) {
  return (
    <Image
      className={className}
      src={base + "lantern.webp"}
      alt="Farol ilustrado de latón con asa"
      width={230}
      height={345}
      sizes="(max-width: 680px) 100px, 162px"
    />
  );
}

function ClipButton({
  clip,
  active,
  onPlay,
}: {
  clip: StoryClip;
  active: StoryClip | null;
  onPlay: (clip: StoryClip) => void;
}) {
  const labels: Record<StoryClip, string> = {
    word: "la palabra",
    sentence: "la frase",
    passage: "el fragmento",
    example: "el ejemplo",
  };
  return (
    <button
      className="story-secondary story-clip"
      type="button"
      onClick={() => onPlay(clip)}
    >
      <span aria-hidden="true">{active === clip ? "■" : "▶"}</span>{" "}
      {active === clip ? "Detener" : "Escuchar"} {labels[clip]}
    </button>
  );
}

function ImportOptions({
  enabled,
  last = false,
}: {
  enabled: boolean;
  last?: boolean;
}) {
  return (
    <div className="story-import">
      {enabled ? (
        <StartWithUrl fieldId={last ? "next-reading-url" : "start-url"} />
      ) : (
        <Link className="story-action" href="/aprender?modo=mazo">
          Crear mi mazo <span aria-hidden="true">↗</span>
        </Link>
      )}
      <Link className="story-link" href="/aprender?modo=lectura">
        Importar un archivo o pegar texto <span aria-hidden="true">↗</span>
      </Link>
    </div>
  );
}

export function VokaiStory({ urlEnabled }: { urlEnabled: boolean }) {
  const shell = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const playback = useRef<HTMLAudioElement>(null);
  const playing = useRef<StoryClip | null>(null);
  const playRequest = useRef(0);
  const focusRequest = useRef<FocusRequest | null>(null);
  const [paused, setPaused] = useState(false);
  const [lookup, setLookup] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [reviewRevealed, setReviewRevealed] = useState(false);
  const [activeClip, setActiveClip] = useState<StoryClip | null>(null);
  const [audioStatus, setAudioStatus] = useState("");
  const [review, setReview] = useState<{
    rating: Rating;
    interval: number;
    day: number;
  }>();
  const stopAudio = useCallback(() => {
    playRequest.current++;
    playback.current?.pause();
    playing.current = null;
    setActiveClip(null);
    setAudioStatus("");
  }, []);
  useStoryMotion(shell, stage, paused, focusRequest, stopAudio);

  function move(
    beat: Beat,
    event?: MouseEvent<HTMLAnchorElement>,
    form = false,
    animate = !event,
  ) {
    if (
      event &&
      (event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0)
    )
      return;
    if (!shell.current || !stage.current) return;
    event?.preventDefault();
    const hash = "#" + beat;
    if (location.hash !== hash) history.pushState(history.state, "", hash);
    const live = shell.current.hasAttribute("data-live");
    focusRequest.current = live ? { id: beat, form, instant: !animate } : null;
    jumpToBeat(beat, shell.current, stage.current, animate);
    if (!live) focusStoryBeat(beat, stage.current, form);
  }

  function toggleMotion() {
    focusRequest.current = null;
    setPaused((value) => !value);
  }

  async function play(clip: StoryClip) {
    const audio = playback.current;
    if (!audio) return;
    const wasPlaying = playing.current === clip;
    stopAudio();
    if (wasPlaying) return;
    const request = playRequest.current;
    playing.current = clip;
    setActiveClip(clip);
    audio.src = `/vokai/story/audio/${storyAudioVersion}/${clip}.mp3`;
    try {
      await audio.play();
    } catch {
      if (playRequest.current === request) {
        stopAudio();
        setAudioStatus("No se pudo reproducir el audio. Inténtalo de nuevo.");
      }
    }
  }

  function rate(rating: Rating) {
    const today = new Date();
    const { intervalDays } = nextReview(today, rating, 0);
    setReview({
      rating,
      interval: intervalDays,
      day: (today.getDay() + 6) % 7,
    });
  }

  function reset() {
    setLookup(false);
    setSaved(false);
    setRevealed(false);
    setReviewRevealed(false);
    setReview(undefined);
    move("descubre");
  }

  return (
    <div className="vokai-story">
      <a
        className="story-skip"
        href="#inicio"
        onClick={(event) => move("inicio", event, true)}
      >
        Ir al formulario
      </a>
      <header className="story-bar">
        <a
          className="story-wordmark"
          href="#inicio"
          onClick={(event) => move("inicio", event)}
          aria-label="Vokai, inicio"
        >
          <b aria-hidden="true">V</b> vokai<i>.</i>
        </a>
        <nav aria-label="Capítulos de El pasaje inundado">
          {storyBeats.map((beat, index) => (
            <a
              key={beat.id}
              data-index={index}
              href={`#${beat.id}`}
              onClick={(event) => move(beat.id, event)}
              title={beat.label}
            >
              <span aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{beat.label}</span>
            </a>
          ))}
        </nav>
        <div className="story-tools">
          <button className="story-pause" type="button" onClick={toggleMotion}>
            <span aria-hidden="true">{paused ? "▷" : "Ⅱ"}</span>
            {paused ? "Reanudar" : "Pausar"}
            <span className="visually-hidden"> movimiento</span>
          </button>
          <Link className="story-account" href="/aprender">
            Entrar <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>
      <main className="story-main">
        <div ref={shell} className="story-shell">
          <div ref={stage} className="story-stage" data-current="inicio">
            <div className="story-film" aria-hidden="true">
              <StoryArt
                name="panorama"
                alt=""
                className="film-city"
                sizes={`calc(${fullSceneSizes} * 1.15)`}
                preload
              />
              <div className="film-water" />
              <StoryArt
                name="mara"
                alt=""
                className="film-portrait"
                sizes="(max-width: 680px) max(44vw, 30svh), min(max(26vw, 38svh), 540px)"
              />
              <StoryArt
                name="hand"
                alt=""
                className="film-hand"
                sizes={`calc(${fullSceneSizes} * 1.05)`}
              />
              <div className="film-lantern-light" />
            </div>

            <section
              className="story-panel story-cover"
              id="inicio"
              data-beat="0"
              tabIndex={-1}
              aria-labelledby="story-heading"
            >
              <StoryArt
                name="panorama"
                alt=""
                className="cover-art"
                sizes={`calc(${fullSceneSizes} * 1.15)`}
              />
              <div className="cover-plate">
                <p className="story-overline">
                  <span aria-hidden="true">✷</span> Inglés a partir de tus
                  lecturas
                </p>
                <h1 id="story-heading">
                  Cada historia
                  <br />
                  es un <em>mundo.</em>
                </h1>
                <p className="cover-subtitle">Cada palabra, una puerta.</p>
                <p className="cover-lede">
                  Convierte tus lecturas favoritas en vocabulario que puedas
                  comprender, escuchar y recordar.
                </p>
                <ImportOptions enabled={urlEnabled} />
              </div>
              <div className="cover-colophon">
                <p>El pasaje inundado</p>
                <a href="#mundos" onClick={(event) => move("mundos", event)}>
                  Leer el fragmento <span aria-hidden="true">↓</span>
                </a>
              </div>
            </section>

            <section
              className="story-panel story-arrival"
              id="mundos"
              data-beat="1"
              tabIndex={-1}
              aria-labelledby="arrival-title"
            >
              <div className="static-illustrations" aria-hidden="true">
                <StoryArt
                  name="panorama"
                  alt=""
                  className="static-arrival"
                  sizes="95vw"
                />
                <StoryArt
                  name="mara"
                  alt=""
                  className="static-mara"
                  sizes="45vw"
                />
                <StoryArt
                  name="hand"
                  alt=""
                  className="static-hand"
                  sizes="50vw"
                />
              </div>
              <div className="arrival-note">
                <p className="story-overline">
                  <span aria-hidden="true">02</span> El pasaje inundado
                </p>
                <h2 id="arrival-title" className="visually-hidden">
                  Entra en la historia
                </h2>
                <blockquote lang="en">{storyAudio.passage}</blockquote>
                <div className="arrival-actions">
                  <ClipButton
                    clip="passage"
                    active={activeClip}
                    onPlay={play}
                  />
                  <a
                    className="story-link"
                    href="#descubre"
                    onClick={(event) => move("descubre", event)}
                  >
                    Encontrar la palabra <span aria-hidden="true">↘</span>
                  </a>
                </div>
              </div>
            </section>

            <section
              className="story-panel story-lookup"
              id="descubre"
              data-beat="2"
              tabIndex={-1}
              aria-labelledby="lookup-title"
            >
              <StoryArt
                name="hand"
                alt="Mara sostiene un farol en el pasaje inundado"
                className="static-lookup"
                sizes="(max-width: 680px) 90vw, 820px"
              />
              <div className="lookup-note">
                <p className="story-overline">
                  <span aria-hidden="true">03</span> Lee en contexto
                </p>
                <h2 id="lookup-title" className="visually-hidden">
                  Descubre una palabra
                </h2>
                <blockquote lang="en">
                  {sentenceStart}
                  <button
                    type="button"
                    lang="en"
                    data-source-word
                    className="story-word"
                    aria-expanded={lookup}
                    aria-controls="story-definition"
                    onClick={() => setLookup(!lookup)}
                  >
                    {storyAudio.word}
                  </button>
                  {sentenceEnd}
                </blockquote>
                <p className="lookup-guide">
                  Toca la palabra subrayada para ver qué significa en esta
                  frase.
                </p>
                <div
                  className="story-definition"
                  id="story-definition"
                  hidden={!lookup}
                >
                  <div>
                    <strong>Farol</strong>
                    <p>Aquí, una lámpara portátil con un asa.</p>
                  </div>
                  <button
                    type="button"
                    className="story-action"
                    onClick={() => {
                      setSaved(true);
                      move("aprende");
                    }}
                  >
                    {saved ? "Ver tarjeta" : "Guardar palabra"}{" "}
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </div>
            </section>

            <section
              className="story-panel story-study"
              id="aprende"
              data-beat="3"
              tabIndex={-1}
              aria-labelledby="study-heading"
            >
              <div className="study-paper" aria-hidden="true" />
              <article className="story-card">
                <header>
                  <p className="story-overline">
                    <span aria-hidden="true">04</span>{" "}
                    {saved ? "Palabra guardada" : "Tarjeta de ejemplo"}
                  </p>
                  <h2
                    className="term-title"
                    id="study-heading"
                    lang="en"
                    data-card-word
                  >
                    lantern
                  </h2>
                  <p className="story-ipa">{storyIpa}</p>
                </header>
                <div className="story-card-buttons">
                  <ClipButton clip="word" active={activeClip} onPlay={play} />
                  <button
                    className="story-action"
                    type="button"
                    aria-expanded={revealed}
                    aria-controls="story-answer"
                    onClick={() => {
                      if (playing.current && playing.current !== "word")
                        stopAudio();
                      setRevealed(!revealed);
                    }}
                  >
                    {revealed ? "Ocultar respuesta" : "Revelar respuesta"}
                  </button>
                </div>
                <div
                  className="story-answer"
                  id="story-answer"
                  hidden={!revealed}
                >
                  <div className="answer-context">
                    <p className="story-gloss">Farol</p>
                    <div>
                      <p lang="en">
                        {sentenceStart}
                        <u>{storyAudio.word}</u>
                        {sentenceEnd}
                      </p>
                      <p>Mara levantó el farol.</p>
                      <ClipButton
                        clip="sentence"
                        active={activeClip}
                        onPlay={play}
                      />
                    </div>
                    <div>
                      <p lang="en">
                        {exampleStart}
                        <u>{storyAudio.word}</u>
                        {exampleEnd}
                      </p>
                      <p>El farol se balanceaba en su gancho.</p>
                      <ClipButton
                        clip="example"
                        active={activeClip}
                        onPlay={play}
                      />
                    </div>
                  </div>
                  <VocabularyArt className="card-object" />
                </div>
              </article>
              <div className="study-note">
                <p>
                  El ejemplo y la pronunciación se guardan junto a la frase
                  original.
                </p>
                <a
                  className="story-link"
                  href="#mazo"
                  onClick={(event) => move("mazo", event, false, true)}
                >
                  Ver el mazo <span aria-hidden="true">→</span>
                </a>
              </div>
            </section>

            <section
              className="story-panel story-deck"
              id="mazo"
              data-beat="4"
              tabIndex={-1}
              aria-labelledby="deck-heading"
            >
              <div className="deck-note">
                <p className="story-overline">
                  <span aria-hidden="true">05</span> De una palabra a muchas
                </p>
                <h2 id="deck-heading">
                  Una lectura.
                  <br />
                  <em>Un mazo.</em>
                </h2>
                <p>
                  Trae un enlace, PDF, EPUB, DOCX, TXT o pasaje. Un agente
                  selecciona vocabulario en contexto y prepara el material de
                  estudio.
                </p>
                <Link className="story-action" href="/aprender?modo=mazo">
                  Crear un mazo <span aria-hidden="true">↗</span>
                </Link>
              </div>
              <div
                className="deck-spread"
                aria-label="Cuatro tarjetas de este pasaje"
              >
                <div className="deck-ticket deck-leaf-one">
                  <span lang="en">lifted</span>
                  <span>levantó</span>
                </div>
                <div className="deck-ticket deck-leaf-two">
                  <span lang="en">flooded</span>
                  <span>inundado</span>
                </div>
                <div className="deck-ticket deck-leaf-three">
                  <span lang="en">passage</span>
                  <span>pasadizo</span>
                </div>
                <div className="deck-ticket deck-leaf-main">
                  <VocabularyArt />
                  <span lang="en">lantern</span>
                  <span>farol</span>
                </div>
              </div>
            </section>

            <section
              className="story-panel story-review"
              id="recuerda"
              data-beat="5"
              tabIndex={-1}
              aria-labelledby="review-heading"
            >
              <div className="review-note">
                <p className="story-overline">
                  <span aria-hidden="true">06</span> Repetición espaciada
                </p>
                <h2 id="review-heading">¿Te acuerdas?</h2>
                <p>
                  Califica cuánto recordaste. Vokai programa el próximo repaso
                  según tu respuesta.
                </p>
              </div>
              <div className="review-book">
                <div className="review-question">
                  <p className="story-overline">Repaso de ejemplo</p>
                  <p className="review-word" lang="en">
                    lantern
                  </p>
                  {!reviewRevealed && (
                    <button
                      className="story-secondary"
                      type="button"
                      onClick={() => {
                        setReviewRevealed(true);
                        requestAnimationFrame(() =>
                          stage.current
                            ?.querySelector<HTMLButtonElement>(
                              ".story-ratings button",
                            )
                            ?.focus({ preventScroll: true }),
                        );
                      }}
                    >
                      Ver significado
                    </button>
                  )}
                  {reviewRevealed && <p className="review-meaning">Farol</p>}
                  <div
                    className="story-ratings"
                    role="group"
                    aria-label="Califica tu recuerdo"
                  >
                    {ratings.map(([rating, label]) => (
                      <button
                        type="button"
                        className="story-secondary"
                        aria-pressed={review?.rating === rating}
                        disabled={!reviewRevealed}
                        aria-disabled={Boolean(review)}
                        key={rating}
                        onClick={() => {
                          if (!review) rate(rating);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="review-calendar">
                  <p className="story-overline">Registro de esta semana</p>
                  <ol aria-label="Actividad del ejemplo">
                    {weekdays.map((day, i) => (
                      <li
                        data-checked={i === review?.day || undefined}
                        key={day}
                      >
                        <span>{day}</span>
                        <b
                          aria-label={
                            i === review?.day ? "Un repaso" : "Sin actividad"
                          }
                        >
                          {i === review?.day ? "✓" : "·"}
                        </b>
                      </li>
                    ))}
                  </ol>
                  <p className="review-status" aria-live="polite">
                    {review
                      ? `Próximo repaso en ${review.interval === 0 ? "10 minutos" : review.interval === 1 ? "1 día" : `${review.interval} días`}.`
                      : "Aún no hay repasos en este ejemplo."}
                  </p>
                  {review && (
                    <button
                      type="button"
                      className="story-reset"
                      onClick={reset}
                    >
                      Reiniciar el ejemplo
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section
              className="story-panel story-next"
              id="siguiente"
              data-beat="6"
              tabIndex={-1}
              aria-labelledby="next-heading"
            >
              <StoryArt
                name="passage"
                alt="Mara lleva el farol bajo un arco de la ciudad inundada"
                className="story-portal-art"
                sizes={fullSceneSizes}
              />
              <div className="story-next-copy">
                <p className="story-overline">
                  <span aria-hidden="true">✷</span> Abre tu próxima historia
                </p>
                <h2 id="next-heading">
                  ¿Qué quieres
                  <br />
                  <em>leer hoy?</em>
                </h2>
                <p className="next-genres">
                  Ciencia ficción, misterio, romance, clásicos, artículos o tus
                  propios documentos en inglés.
                </p>
                <ImportOptions enabled={urlEnabled} last />
              </div>
            </section>
            <div className="film-letter" lang="en" aria-hidden="true">
              lantern
            </div>
            <div className="film-card" lang="en" aria-hidden="true">
              <span>lantern</span>
            </div>
          </div>
        </div>
      </main>
      <audio ref={playback} preload="none" onEnded={stopAudio} />
      <div className="story-audio-status" role="status">
        {audioStatus}
      </div>
      <footer className="story-footer">
        <a
          href="#inicio"
          className="story-wordmark"
          onClick={(event) => move("inicio", event)}
          aria-label="Vokai, inicio"
        >
          vokai<i>.</i>
        </a>
        <details>
          <summary>Créditos de arte y audio</summary>
          <p>
            Ilustraciones originales preparadas para Vokai con ImageGen. Texto y
            pronunciación de la demostración preparados para Vokai. Audio con
            Kokoro, voz Michael (EE. UU.).
          </p>
          <a href="https://huggingface.co/hexgrad/Kokoro-82M">
            Modelo y licencia de Kokoro
          </a>
        </details>
        <Link className="story-link" href="/aprender">
          Mi espacio de estudio <span aria-hidden="true">↗</span>
        </Link>
      </footer>
    </div>
  );
}
