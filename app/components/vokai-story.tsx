"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type MouseEvent } from "react";
import type { Rating } from "../../src/domain/decks";
import { nextReview } from "../../src/domain/review";
import { StartWithUrl } from "./start-with-url";
import {
  focusStoryBeat,
  jumpToBeat,
  storyBeats,
  useStoryMotion,
  type BeatId,
} from "./story-motion";

const base = "/vokai/story/";
const fullSceneSizes = "max(100vw, 150svh)";
const sentence = "Mara lifted the lantern.";
const story =
  sentence + " Its light reached the other side of the flooded passage.";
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
  eager = false,
  sizes,
}: {
  name: string;
  alt: string;
  className: string;
  preload?: boolean;
  eager?: boolean;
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
        loading={eager ? "eager" : undefined}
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
  const focusRequest = useRef<{ id: Beat; form?: boolean } | null>(null);
  const [paused, setPaused] = useState(false);
  const [lookup, setLookup] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [audioStatus, setAudioStatus] = useState("");
  const [review, setReview] = useState<{
    rating: Rating;
    interval: number;
    day: number;
  }>();
  useStoryMotion(shell, stage, paused, story, focusRequest);

  function move(
    beat: Beat,
    event?: MouseEvent<HTMLAnchorElement>,
    form = false,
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
    if (location.hash !== hash) history.replaceState(history.state, "", hash);
    const live = shell.current.hasAttribute("data-live");
    focusRequest.current = live ? { id: beat, form } : null;
    jumpToBeat(beat, shell.current, stage.current);
    if (!live) focusStoryBeat(beat, stage.current, form);
  }

  function toggleMotion() {
    focusRequest.current = null;
    setPaused((value) => !value);
  }

  async function play() {
    if (!playback.current) return;
    try {
      playback.current.currentTime = 0;
      await playback.current.play();
      setAudioStatus("Pronunciación en inglés");
    } catch {
      setAudioStatus("Audio no disponible en este navegador.");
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
          <button
            className="story-pause"
            type="button"
            aria-pressed={paused}
            aria-label={paused ? "Reanudar movimiento" : "Pausar movimiento"}
            onClick={toggleMotion}
            title={paused ? "Reanudar movimiento" : "Pausar movimiento"}
          >
            {paused ? "▷" : "Ⅱ"}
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
                sizes={fullSceneSizes}
                preload
              />
              <div className="film-engraving" />
              <StoryArt
                name="mara"
                alt=""
                className="film-portrait"
                sizes="(max-width: 680px) 43vw, 380px"
              />
              <StoryArt
                name="hand"
                alt=""
                className="film-hand"
                sizes={fullSceneSizes}
              />
              <div className="film-letter" lang="en">
                lantern
              </div>
              <VocabularyArt className="film-object-art" />
              <div className="film-ember" />
            </div>

            <section
              className="story-panel story-cover"
              id="inicio"
              data-beat="0"
              tabIndex={-1}
              aria-labelledby="story-heading"
            >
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
                <blockquote lang="en">
                  <span className="visually-hidden">{story}</span>
                  <span data-typed aria-hidden="true">
                    {story}
                  </span>
                </blockquote>
                <a
                  className="story-link"
                  href="#descubre"
                  onClick={(event) => move("descubre", event)}
                >
                  Encontrar la palabra <span aria-hidden="true">↘</span>
                </a>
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
                  Mara lifted the{" "}
                  <button
                    type="button"
                    lang="en"
                    data-source-word
                    className="story-word"
                    aria-expanded={lookup}
                    aria-controls="story-definition"
                    onClick={() => setLookup(!lookup)}
                  >
                    lantern
                  </button>
                  .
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
              <div className="study-edge" aria-hidden="true">
                Aa
              </div>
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
                  <p className="story-ipa">/ˈlæn.tɚn/</p>
                </header>
                <VocabularyArt className="card-object" />
                <div className="story-card-buttons">
                  <button
                    className="story-secondary"
                    type="button"
                    onClick={() => void play()}
                  >
                    <span aria-hidden="true">▶</span> Escuchar
                  </button>
                  <button
                    className="story-action"
                    type="button"
                    aria-expanded={revealed}
                    aria-controls="story-answer"
                    onClick={() => setRevealed(!revealed)}
                  >
                    {revealed ? "Ocultar respuesta" : "Revelar respuesta"}
                  </button>
                </div>
                <p className="visually-hidden" role="status">
                  {audioStatus}
                </p>
                <div
                  className="story-answer"
                  id="story-answer"
                  hidden={!revealed}
                >
                  <p className="story-gloss">Farol</p>
                  <p lang="en">
                    Mara lifted the <u>lantern</u>.
                  </p>
                  <p>Mara levantó el farol.</p>
                  <p lang="en">
                    The <u>lantern</u> swung from its hook.
                  </p>
                  <p>El farol se balanceaba en su gancho.</p>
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
                  onClick={(event) => move("mazo", event)}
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
                  {!revealed && (
                    <button
                      className="story-secondary"
                      type="button"
                      onClick={() => {
                        setRevealed(true);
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
                  {revealed && <p className="review-meaning">Farol</p>}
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
                        disabled={!revealed}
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
                alt="Luz dorada al final de una biblioteca inundada"
                className="story-portal-art"
                sizes={fullSceneSizes}
                eager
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
                <ImportOptions enabled={urlEnabled} last />
              </div>
            </section>
          </div>
        </div>
      </main>
      <audio
        ref={playback}
        src="/editorial/lantern.ogg"
        preload="none"
        onEnded={() => setAudioStatus("")}
      />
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
            Ilustraciones originales preparadas para Vokai con ImageGen. Texto
            de la demostración escrito para Vokai. Pronunciación de Neskaya, CC
            BY-SA 3.0.
          </p>
          <a href="https://commons.wikimedia.org/wiki/File:En-us-lantern.ogg">
            Grabación y licencia
          </a>
        </details>
        <Link className="story-link" href="/aprender">
          Mi espacio de estudio <span aria-hidden="true">↗</span>
        </Link>
      </footer>
    </div>
  );
}
