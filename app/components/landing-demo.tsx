"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Rating } from "../../src/domain/decks";
import { nextReview } from "../../src/domain/review";

const grades = [
  ["again", "Otra vez"],
  ["hard", "Difícil"],
  ["good", "Bien"],
  ["easy", "Fácil"],
] as const;
const weekdays = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const sentence = "Mara lifted the lantern.";
const translation = "Mara levantó el farol.";

function nextInterval(days: number) {
  return days === 0 ? "10 minutos" : days === 1 ? "1 día" : `${days} días`;
}

export function LandingDemo() {
  const [lookup, setLookup] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [review, setReview] = useState<{ day: number; interval: number }>();
  const [audioError, setAudioError] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const reveal = useRef<HTMLButtonElement>(null);
  const word = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (saved) reveal.current?.focus();
  }, [saved]);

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
    setReview({ interval: intervalDays, day: (now.getDay() + 6) % 7 });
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
        className="landing-demonstration landing-wrap"
        id="como-funciona"
        aria-labelledby="demos-title"
      >
        <header className="demo-header">
          <div>
            <p className="landing-kicker">Demostración interactiva</p>
            <h2 id="demos-title">
              Del pasaje <em>al repaso.</em>
            </h2>
          </div>
          <p>
            Prueba con un fragmento de ejemplo. Toca una palabra y sigue su
            recorrido hasta el mazo.
          </p>
        </header>

        <div className="demo-spread">
          <section className="demo-source" aria-labelledby="demo-source-title">
            <p className="landing-kicker">Capítulo I</p>
            <h3 id="demo-source-title">Elige tu historia</h3>
            <div className="demo-document">
              <span className="demo-document-fold" aria-hidden="true" />
              <span className="landing-kicker">Pasaje de ejemplo</span>
              <strong>El pasaje inundado</strong>
              <p>Novela breve · Inglés</p>
            </div>
            <p>Pega un enlace o texto, o importa PDF, EPUB, DOCX o TXT.</p>
          </section>

          <section className="demo-reader" aria-labelledby="demo-reader-title">
            <p className="landing-kicker">Capítulo II</p>
            <h3 id="demo-reader-title">Descubre las palabras</h3>
            <blockquote lang="en" className="demo-passage">
              Mara lifted the{" "}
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
              className="demo-meaning"
              id="demo-meaning"
              data-open={lookup || undefined}
            >
              {lookup ? (
                <>
                  <div>
                    <strong>Farol</strong>
                    <p>Una luz con asa que puedes llevar contigo.</p>
                  </div>
                  <button
                    className="landing-secondary"
                    type="button"
                    disabled={saved}
                    onClick={() => setSaved(true)}
                  >
                    {saved ? "Guardada" : "Guardar palabra"}
                  </button>
                </>
              ) : (
                <p>
                  Toca <strong lang="en">lantern</strong> para ver qué significa
                  aquí.
                </p>
              )}
            </div>
          </section>

          <section className="demo-study" aria-labelledby="demo-study-title">
            <p className="landing-kicker">Capítulo III</p>
            <h3 id="demo-study-title">Hazlas tuyas</h3>
            <article
              className="demo-flashcard"
              data-saved={saved || undefined}
              data-revealed={revealed || undefined}
            >
              {saved ? (
                <>
                  <p className="landing-kicker">Tarjeta de ejemplo</p>
                  <div className="demo-card-term">
                    <strong lang="en">lantern</strong>
                    <span lang="en">/ˈlæn.tɚn/</span>
                  </div>
                  <div className="demo-audio-row">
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
                    {audioError && (
                      <span role="status">
                        Audio no disponible en este navegador.
                      </span>
                    )}
                  </div>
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
                  {revealed && (
                    <div className="demo-answer" id="demo-answer">
                      <Image
                        src="/editorial/farol.webp"
                        alt="Farol portátil de queroseno"
                        width={240}
                        height={410}
                        sizes="72px"
                      />
                      <div>
                        <p className="demo-translation">Farol</p>
                        <p lang="en">{sentence}</p>
                        <p>{translation}</p>
                      </div>
                    </div>
                  )}
                  {revealed && (
                    <a className="landing-alt" href="#aprendizaje">
                      Probar el repaso <span aria-hidden="true">↓</span>
                    </a>
                  )}
                </>
              ) : (
                <>
                  <span className="demo-card-lines" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <p>
                    Guarda la palabra para crear la tarjeta con su significado y
                    pronunciación.
                  </p>
                </>
              )}
            </article>
          </section>
        </div>
        <aside
          className="demo-automatic"
          aria-label="Creación automática de mazos"
        >
          <div>
            <p className="landing-kicker">Mazo automático</p>
            <strong>Vokai también puede elegir las palabras por ti.</strong>
          </div>
          <p>
            Del texto original a un mazo con significados en contexto,
            pronunciación e imágenes cuando hay una coincidencia adecuada.
          </p>
          <Link className="landing-alt" href="/aprender?modo=mazo">
            Crear mi mazo <span aria-hidden="true">↗</span>
          </Link>
        </aside>
      </section>

      <section
        className="landing-rehearsal"
        id="aprendizaje"
        aria-labelledby="rehearsal-title"
      >
        <div className="rehearsal-inner landing-wrap">
          <div className="rehearsal-copy">
            <p className="landing-kicker">Repetición espaciada</p>
            <h2 id="rehearsal-title">Vuelve cuando toque.</h2>
            <p>
              Escucha la palabra, revela su sentido y elige cuánto recordaste.
              Vokai ajusta el siguiente repaso y registra tu avance en el
              calendario.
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
                  data-rating={rating}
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
                  ? "Elige una respuesta para programar el repaso de ejemplo."
                  : "Revela la tarjeta para probar un repaso."}
            </p>
          </div>
          <div className="rehearsal-calendar">
            <p className="landing-kicker">Calendario del ejemplo</p>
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
                <dt>{review ? "Repaso" : "Repasos"}</dt>
                <dd>{review ? 1 : 0}</dd>
              </div>
              <div>
                <dt>{review ? "Día de racha" : "Días de racha"}</dt>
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
      </section>
    </>
  );
}
