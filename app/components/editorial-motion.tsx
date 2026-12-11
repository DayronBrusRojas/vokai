"use client";

import { useEffect, useRef, useState } from "react";

export function EditorialMotion() {
  const button = useRef<HTMLButtonElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const page = button.current?.closest<HTMLElement>(".landing");
    if (!page || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-landing-visible", "");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.15 },
    );
    page
      .querySelectorAll("[data-landing-reveal]")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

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
