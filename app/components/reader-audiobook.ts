"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

export const AUDIOBOOK_VOICES_ES = [
  { id: "ef_dora", label: "Dora · femenina" },
  { id: "em_alex", label: "Alex · masculina" },
  { id: "em_santa", label: "Santa · narrador" },
] as const;

export const AUDIOBOOK_VOICES_EN = [
  { id: "af_heart", label: "Heart · EE. UU. · femenina" },
  { id: "am_michael", label: "Michael · EE. UU. · masculina" },
  { id: "bf_emma", label: "Emma · Reino Unido · femenina" },
  { id: "bm_george", label: "George · Reino Unido · masculina" },
] as const;

export const AUDIOBOOK_MIN_SPEED = 0.75;
export const AUDIOBOOK_MAX_SPEED = 1.5;

export type AudiobookSettings = {
  lang: "es" | "en";
  voiceEs: "ef_dora" | "em_alex" | "em_santa";
  voiceEn: "af_heart" | "am_michael" | "bf_emma" | "bm_george";
  speed: number;
  showCaption: boolean;
  autoNextChapter: boolean;
  /** Highlight the paragraph being read and scroll to follow it. */
  follow: boolean;
};

export const defaultAudiobookSettings: AudiobookSettings = {
  lang: "es",
  voiceEs: "ef_dora",
  voiceEn: "af_heart",
  speed: 1,
  showCaption: true,
  autoNextChapter: true,
  follow: true,
};

const STORAGE_KEY = "vokai-audiobook-settings";

function loadSettings(): AudiobookSettings {
  try {
    return {
      ...defaultAudiobookSettings,
      ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"),
    };
  } catch {
    return defaultAudiobookSettings;
  }
}

type ParagraphMeta = { audioUrl: string; spanishText: string | null };

export type ReaderAudiobookOptions = {
  endpoint: string;
  chapter: number;
  paragraphCount: number;
  /** Paragraph nearest to the learner's reading position, used before audio starts. */
  visibleParagraph: number;
  articleRef: RefObject<HTMLElement | null>;
  readingTitle: string;
  chapterTitle?: string;
  hasNextChapter: boolean;
  /** Advance to the next chapter keeping the audiobook running. */
  onNextChapter: () => void;
  autoPlay?: boolean;
  onAutoPlayHandled?: () => void;
  /** Called whenever playback starts so the host can show the player. */
  setShowPlayer: Dispatch<SetStateAction<boolean>>;
  showPlayer: boolean;
};

export function useReaderAudiobook({
  endpoint,
  chapter,
  paragraphCount,
  visibleParagraph,
  articleRef,
  readingTitle,
  chapterTitle,
  hasNextChapter,
  onNextChapter,
  autoPlay,
  onAutoPlayHandled,
  setShowPlayer,
  showPlayer,
}: ReaderAudiobookOptions) {
  const [settings, setSettings] = useState<AudiobookSettings>(loadSettings);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paragraph, setParagraph] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  const element = useRef<HTMLAudioElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const runId = useRef(0);
  const metaCache = useRef(new Map<string, ParagraphMeta>());
  const nextChapter = useRef(onNextChapter);
  useEffect(() => {
    nextChapter.current = onNextChapter;
  }, [onNextChapter]);

  const current = paragraph ?? visibleParagraph;

  const stop = useCallback(() => {
    runId.current++;
    abort.current?.abort();
    abort.current = null;
    if (element.current) {
      element.current.pause();
      element.current.onended = null;
      element.current.onerror = null;
    }
    setPlaying(false);
    setLoading(false);
  }, []);

  const fetchMeta = useCallback(
    async (
      paragraphIndex: number,
      cfg: AudiobookSettings,
      signal?: AbortSignal,
    ) => {
      const voice = cfg.lang === "es" ? cfg.voiceEs : cfg.voiceEn;
      const speed = cfg.speed.toFixed(2);
      const cacheKey = `${chapter}:${paragraphIndex}:${cfg.lang}:${voice}:${speed}`;
      const cached = metaCache.current.get(cacheKey);
      if (cached) return cached;
      const url = `${endpoint}/audiobook?chapter=${chapter}&paragraph=${paragraphIndex}&lang=${cfg.lang}&voice=${voice}&speed=${speed}&mode=meta`;
      const response = await fetch(url, { cache: "no-store", signal });
      const data = (await response.json().catch(() => ({}))) as Partial<
        ParagraphMeta & { error: string }
      >;
      if (!response.ok) {
        throw new Error(data.error || "La lectura no está disponible.");
      }
      if (!data.audioUrl) {
        throw new Error(
          "No pudimos generar el audio en español para este párrafo.",
        );
      }
      const meta = {
        audioUrl: data.audioUrl,
        spanishText: data.spanishText ?? null,
      };
      metaCache.current.set(cacheKey, meta);
      return meta;
    },
    [chapter, endpoint],
  );

  const start = useCallback(
    async (startParagraph: number, override?: AudiobookSettings) => {
      const cfg = override ?? settings;
      if (startParagraph < 0 || startParagraph >= paragraphCount) return;
      const id = ++runId.current;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;

      setShowPlayer(true);
      setPlaying(true);
      setError("");

      for (let p = startParagraph; p < paragraphCount; p++) {
        if (id !== runId.current || controller.signal.aborted) return;
        setParagraph(p);
        setLoading(true);

        if (cfg.follow) {
          articleRef.current
            ?.querySelector<HTMLElement>(`[data-paragraph="${p}"]`)
            ?.scrollIntoView({
              block: "center",
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
            });
        }

        // Pre-warm the next two paragraphs for gap-free playback.
        for (const ahead of [p + 1, p + 2]) {
          if (ahead < paragraphCount) {
            void fetchMeta(ahead, cfg, controller.signal).catch(() => {});
          }
        }

        let meta: ParagraphMeta;
        try {
          meta = await fetchMeta(p, cfg, controller.signal);
        } catch (err) {
          if (id !== runId.current || controller.signal.aborted) return;
          setLoading(false);
          setPlaying(false);
          setError(
            err instanceof Error
              ? err.message
              : "No pudimos generar el audio en español para este párrafo.",
          );
          return;
        }
        if (id !== runId.current || controller.signal.aborted) return;

        setCaption(meta.spanishText ?? "");
        setLoading(false);

        if ("mediaSession" in navigator) {
          try {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: chapterTitle || readingTitle,
              artist: `${readingTitle} · ${cfg.lang === "es" ? "Español" : "English"}`,
            });
            navigator.mediaSession.playbackState = "playing";
          } catch {
            /* optional browser MediaSession */
          }
        }

        const played = await new Promise<boolean>((resolve) => {
          if (!element.current) element.current = new Audio();
          const player = element.current;
          player.pause();
          player.src = meta.audioUrl;
          player.onended = () => resolve(true);
          player.onerror = () => resolve(false);
          const onAbort = () => {
            player.pause();
            resolve(false);
          };
          controller.signal.addEventListener("abort", onAbort, { once: true });
          void player.play().catch((playErr) => {
            controller.signal.removeEventListener("abort", onAbort);
            setError(
              playErr instanceof Error && playErr.name === "NotAllowedError"
                ? "El navegador bloqueó el audio automático. Pulsa Reproducir para continuar."
                : "No se pudo reproducir el audio.",
            );
            resolve(false);
          });
        });

        if (!played || id !== runId.current) {
          if (id === runId.current) setPlaying(false);
          return;
        }
      }

      // Finished every paragraph of this chapter.
      if (id !== runId.current) return;
      setPlaying(false);
      if (cfg.autoNextChapter && hasNextChapter) nextChapter.current();
    },
    [
      articleRef,
      chapterTitle,
      fetchMeta,
      hasNextChapter,
      paragraphCount,
      readingTitle,
      setShowPlayer,
      settings,
    ],
  );

  const updateSetting = useCallback(
    <K extends keyof AudiobookSettings>(
      key: K,
      value: AudiobookSettings[K],
    ) => {
      const next = { ...settings, [key]: value };
      setSettings(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* optional preference */
      }
      // Voice, language or speed changed mid-playback: restart this paragraph.
      if (
        playing &&
        paragraph !== null &&
        (key === "lang" ||
          key === "voiceEs" ||
          key === "voiceEn" ||
          key === "speed")
      ) {
        void start(paragraph, next);
      }
    },
    [paragraph, playing, settings, start],
  );

  const toggle = useCallback(() => {
    if (playing) stop();
    else void start(current);
  }, [current, playing, start, stop]);

  const step = useCallback(
    (delta: -1 | 1) => {
      const target = Math.min(paragraphCount - 1, Math.max(0, current + delta));
      void start(target);
    },
    [current, paragraphCount, start],
  );

  // Stop cleanly when leaving the chapter or page.
  useEffect(() => stop, [stop]);

  // Resume automatically after the previous chapter ended.
  useEffect(() => {
    if (!autoPlay) return;
    onAutoPlayHandled?.();
    queueMicrotask(() => void start(0));
  }, [autoPlay, onAutoPlayHandled, start]);

  // Lock-screen and earbud controls.
  useEffect(() => {
    if (!showPlayer || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler(
        "play",
        () => void start(current),
      );
      navigator.mediaSession.setActionHandler("pause", () => stop());
      navigator.mediaSession.setActionHandler(
        "previoustrack",
        () => void start(Math.max(0, current - 1)),
      );
      navigator.mediaSession.setActionHandler(
        "nexttrack",
        () => void start(Math.min(paragraphCount - 1, current + 1)),
      );
    } catch {
      /* optional MediaSession actions */
    }
  }, [current, paragraphCount, showPlayer, start, stop]);

  return {
    settings,
    updateSetting,
    playing,
    loading,
    paragraph,
    current,
    caption,
    error,
    start,
    stop,
    toggle,
    step,
  };
}
