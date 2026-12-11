import Image from "next/image";
import Link from "next/link";
import { EditorialMotion } from "./components/editorial-motion";
import { StartWithUrl } from "./components/start-with-url";
import "./landing.css";

export default function Home() {
  const urlEnabled = process.env.VOKAI_DISABLE_URLS !== "1";

  return (
    <div className="landing" id="inicio">
      <a className="landing-skip" href="#contenido">
        Saltar al contenido
      </a>
      <header className="landing-header landing-wrap">
        <Link href="/" className="landing-wordmark" aria-label="Vokai, inicio">
          <span className="landing-bookmark" aria-hidden="true">
            V
          </span>
          vokai<span className="landing-brand-period">.</span>
        </Link>
        <nav aria-label="Portada">
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#aprendizaje">Experiencia de aprendizaje</a>
        </nav>
        <Link href="/aprender" className="landing-enter">
          Entrar <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <main className="landing-main" id="contenido" tabIndex={-1}>
        <section className="landing-hero" aria-labelledby="landing-title">
          <figure className="landing-plate">
            <div className="landing-artwork">
              <Image
                src="/vokai-lectura.webp"
                alt="Un libro abierto sobre un escritorio, pintado por Jan Vermeulen"
                fill
                sizes="(max-width: 760px) 100vw, 65vw"
                preload
              />
            </div>
            <figcaption>
              Jan Vermeulen · <cite>Bodegón con libro abierto</cite>
            </figcaption>
          </figure>

          <div className="landing-hero-inner">
            <div className="landing-intro">
              <p className="landing-kicker landing-entrance">
                Inglés a partir de tus lecturas
              </p>
              <h1 className="landing-entrance" id="landing-title">
                Lee lo que amas.
                <br />
                <em>Aprende lo que aún no sabes.</em>
              </h1>
              <div className="landing-entrance landing-intro-actions">
                <p className="landing-lede">
                  Convierte tus novelas, artículos y libros favoritos en
                  palabras que puedas usar y recordar.
                </p>
                {urlEnabled ? (
                  <StartWithUrl />
                ) : (
                  <Link
                    className="primary landing-primary"
                    href="/aprender?modo=mazo"
                  >
                    Empezar a aprender <span aria-hidden="true">↗</span>
                  </Link>
                )}
                <Link className="landing-alt" href="/aprender?modo=lectura">
                  Importar un libro, archivo o texto{" "}
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            </div>

            <details className="landing-margin-note landing-entrance">
              <summary>
                <span className="landing-kicker">Una palabra en contexto</span>
                <span className="landing-note-line">
                  <strong lang="en">turn over</strong>
                  <span className="landing-note-toggle" aria-hidden="true">
                    +
                  </span>
                </span>
              </summary>
              <p>
                Pasar la página, cuando lo que se voltea es la hoja de un libro.
              </p>
            </details>
          </div>
        </section>

        <div className="landing-below-hero landing-wrap">
          <a href="#como-funciona" className="landing-alt">
            Del libro a tus tarjetas <span aria-hidden="true">↓</span>
          </a>
          <EditorialMotion />
        </div>

        <section
          id="como-funciona"
          className="landing-section landing-wrap"
          aria-labelledby="landing-how"
        >
          <div className="landing-section-title" data-landing-reveal>
            <p className="landing-kicker">Cómo funciona</p>
            <h2 id="landing-how">
              Tu próxima lectura, <em>tu próxima lección.</em>
            </h2>
          </div>
          <ol className="landing-steps" data-landing-reveal>
            <li>
              <h3>Elige una lectura</h3>
              <p>
                Pega un enlace o texto. También puedes subir un PDF, EPUB, DOCX
                o TXT.
              </p>
            </li>
            <li>
              <h3>Descubre nuevas palabras</h3>
              <p>
                Toca una expresión mientras lees o deja que Vokai elija el
                vocabulario y prepare el mazo.
              </p>
            </li>
            <li>
              <h3>Recuerda lo que aprendiste</h3>
              <p>
                Escucha y repasa con citas y ejemplos. Vokai programa el próximo
                repaso según cómo te fue.
              </p>
            </li>
          </ol>
          <div className="landing-actions">
            <Link
              href="/aprender?modo=mazo"
              className="primary landing-primary"
            >
              Crear un mazo <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/aprender?modo=lectura" className="landing-alt">
              Leer y guardar palabras <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </section>

        <section
          id="aprendizaje"
          className="landing-experience"
          aria-labelledby="landing-experience"
        >
          <div className="landing-experience-inner landing-wrap">
            <div className="landing-experience-text" data-landing-reveal>
              <p className="landing-kicker">Experiencia de aprendizaje</p>
              <h2 id="landing-experience">
                Cada palabra tiene <em>su historia.</em>
              </h2>
              <p>
                Guarda el significado que encaja con tu lectura. Las tarjetas
                reúnen la frase original, la pronunciación y un ejemplo nuevo.
                Algunas incluyen una imagen con licencia. El calendario recoge
                tus repasos y rachas.
              </p>
            </div>
            <figure className="landing-library-art" data-landing-reveal>
              <Image
                src="/vokai-biblioteca.webp"
                alt="Un lector en una escalera de biblioteca, pintado por Carl Spitzweg"
                width={720}
                height={1341}
                sizes="(max-width: 760px) 70vw, 30vw"
              />
              <figcaption>
                Carl Spitzweg · <cite>El ratón de biblioteca</cite>
              </figcaption>
            </figure>
            <article className="landing-example" data-landing-reveal>
              <p className="landing-kicker">Tarjeta de ejemplo</p>
              <strong lang="en">turn over</strong>
              <blockquote lang="en">
                She <mark>turned over</mark> the page to see what happened next.
              </blockquote>
              <details>
                <summary>Revelar significado</summary>
                <p>
                  <b>Pasar la página.</b> Pasó la página para ver qué ocurría
                  después.
                </p>
              </details>
            </article>
          </div>
        </section>

        <section
          className="landing-close landing-wrap"
          aria-labelledby="landing-close"
          data-landing-reveal
        >
          <h2 id="landing-close">¿Qué quieres leer hoy?</h2>
          <Link
            href="/aprender?modo=lectura"
            className="primary landing-primary"
          >
            Empezar a aprender <span aria-hidden="true">↗</span>
          </Link>
        </section>
      </main>

      <footer className="landing-footer landing-wrap">
        <Link href="/" className="landing-wordmark">
          vokai<span className="landing-brand-period">.</span>
        </Link>
        <Link href="/aprender" className="landing-alt">
          Mi espacio de estudio <span aria-hidden="true">↗</span>
        </Link>
      </footer>
    </div>
  );
}
