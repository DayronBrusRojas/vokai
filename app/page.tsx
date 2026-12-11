import { headers } from "next/headers";
import Link from "next/link";
import { EditorialMotion } from "./components/editorial-motion";
import { LandingDemo } from "./components/landing-demo";
import { StartWithUrl } from "./components/start-with-url";
import { WorldCover, worlds } from "./components/world-covers";
import { WorldGallery } from "./components/world-gallery";
import { hasPrivateCoverSet, localEditorialHost } from "./editorial-media";
import "./landing.css";

const sources = [
  [
    "Vid Pogacnik · Tejados de Rothenburg, CC BY 3.0",
    "https://commons.wikimedia.org/wiki/File:The_roofs_of_Rothenburg.jpg",
  ],
  [
    "U.S. Army · Cerca de Verdún, 1918",
    "https://commons.wikimedia.org/wiki/File:USA_infantry_Verdun_WWI.jpg",
  ],
  [
    "U.S. Army Signal Corps · Renault FT",
    "https://commons.wikimedia.org/wiki/File:Renault_tank.jpg",
  ],
  [
    "Willis I. Milham · Time and Timekeepers, 1922",
    "https://commons.wikimedia.org/wiki/File:Tower_clock_movement.png",
  ],
  [
    "NOAA Ocean Exploration & Research · Medusa de las Marianas, CC BY-SA 2.0",
    "https://commons.wikimedia.org/wiki/File:Jellyfish_-_Flickr_-_NOAA_Ocean_Exploration_%5E_Research.jpg",
  ],
  [
    "Fotografía del farol · Dominio público",
    "https://commons.wikimedia.org/wiki/File:Kerosene_lantern.jpg",
  ],
  [
    "Neskaya · Pronunciación, CC BY-SA 3.0",
    "https://commons.wikimedia.org/wiki/File:En-us-lantern.ogg",
  ],
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ edicion?: string }>;
}) {
  let privateEdition = false;
  if (process.env.NODE_ENV === "development") {
    const [requestHeaders, params] = await Promise.all([
      headers(),
      searchParams,
    ]);
    privateEdition =
      localEditorialHost(requestHeaders.get("host")) &&
      params.edicion !== "publica" &&
      hasPrivateCoverSet();
  }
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
          <a href="#mundos">Mundos</a>
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#aprendizaje">Aprendizaje</a>
        </nav>
        <Link href="/aprender" className="landing-enter">
          Entrar <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <main className="landing-main" id="contenido" tabIndex={-1}>
        <section
          className="landing-hero landing-wrap"
          aria-labelledby="landing-title"
        >
          <div className="landing-intro">
            <p className="landing-kicker landing-eyebrow">
              Inglés a partir de tus lecturas
            </p>
            <h1 id="landing-title">
              <span>
                Lee lo que <em>amas.</em>
              </span>
              <span>Aprende lo que aún no sabes.</span>
            </h1>
            <div className="landing-intro-actions">
              <p className="landing-lede">
                Pega el enlace de tu próxima lectura. Vokai prepara un mazo con
                palabras, ejemplos y pronunciaciones de esa historia.
              </p>
              {urlEnabled ? (
                <StartWithUrl />
              ) : (
                <Link
                  className="primary landing-primary"
                  href="/aprender?modo=mazo"
                >
                  Crear mi mazo <span aria-hidden="true">↗</span>
                </Link>
              )}
              <Link className="landing-alt" href="/aprender?modo=lectura">
                Importar un libro, archivo o texto{" "}
                <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </div>

          <figure className="landing-frontispiece">
            <div className="frontispiece-stack">
              <div className="frontispiece-cover frontispiece-left">
                <WorldCover
                  world={worlds[0]}
                  privateEdition={privateEdition}
                  sizes="(max-width: 720px) 42vw, 250px"
                />
              </div>
              <div className="frontispiece-cover frontispiece-right">
                <WorldCover
                  world={worlds[1]}
                  privateEdition={privateEdition}
                  sizes="(max-width: 720px) 40vw, 240px"
                />
              </div>
              <div className="frontispiece-cover frontispiece-main">
                <WorldCover
                  world={worlds[4]}
                  privateEdition={privateEdition}
                  priority
                  sizes="(max-width: 430px) 45vw, (max-width: 720px) 44vw, (max-width: 1100px) 28vw, 310px"
                />
              </div>
            </div>
            <a className="frontispiece-note" href="#mundos">
              <span className="landing-kicker">Elige tu mundo</span>
              <span aria-hidden="true">↘</span>
            </a>
            <figcaption>Historias que puedes convertir en lecciones</figcaption>
          </figure>
        </section>

        <div className="landing-below-hero landing-wrap">
          <a href="#como-funciona" className="landing-alt">
            Probar con un fragmento <span aria-hidden="true">↓</span>
          </a>
          <EditorialMotion />
        </div>

        <section
          className="landing-worlds"
          id="mundos"
          aria-labelledby="worlds-title"
        >
          <div className="landing-wrap worlds-inner">
            <header className="worlds-header">
              <p className="landing-kicker">La biblioteca</p>
              <h2 id="worlds-title">
                Cada historia es un mundo. <em>Cada palabra, una puerta.</em>
              </h2>
              <p>
                Novelas ligeras, aventuras, artículos y libros técnicos. Elige
                algo que ya te interesa y descubre el inglés que vive ahí.
              </p>
            </header>
            <WorldGallery privateEdition={privateEdition} />
          </div>
        </section>

        <LandingDemo />

        <section
          className="landing-close landing-wrap"
          aria-labelledby="landing-close"
        >
          <figure className="close-illustrations" aria-hidden="true">
            <WorldCover
              world={worlds[3]}
              privateEdition={privateEdition}
              sizes="(max-width: 720px) 30vw, 190px"
            />
            <WorldCover
              world={worlds[2]}
              privateEdition={privateEdition}
              sizes="(max-width: 720px) 27vw, 170px"
            />
          </figure>
          <div className="close-copy">
            <h2 id="landing-close">
              ¿Qué quieres <em>leer hoy?</em>
            </h2>
            <p>
              Trae la historia. Vokai prepara las tarjetas que te ayudarán a
              seguir leyéndola.
            </p>
            <div className="landing-actions">
              <Link
                href="/aprender?modo=mazo"
                className="primary landing-primary"
              >
                Crear un mazo <span aria-hidden="true">↗</span>
              </Link>
              <Link href="/aprender?modo=lectura" className="landing-alt">
                Leer y guardar palabras
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer landing-wrap">
        <Link href="/" className="landing-wordmark" aria-label="Vokai, inicio">
          vokai<span className="landing-brand-period">.</span>
        </Link>
        <details className="landing-credits">
          <summary>Créditos de arte y audio</summary>
          {privateEdition && (
            <p>
              Las cinco portadas adjuntas están disponibles en este equipo.{" "}
              <Link href="/?edicion=publica">Ver la edición pública</Link>
            </p>
          )}
          <ul>
            {sources.slice(privateEdition ? 5 : 0).map(([label, url]) => (
              <li key={url}>
                <a href={url}>{label}</a>
              </li>
            ))}
          </ul>
          <p>
            Las fotografías y el grabado de la edición pública se adaptaron al
            formato de portada.
          </p>
          <p>
            Licencias{" "}
            <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
            ,{" "}
            <a href="https://creativecommons.org/licenses/by-sa/2.0/">
              CC BY-SA 2.0
            </a>{" "}
            y{" "}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/">
              CC BY-SA 3.0
            </a>
            .
          </p>
        </details>
        <Link href="/aprender" className="landing-alt">
          Mi espacio de estudio <span aria-hidden="true">↗</span>
        </Link>
      </footer>
    </div>
  );
}
