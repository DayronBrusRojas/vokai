"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Rating } from "../../../src/domain/decks";
import { nextReview } from "../../../src/domain/review";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Sparkle,
} from "lucide-react";

const grades = [
  ["again", "Otra vez"],
  ["hard", "Difícil"],
  ["good", "Bien"],
  ["easy", "Fácil"],
] as const;
const weekdays = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

function nextInterval(days: number) {
  return days === 0 ? "10 minutos" : days === 1 ? "1 día" : `${days} días`;
}

export function LandingDemo() {
  const [lookup, setLookup] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [review, setReview] = useState<{
    day: number;
    interval: number;
    rating: Rating;
  }>();
  const [audioError, setAudioError] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const reveal = useRef<HTMLButtonElement>(null);
  const word = useRef<HTMLButtonElement>(null);
  const study = useRef<HTMLElement>(null);
  const meaning = useRef<HTMLDivElement>(null);
  const jump = useRef<Animation | null>(null);

  useEffect(() => () => jump.current?.cancel(), []);
  useEffect(() => {
    if (saved) reveal.current?.focus({ preventScroll: true });
  }, [saved]);

  async function saveWord() {
    if (jump.current) return;
    const selected = word.current;
    const page = selected?.closest(".landing");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const animate =
      selected &&
      page &&
      !page.hasAttribute("data-motion-paused") &&
      !reduced.matches;
    if (animate) {
      const source = selected.getBoundingClientRect();
      const destination = meaning.current?.getBoundingClientRect() ?? source;
      const slip = document.createElement("span");
      slip.className = "demo-transfer";
      slip.textContent = selected.textContent;
      slip.setAttribute("aria-hidden", "true");
      slip.style.left = `${source.left}px`;
      slip.style.top = `${source.top}px`;
      page.append(slip);
      const distance = Math.min(
        innerHeight - source.top - 48,
        destination.bottom - source.top,
      );
      const end = Math.max(
        source.left,
        Math.min(innerWidth - 125, destination.right - 150),
      );
      jump.current = slip.animate(
        [
          { transform: "translate(0,0) rotate(0deg) scale(.9)" },
          {
            transform: `translate(${end - source.left}px,${Math.max(24, distance)}px) rotate(-7deg) scale(1.13)`,
          },
        ],
        {
          duration: 510,
          easing: "cubic-bezier(.2,.72,.25,1)",
          fill: "forwards",
        },
      );
      const finish = () => jump.current?.finish();
      const pause = new MutationObserver(() => {
        if (page.hasAttribute("data-motion-paused")) finish();
      });
      pause.observe(page, { attributeFilter: ["data-motion-paused"] });
      reduced.addEventListener("change", finish);
      try {
        await jump.current.finished;
      } catch {
        return;
      } finally {
        pause.disconnect();
        reduced.removeEventListener("change", finish);
        slip.remove();
        jump.current = null;
      }
    }

    setSaved(true);
    const reducedNow =
      reduced.matches || page?.hasAttribute("data-motion-paused");
    study.current?.scrollIntoView({
      behavior: reducedNow ? "instant" : "smooth",
    });
    reveal.current?.focus({ preventScroll: true });
  }

  async function playPronunciation() {
    if (!audio.current) return;
    try {
      audio.current.currentTime = 0;
      await audio.current.play();
      setAudioError(false);
    } catch {
      setAudioError(true);
    }
  }

  function rate(rating: Rating) {
    const now = new Date();
    const { intervalDays } = nextReview(now, rating, 0);
    setReview({ rating, interval: intervalDays, day: (now.getDay() + 6) % 7 });
  }

  function reset() {
    audio.current?.pause();
    setLookup(false);
    setSaved(false);
    setRevealed(false);
    setReview(undefined);
    setAudioError(false);
    word.current?.focus();
  }

  return (
    <>
      <section
        className="scene-reader"
        id="descubre"
        data-track
        data-tone="paper"
        aria-labelledby="demo-reader-title"
      >
        <div className="paper-turn" aria-hidden="true" />
        <div className="reader-layout landing-wrap">
          <header className="reader-heading">
            <p className="landing-kicker">
              <span>02</span> Lector interactivo
            </p>
            <h2 className="scene-title" id="demo-reader-title">
              Descubre<span>.</span>
            </h2>
            <p>
              Toca <strong lang="en">lantern</strong> para descubrir qué
              significa en este pasaje.
            </p>
          </header>
          <div className="reader-folio">
            <p className="landing-kicker folio-label">
              <Sparkle className="inline-icon" size="1em" aria-hidden /> El
              pasaje inundado
            </p>
            <blockquote lang="en" className="demo-passage">
              <span className="demo-capital">M</span>ara lifted the{" "}
              <button
                ref={word}
                className="demo-word"
                type="button"
                aria-expanded={lookup}
                aria-controls="demo-meaning"
                onClick={() => setLookup(!lookup)}
              >
                lantern
              </button>
              . Its light reached the other side of the flooded passage. Beyond
              it, a stairway led back to the surface.
            </blockquote>
            <div
              ref={meaning}
              className="demo-meaning"
              id="demo-meaning"
              hidden={!lookup}
            >
              <div>
                <strong>Farol</strong>
                <p>Una luz con asa que puedes llevar contigo.</p>
              </div>
              <button
                className="primary landing-primary"
                type="button"
                onClick={() => void saveWord()}
              >
                {saved ? "Volver a la tarjeta" : "Guardar y ver tarjeta"}{" "}
                <ArrowDownRight
                  className="inline-icon"
                  size="1em"
                  aria-hidden
                />
              </button>
            </div>
            <Link
              className="landing-alt reader-link"
              href="/aprender?modo=lectura"
            >
              Abrir una lectura propia{" "}
              <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <section
        className="scene-study"
        id="aprende"
        ref={study}
        data-track
        data-tone="ink"
        aria-labelledby="demo-study-title"
      >
        <div className="study-ruling" aria-hidden="true" />
        <div className="study-layout landing-wrap">
          <header className="study-heading">
            <p className="landing-kicker">
              <span>03</span> Del texto a la tarjeta
            </p>
            <h2 className="scene-title" id="demo-study-title">
              Aprende<span>.</span>
            </h2>
            <p>
              Escucha la palabra y trata de recordar qué significaba antes de
              ver la respuesta.
            </p>
            <Link className="landing-alt" href="/aprender?modo=mazo">
              Crear un mazo automático{" "}
              <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
            </Link>
          </header>
          <article
            className="demo-flashcard"
            data-saved={saved || undefined}
            data-revealed={revealed || undefined}
          >
            <p className="landing-kicker card-caption">
              <Sparkle className="inline-icon" size="1em" aria-hidden /> Tarjeta
              de ejemplo
            </p>
            <div className="demo-card-term">
              <strong lang="en">lantern</strong>
              <span lang="en">/ˈlæn.tɚn/</span>
            </div>
            {saved ? (
              <>
                <div className="card-actions">
                  <button
                    className="landing-secondary"
                    type="button"
                    onClick={() => void playPronunciation()}
                  >
                    <span aria-hidden="true">▶</span> Escuchar
                  </button>
                  <audio
                    ref={audio}
                    src="/editorial/lantern.ogg"
                    preload="none"
                  />
                  <button
                    className={
                      revealed ? "landing-secondary" : "primary landing-primary"
                    }
                    ref={reveal}
                    type="button"
                    aria-expanded={revealed}
                    aria-controls="demo-answer"
                    onClick={() => setRevealed(!revealed)}
                  >
                    {revealed ? "Ocultar respuesta" : "Revelar respuesta"}
                  </button>
                </div>
                {audioError && (
                  <p role="status">Audio no disponible en este navegador.</p>
                )}
                <div
                  className="demo-answer"
                  id="demo-answer"
                  hidden={!revealed}
                >
                  <Image
                    src="/editorial/farol.webp"
                    alt="Farol portátil de queroseno"
                    width={240}
                    height={410}
                    sizes="96px"
                  />
                  <div className="answer-copy">
                    <p className="demo-translation">Farol</p>
                    <div>
                      <p className="landing-kicker">Frase original</p>
                      <p lang="en">
                        Mara lifted the <u>lantern</u>.
                      </p>
                      <p>Mara levantó el farol.</p>
                    </div>
                    <div>
                      <p className="landing-kicker">Otro ejemplo</p>
                      <p lang="en">
                        The <u>lantern</u> swung from its hook.
                      </p>
                      <p>El farol se balanceaba en su gancho.</p>
                    </div>
                  </div>
                </div>
                {revealed && (
                  <a className="landing-alt" href="#recuerda">
                    Probar el repaso{" "}
                    <ArrowDown className="inline-icon" size="1em" aria-hidden />
                  </a>
                )}
              </>
            ) : (
              <a className="landing-alt" href="#descubre">
                Guarda la palabra en el lector para activar la tarjeta{" "}
                <ArrowUp className="inline-icon" size="1em" aria-hidden />
              </a>
            )}
          </article>
        </div>
      </section>

      <section
        className="scene-recall"
        id="recuerda"
        data-track
        data-tone="paper"
        aria-labelledby="rehearsal-title"
      >
        <div className="recall-layout landing-wrap">
          <header className="recall-heading">
            <p className="landing-kicker">
              <span>04</span> Repetición espaciada
            </p>
            <h2 className="scene-title" id="rehearsal-title">
              Recuerda<span>.</span>
            </h2>
            <p>
              Califica cuánto recordaste. Según tu respuesta, Vokai programa el
              próximo repaso y registra la actividad en el calendario.
            </p>
          </header>
          <div className="recall-notebook">
            <div className="recall-log">
              <p className="landing-kicker">
                <Sparkle className="inline-icon" size="1em" aria-hidden />{" "}
                Repaso de ejemplo
              </p>
              <p className="recall-term" lang="en">
                lantern
              </p>
              <div
                className="demo-ratings"
                role="group"
                aria-label="Califica el recuerdo en la demo"
              >
                {grades.map(([rating, label]) => (
                  <button
                    key={rating}
                    type="button"
                    disabled={!revealed || Boolean(review)}
                    aria-pressed={review?.rating === rating}
                    onClick={() => rate(rating)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="rehearsal-status" aria-live="polite">
                {review
                  ? `Siguiente repaso en ${nextInterval(review.interval)}.`
                  : revealed
                    ? "Elige una respuesta para programar el repaso."
                    : "Revela la tarjeta para probar el repaso."}
              </p>
            </div>
            <div className="rehearsal-calendar">
              <p className="landing-kicker">Actividad de esta semana</p>
              <ol
                className="demo-week"
                aria-label="Actividad de la semana de ejemplo"
              >
                {weekdays.map((day, index) => (
                  <li
                    key={day}
                    data-reviewed={review?.day === index || undefined}
                    aria-label={`${day}: ${review?.day === index ? "1 repaso" : "sin actividad"}`}
                  >
                    <span>{day}</span>
                    <i aria-hidden="true" />
                  </li>
                ))}
              </ol>
              <dl className="demo-counts">
                <div>
                  <dt>Repasos</dt>
                  <dd>{review ? 1 : 0}</dd>
                </div>
                <div>
                  <dt>Días de racha</dt>
                  <dd>{review ? 1 : 0}</dd>
                </div>
              </dl>
              {saved && (
                <button
                  className="landing-secondary"
                  type="button"
                  onClick={reset}
                >
                  Reiniciar el ejemplo
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
