"use client";

import { useState } from "react";
import { WorldArtwork, worlds } from "./world-covers";
import { Sparkle } from "lucide-react";

export function WorldGallery({ privateEdition }: { privateEdition: boolean }) {
  const [{ selected, previous }, setSelection] = useState({
    selected: 0,
    previous: 0,
  });
  const world = worlds[selected];

  return (
    <section
      className="landing-worlds"
      id="mundos"
      data-track
      data-tone="ink"
      data-world={world.id}
      aria-labelledby="worlds-title"
    >
      <div className="worlds-stage">
        <div className="worlds-images" aria-hidden="true">
          <div className="world-scene world-scene-previous">
            <WorldArtwork
              world={worlds[previous]}
              privateEdition={privateEdition}
            />
          </div>
          <div className="world-scene world-scene-current" key={world.id}>
            <WorldArtwork world={world} privateEdition={privateEdition} />
          </div>
        </div>
        <div className="worlds-wash" aria-hidden="true" />
        <div className="worlds-inner landing-wrap">
          <header className="worlds-header">
            <p className="landing-kicker">
              <span>01</span> Explora por género
            </p>
            <h2 className="scene-title" id="worlds-title">
              Mundos<span>.</span>
            </h2>
            <p>
              Fantasía, historia, aventuras y ciencia ficción: mira qué palabras
              puedes aprender en cada género.
            </p>
          </header>
          <div
            className="world-ticket"
            id="world-example"
            aria-live="polite"
            key={world.id}
          >
            <p className="landing-kicker">
              {world.name}{" "}
              <Sparkle className="inline-icon" size="1em" aria-hidden />
            </p>
            <strong lang="en">{world.term}</strong>
            <span>{world.meaning}</span>
            <q lang="en">{world.quote}</q>
          </div>
          <div
            className="world-index"
            role="group"
            aria-label="Género de lectura"
          >
            {worlds.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected === index}
                aria-controls="world-example"
                onClick={() =>
                  setSelection({ selected: index, previous: selected })
                }
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
