import { headers } from "next/headers";
import Link from "next/link";
import { EditorialNavigation } from "./components/landing/editorial-motion";
import { LandingDemo } from "./components/landing/landing-demo";
import { StartWithUrl } from "./components/landing/start-with-url";
import { WorldArtwork, worlds } from "./components/landing/world-covers";
import { WorldGallery } from "./components/landing/world-gallery";
import { hasPrivateCoverSet, localEditorialHost } from "./editorial-media";
import { ArrowDown, ArrowUpRight, Sparkle } from "lucide-react";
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
      <EditorialNavigation />
      <main className="landing-content" id="contenido" tabIndex={-1}>
        <section
          className="landing-hero"
          id="prologo"
          data-track
          data-chapter="inicio"
          data-tone="ink"
          aria-labelledby="landing-title"
        >
          <div className="hero-panorama" aria-hidden="true">
            <div className="hero-fragment hero-rooftops">
              <WorldArtwork
                world={worlds[0]}
                privateEdition={privateEdition}
                priority
                sizes="(max-width: 600px) 100vw, 66vw"
              />
            </div>
            <div className="hero-fragment hero-depths">
              <WorldArtwork
                world={worlds[4]}
                privateEdition={privateEdition}
                priority
                sizes="(max-width: 600px) 85vw, 61vw"
              />
            </div>
          </div>
          <div className="hero-wash" aria-hidden="true" />
          <div className="hero-frame" aria-hidden="true">
            <i />
            <i />
          </div>
          <div className="landing-intro landing-wrap">
            <p className="landing-kicker hero-kicker">
              <Sparkle className="inline-icon" size="1em" aria-hidden /> Inglés
              a partir de tus lecturas
            </p>
            <h1 id="landing-title">
              Cada historia
              <br />
              es un <em>mundo.</em>
            </h1>
            <p className="hero-subtitle">Cada palabra, una puerta.</p>
            <p className="landing-lede">
              Convierte tus lecturas en tarjetas de inglés con significado en
              contexto, ejemplos y pronunciación.
            </p>
            <div className="landing-intro-actions">
              {urlEnabled ? (
                <StartWithUrl />
              ) : (
                <Link
                  className="primary landing-primary"
                  href="/aprender?modo=mazo"
                >
                  Crear mi mazo{" "}
                  <ArrowUpRight
                    className="inline-icon"
                    size="1em"
                    aria-hidden
                  />
                </Link>
              )}
              <div className="hero-links">
                <Link className="landing-alt" href="/aprender?modo=lectura">
                  Importar y elegir palabras{" "}
                  <ArrowUpRight
                    className="inline-icon"
                    size="1em"
                    aria-hidden
                  />
                </Link>
                <a className="landing-alt" href="#descubre">
                  Probar con un fragmento{" "}
                  <ArrowDown className="inline-icon" size="1em" aria-hidden />
                </a>
              </div>
            </div>
          </div>
          <a className="hero-next" href="#mundos">
            <ArrowDown className="inline-icon" size="1em" aria-hidden />
            <span>Explorar mundos</span>
          </a>
        </section>

        <WorldGallery privateEdition={privateEdition} />
        <LandingDemo />

        <section
          className="landing-close"
          id="epilogo"
          data-track
          data-chapter="recuerda"
          data-tone="paper"
          aria-labelledby="landing-close"
        >
          <div className="close-book landing-wrap">
            <div className="close-copy">
              <p className="landing-kicker">
                <Sparkle className="inline-icon" size="1em" aria-hidden /> Tu
                próxima historia
              </p>
              <h2 id="landing-close">
                ¿Qué quieres <em>leer hoy?</em>
              </h2>
              <p>
                Trae un enlace, PDF, EPUB, DOCX, TXT o un texto pegado. Vokai
                puede preparar un mazo o puedes elegir las palabras mientras
                lees.
              </p>
              <div className="landing-actions">
                <Link
                  href="/aprender?modo=mazo"
                  className="primary landing-primary"
                >
                  Crear un mazo{" "}
                  <ArrowUpRight
                    className="inline-icon"
                    size="1em"
                    aria-hidden
                  />
                </Link>
                <Link href="/aprender?modo=lectura" className="landing-alt">
                  Leer y guardar palabras{" "}
                  <ArrowUpRight
                    className="inline-icon"
                    size="1em"
                    aria-hidden
                  />
                </Link>
              </div>
            </div>
            <div className="close-window" aria-hidden="true">
              <WorldArtwork
                world={worlds[0]}
                privateEdition={privateEdition}
                sizes="(max-width: 690px) 90vw, 46vw"
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer landing-wrap">
        <a
          href="#inicio"
          className="landing-wordmark"
          aria-label="Vokai, inicio"
        >
          vokai<span className="landing-brand-period">.</span>
        </a>
        <details className="landing-credits">
          <summary>Créditos de arte y audio</summary>
          {privateEdition && (
            <>
              <p>
                Cubiertas completas de esta edición local.{" "}
                <Link href="/?edicion=publica">Ver la edición pública</Link>.
              </p>
              <ul>
                {worlds.map(({ id, name }) => (
                  <li key={id}>
                    <a href={`/api/portada/${id}`}>{name}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <ul>
            {sources.slice(privateEdition ? 5 : 0).map(([label, url]) => (
              <li key={url}>
                <a href={url}>{label}</a>
              </li>
            ))}
          </ul>
          <p>
            La edición pública utiliza recortes de fotografías y de un grabado.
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
          Mi espacio de estudio{" "}
          <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
        </Link>
      </footer>
    </div>
  );
}
