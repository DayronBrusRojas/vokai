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
import { usePreferences } from "../../../../src/modules/preferences";
import { unlockAudio } from "../../ui/audio-unlock";

import type { AudiobookSettings } from "./audiobook-options";
import { useAudiobookMeta, type ParagraphMeta } from "./use-audiobook-meta";
export type ReaderAudiobookOptions = {
  endpoint: string;
  readingId: string;
  chapter: number;
  firstParagraph?: number;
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
  readingId,
  chapter,
  paragraphCount,
  firstParagraph = 0,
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
  const scope = `reading:${readingId}` as const;
  const {
    effective: settings,
    explicit,
    global,
    update: overrideVoice,
    forScope,
  } = usePreferences(scope);
  const { update } = usePreferences();
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paragraph, setParagraph] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  const element = useRef<HTMLAudioElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const runId = useRef(0);
  const fetchMeta = useAudiobookMeta(chapter, endpoint);
  const nextChapter = useRef(onNextChapter);
  useEffect(() => {
    nextChapter.current = onNextChapter;
  }, [onNextChapter]);

  const current = paragraph ?? Math.max(firstParagraph, visibleParagraph);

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

  const start = useCallback(
    async (startParagraph: number) => {
      startParagraph = Math.max(firstParagraph, startParagraph);
      if (startParagraph < 0 || startParagraph >= paragraphCount) return;
      // Unlock playback while still inside the tap: the first clip can take
      // several seconds to generate and tablets block late play() calls.
      element.current ??= new Audio();
      unlockAudio(element.current);
      const id = ++runId.current;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;

      setShowPlayer(true);
      setPlaying(true);
      setError("");

      for (let p = startParagraph; p < paragraphCount; p++) {
        if (id !== runId.current || controller.signal.aborted) return;
        const cfg = forScope(scope);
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

        // The server renders one clip at a time: queue the next two only
        // after the current one so it never waits behind them.
        for (const ahead of [p + 1, p + 2]) {
          if (ahead < paragraphCount) {
            void fetchMeta(ahead, cfg, controller.signal).catch(() => {});
          }
        }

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
          const player = (element.current ??= new Audio());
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
      if (forScope(scope).autoNextChapter && hasNextChapter)
        nextChapter.current();
    },
    [
      articleRef,
      chapterTitle,
      fetchMeta,
      hasNextChapter,
      firstParagraph,
      paragraphCount,
      readingTitle,
      setShowPlayer,
      forScope,
      scope,
    ],
  );

  function updateSetting<K extends keyof AudiobookSettings>(
    key: K,
    value: AudiobookSettings[K] | null,
  ) {
    if (key === "voice" || key === "voiceEs")
      void overrideVoice({ [key]: value });
    else void update({ [key]: value });
    if (
      playing &&
      paragraph !== null &&
      ["lang", "voice", "voiceEs", "speed"].includes(key)
    )
      void start(paragraph);
  }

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
  useEffect(() => stop, [stop, endpoint, chapter]);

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
    explicit,
    global,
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
