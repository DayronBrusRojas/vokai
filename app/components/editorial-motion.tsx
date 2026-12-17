"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";

const chapters = [
  ["inicio", "Inicio"],
  ["mundos", "Mundos"],
  ["descubre", "Descubre"],
  ["aprende", "Aprende"],
  ["recuerda", "Recuerda"],
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function EditorialNavigation() {
  const header = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState<string>("inicio");

  useEffect(() => {
    const nav = header.current;
    const page = nav?.closest<HTMLElement>(".landing");
    if (!nav || !page) return;

    const scenes = Array.from(
      page.querySelectorAll<HTMLElement>("[data-track]"),
    );
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame: number;
    function update() {
      if (!nav || !page) return;
      const height = window.innerHeight;
      const marker = Math.max(88, height * 0.25);
      let current = scenes[0];
      for (const scene of scenes) {
        const { top, bottom, height: size } = scene.getBoundingClientRect();
        if (top <= marker) current = scene;
        if (
          !paused &&
          !reduced.matches &&
          bottom > -100 &&
          top < height + 100
        ) {
          scene.style.setProperty("--entry", String(clamp(1 - top / height)));
          scene.style.setProperty(
            "--exit",
            String(clamp(-top / Math.min(height, size))),
          );
        }
      }
      setActive(current.dataset.chapter ?? current.id);
      nav.dataset.tone = current.dataset.tone ?? "paper";
      const distance = page.offsetHeight - height;
      nav.style.setProperty(
        "--progress",
        String(clamp(window.scrollY / Math.max(distance, 1))),
      );
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduced.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduced.removeEventListener("change", schedule);
    };
  }, [paused]);

  function toggleMotion() {
    const page = header.current?.closest(".landing");
    if (page) setPaused(page.toggleAttribute("data-motion-paused"));
  }

  return (
    <header className="landing-header" ref={header} data-tone="ink">
      <div className="landing-top">
        <a
          className="landing-wordmark"
          href="#inicio"
          aria-label="Vokai, inicio"
        >
          <span className="landing-bookmark" aria-hidden="true">
            V
          </span>
          vokai<span className="landing-brand-period">.</span>
        </a>
        <nav aria-label="Capítulos de la portada">
          {chapters.map(([id, title]) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={active === id ? "location" : undefined}
            >
              {title}
            </a>
          ))}
        </nav>
        <div className="landing-top-actions">
          <button
            className="landing-motion"
            type="button"
            aria-pressed={paused}
            onClick={toggleMotion}
          >
            <span aria-hidden="true">{paused ? "▷" : "Ⅱ"}</span>
            <span className="landing-motion-label">
              {paused ? "Reanudar movimiento" : "Pausar movimiento"}
            </span>
          </button>
          <Link href="/aprender" className="landing-enter">
            Entrar{" "}
            <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
          </Link>
        </div>
      </div>
      <div className="landing-progress" aria-hidden="true" />
    </header>
  );
}
