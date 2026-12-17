import { useEffect, useRef, type RefObject } from "react";

export const storyBeats = [
  { id: "inicio", label: "Inicio", at: 0, land: 0 },
  { id: "mundos", label: "La historia", at: 0.124, land: 0.247 },
  { id: "descubre", label: "Descubre", at: 0.29, land: 0.375 },
  { id: "aprende", label: "La tarjeta", at: 0.47, land: 0.55 },
  { id: "mazo", label: "El mazo", at: 0.635, land: 0.71 },
  { id: "recuerda", label: "Recuerda", at: 0.784, land: 0.866 },
  { id: "siguiente", label: "Tu lectura", at: 0.916, land: 0.997 },
] as const;

export type BeatId = (typeof storyBeats)[number]["id"];
export type FocusRequest = { id: BeatId; form?: boolean; instant?: boolean };

const edges = {
  open: [0.075, 0.17],
  swim: [0.05, 0.405],
  portrait: [0.148, 0.214],
  object: [0.198, 0.267],
  enlarge: [0.257, 0.355],
  followWord: [0.417, 0.525],
  deal: [0.596, 0.736],
  passCard: [0.599, 0.696],
  turn: [0.747, 0.866],
  enterLight: [0.873, 0.974],
} as const;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function ease([start, end]: readonly [number, number], p: number) {
  const t = clamp((p - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function beatAt(p: number) {
  let index = 0;
  while (index + 1 < storyBeats.length && storyBeats[index + 1].at <= p)
    index++;
  return index;
}

function point(element: HTMLElement, stage: HTMLDivElement) {
  let x = element.offsetWidth / 2;
  let y = element.offsetHeight / 2;
  let node: HTMLElement | null = element;
  while (node && node !== stage) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return [x, y];
}

function tracks(shell: HTMLDivElement, scene: HTMLDivElement) {
  return {
    start:
      shell.getBoundingClientRect().top +
      window.scrollY -
      (parseFloat(getComputedStyle(scene).top) || 0),
    length: Math.max(1, shell.offsetHeight - scene.offsetHeight),
  };
}

export function focusStoryBeat(id: BeatId, scene: HTMLElement, form = false) {
  const section = scene.querySelector<HTMLElement>("#" + id);
  const target = form
    ? (section?.querySelector<HTMLElement>(
        "#start-url, .story-import .story-action",
      ) ?? section)
    : section;
  target?.focus({ preventScroll: true });
}

export function useStoryMotion(
  root: RefObject<HTMLDivElement | null>,
  stage: RefObject<HTMLDivElement | null>,
  paused: boolean,
  focusRequest: RefObject<FocusRequest | null>,
  onChapterChange: () => void,
) {
  const setMode = useRef<((paused: boolean) => void) | null>(null);

  useEffect(() => {
    const shell = root.current;
    const scene = stage.current;
    if (!shell || !scene) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const panels = Array.from(
      scene.querySelectorAll<HTMLElement>("[data-beat]"),
    );
    const indexLinks = Array.from(
      shell
        .closest(".vokai-story")
        ?.querySelectorAll<HTMLAnchorElement>("[data-index]") ?? [],
    );
    const bar = indexLinks[0]?.closest<HTMLElement>(".story-bar");
    const source = scene.querySelector<HTMLElement>("[data-source-word]");
    const target = scene.querySelector<HTMLElement>("[data-card-word]");
    const card = scene.querySelector<HTMLElement>(".story-card");
    const spread = scene.querySelector<HTMLElement>(".deck-spread");
    const deckCard = scene.querySelector<HTMLElement>(".deck-leaf-main");
    if (!source || !target || !card || !spread || !deckCard) return;
    const viewport = matchMedia("(max-width: 680px)");
    let isVisible = true;
    let isPaused = false;
    let live: boolean | undefined;
    let disposed = false;
    let current = -1;
    let position = 0;
    let destination = 0;
    let frame = 0;
    let lastTime = 0;
    let track = { start: 0, length: 1 };
    let from = [0, 0];
    let to = [0, 0];
    let wordFromSize = 0;
    let wordToSize = 0;
    let cardFrom = [0, 0, 0, 0];
    let cardTo = [0, 0, 0, 0];
    const lastShow: number[] = [];
    const lastArrival: number[] = [];

    function active(index: number) {
      if (index === current) return;
      const previous = panels[current];
      if (previous) onChapterChange();
      const shiftFocus = live && previous?.contains(document.activeElement);
      current = index;
      for (const [i, panel] of panels.entries())
        panel.inert = Boolean(live && i !== index);
      for (const [i, link] of indexLinks.entries()) {
        if (i === index) link.setAttribute("aria-current", "step");
        else link.removeAttribute("aria-current");
      }
      if (scene) scene.dataset.current = storyBeats[index]?.id ?? "inicio";
      if (!live)
        bar?.style.setProperty(
          "--progress",
          String(index / (panels.length - 1)),
        );
      if (shiftFocus && !focusRequest.current)
        indexLinks[index]?.focus({ preventScroll: true });
    }

    function paint(p: number) {
      if (!scene) return;
      const swim = ease(edges.swim, p);
      const morph = ease(edges.enlarge, p);
      const word = ease(edges.followWord, p);
      const portal = ease(edges.enterLight, p);
      const handoff = ease(edges.passCard, p);
      const wordLift = Math.sin(word * Math.PI);
      const cardLift = Math.sin(handoff * Math.PI);
      const mobile = viewport.matches;
      if (p > 0.045) scene.setAttribute("data-load-details", "");
      if (p > 0.74) scene.setAttribute("data-load-exit", "");
      const values = {
        progress: p,
        open: ease(edges.open, p),
        swim,
        portrait: ease(edges.portrait, p),
        object: ease(edges.object, p),
        morph,
        word,
        handoff,
        "word-flight": word > 0 && word < 1 ? 1 : 0,
        "card-flight": handoff > 0 && handoff < 1 ? 1 : 0,
        deal: ease(edges.deal, p),
        turn: ease(edges.turn, p),
        portal,
        "city-x": mix(0, mobile ? -7 : -4, swim) + "%",
        "city-y": mix(0, -6, swim) + "%",
        "city-s": mix(1, 1.15, swim),
        "word-x": mix(from[0], to[0], word) + "px",
        "word-y":
          mix(from[1], to[1], word) - wordLift * (mobile ? 24 : 56) + "px",
        "word-lift": wordLift,
        "word-size": mix(wordFromSize, wordToSize, word) + "px",
        "card-x": mix(cardFrom[0], cardTo[0], handoff) + "px",
        "card-y":
          mix(cardFrom[1], cardTo[1], handoff) -
          cardLift * (mobile ? 16 : 40) +
          "px",
        "card-w": mix(cardFrom[2], cardTo[2], handoff) + "px",
        "card-h": mix(cardFrom[3], cardTo[3], handoff) + "px",
        "card-turn": handoff * 5 + "deg",
        "art-exit": ease([0.436, 0.565], p),
      };
      bar?.style.setProperty("--progress", String(p));
      scene.toggleAttribute("data-word-flight", values["word-flight"] === 1);
      scene.toggleAttribute("data-card-flight", values["card-flight"] === 1);
      for (const [key, value] of Object.entries(values)) {
        scene.style.setProperty(
          "--" + key,
          typeof value === "number" ? value.toFixed(5) : value,
        );
      }
      for (const [index, panel] of panels.entries()) {
        if (index === storyBeats.length - 1) continue;
        const entrance = storyBeats[index].at;
        const next = storyBeats[index + 1];
        const exit = next.id === "recuerda" ? edges.turn[1] : next.at;
        // Close the cover before the first caption enters the same space.
        const enter =
          index === 0
            ? 1
            : ease(
                [index === 1 ? entrance : entrance - 0.034, entrance + 0.032],
                p,
              );
        const show =
          enter *
          (1 - ease([exit - 0.035, index === 0 ? exit : exit + 0.036], p));
        if (lastShow[index] !== show) {
          lastShow[index] = show;
          panel.toggleAttribute("data-visible", show > 0.001);
          panel.style.setProperty("--show", String(show));
        }
        if (lastArrival[index] !== enter) {
          lastArrival[index] = enter;
          panel.style.setProperty("--arrive", String(enter));
        }
      }
      const index = beatAt(p);
      active(index);
      const beat = storyBeats[index];
      const requested = focusRequest.current;
      if (requested?.id === beat.id && Math.abs(p - beat.land) < 0.012) {
        focusRequest.current = null;
        focusStoryBeat(beat.id, scene, requested.form);
      }
    }

    function readPosition() {
      destination = clamp((window.scrollY - track.start) / track.length);
    }

    function tick(time: number) {
      frame = 0;
      if (!live) {
        const readingLine = Math.max(112, innerHeight * 0.34);
        let index = 0;
        while (
          index + 1 < panels.length &&
          panels[index + 1].getBoundingClientRect().top <= readingLine
        )
          index++;
        active(index);
        return;
      }
      const dt = Math.min(48, time - (lastTime || time - 16.7));
      lastTime = time;
      position = focusRequest.current?.instant
        ? destination
        : mix(position, destination, 1 - Math.exp(-dt / 57));
      if (Math.abs(position - destination) < 0.00036) position = destination;
      paint(position);
      if (position !== destination) schedule();
      else lastTime = 0;
    }

    function schedule() {
      if (!frame && isVisible && !document.hidden)
        frame = requestAnimationFrame(tick);
    }

    function measure() {
      if (
        !shell ||
        !scene ||
        !source ||
        !target ||
        !card ||
        !spread ||
        !deckCard ||
        !live ||
        disposed
      )
        return;
      track = tracks(shell, scene);
      from = point(source, scene);
      to = point(target, scene);
      wordFromSize = parseFloat(getComputedStyle(source).fontSize);
      wordToSize = parseFloat(getComputedStyle(target).fontSize);
      cardFrom = [...point(card, scene), card.offsetWidth, card.offsetHeight];
      const [spreadX, spreadY] = point(spread, scene);
      const deckStyle = getComputedStyle(deckCard);
      cardTo = [
        spreadX + parseFloat(deckStyle.getPropertyValue("--dx")),
        spreadY + parseFloat(deckStyle.getPropertyValue("--dy")),
        deckCard.offsetWidth,
        deckCard.offsetHeight,
      ];
      readPosition();
      schedule();
    }

    function mode() {
      if (!scene || !shell) return;
      const enoughRoom = innerHeight >= (viewport.matches ? 750 : 640);
      const next = !isPaused && !reduced.matches && enoughRoom;
      if (next === live) {
        measure();
        return;
      }
      const was = current < 0 ? undefined : storyBeats[current];
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      current = -1;
      live = next;
      shell.toggleAttribute("data-live", live);
      if (live) {
        measure();
      }
      if (was) jumpToBeat(was.id, shell, scene, false);
      readPosition();
      if (live) {
        position = destination;
        paint(position);
      } else {
        active(was ? storyBeats.indexOf(was) : 0);
        schedule();
      }
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible) {
          readPosition();
          schedule();
        } else if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(shell);
    const resize = new ResizeObserver(measure);
    resize.observe(scene);
    resize.observe(source.closest(".lookup-note") ?? source);
    resize.observe(target.closest(".story-card") ?? target);

    function scroll() {
      readPosition();
      schedule();
    }

    function visibility() {
      if (document.hidden && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      if (!document.hidden) scroll();
    }

    function cancelFocus() {
      focusRequest.current = null;
    }

    function syncHash() {
      const beat = storyBeats.find(
        (b) => "#" + b.id === (location.hash || "#inicio"),
      );
      if (beat && shell && scene) jumpToBeat(beat.id, shell, scene, false);
    }

    setMode.current = (value) => {
      isPaused = value;
      mode();
    };
    mode();
    if (location.hash) syncHash();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("wheel", cancelFocus, { passive: true });
    window.addEventListener("touchstart", cancelFocus, { passive: true });
    window.addEventListener("resize", mode);
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    reduced.addEventListener("change", mode);
    document.addEventListener("visibilitychange", visibility);
    void document.fonts.ready.then(measure);
    return () => {
      disposed = true;
      setMode.current = null;
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("wheel", cancelFocus);
      window.removeEventListener("touchstart", cancelFocus);
      window.removeEventListener("resize", mode);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
      reduced.removeEventListener("change", mode);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [root, stage, focusRequest, onChapterChange]);
  useEffect(() => setMode.current?.(paused), [paused]);
}

export function jumpToBeat(
  id: BeatId,
  shell: HTMLDivElement,
  scene: HTMLDivElement,
  smooth = true,
) {
  const target = storyBeats.find((beat) => beat.id === id)!;
  if (!shell.hasAttribute("data-live")) {
    scene.querySelector("#" + id)?.scrollIntoView({ behavior: "instant" });
    return;
  }
  const { start, length } = tracks(shell, scene);
  window.scrollTo({
    top: Math.max(0, start + length * target.land),
    behavior: smooth ? "smooth" : "instant",
  });
}
