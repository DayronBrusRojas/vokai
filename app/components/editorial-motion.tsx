"use client";

import { useRef, useState } from "react";

export function EditorialMotion() {
  const button = useRef<HTMLButtonElement>(null);
  const [paused, setPaused] = useState(false);

  function toggleMotion() {
    const page = button.current?.closest(".landing");
    if (page) setPaused(page.toggleAttribute("data-motion-paused"));
  }

  return (
    <button
      className="landing-motion"
      type="button"
      ref={button}
      aria-pressed={paused}
      onClick={toggleMotion}
    >
      Pausar movimiento
    </button>
  );
}
