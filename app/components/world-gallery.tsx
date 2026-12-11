"use client";

import { useState } from "react";
import { WorldCover, worlds, type WorldId } from "./world-covers";

export function WorldGallery({ privateEdition }: { privateEdition: boolean }) {
  const [selected, setSelected] = useState<WorldId>("engranajes");
  const active = worlds.find(({ id }) => id === selected) ?? worlds[0];

  return (
    <div className="world-gallery">
      <div
        className="world-shelf"
        role="group"
        aria-label="Elige un género para ver su ejemplo"
      >
        {worlds.map((world) => (
          <button
            type="button"
            className="world-pick"
            key={world.id}
            data-world={world.id}
            aria-controls="world-example"
            aria-pressed={selected === world.id}
            onClick={() => setSelected(world.id)}
          >
            <WorldCover
              world={world}
              privateEdition={privateEdition}
              sizes="(max-width: 600px) 25vw, (max-width: 1020px) 18vw, 190px"
            />
            <span className="world-pick-name">{world.name}</span>
          </button>
        ))}
      </div>
      <div className="world-ticket" id="world-example" aria-live="polite">
        <p className="landing-kicker">
          Ejemplo de {active.name.toLocaleLowerCase("es")}
        </p>
        <p className="world-ticket-term">
          <strong lang="en">{active.term}</strong> <span>{active.meaning}</span>
        </p>
        <q lang="en">{active.quote}</q>
      </div>
    </div>
  );
}
